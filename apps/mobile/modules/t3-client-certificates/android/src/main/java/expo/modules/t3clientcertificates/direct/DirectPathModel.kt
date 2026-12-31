package expo.modules.t3clientcertificates.direct

import expo.modules.t3clientcertificates.localnet.LocalNetworkState

/** Which of the phone's two enrolled identities a direct connection presents. */
internal enum class IdentityKind(val wire: String) {
  CURRENT("current"),

  /** The identity a renewal replaced, kept for a week for a machine that has not heard of the new one. */
  PREVIOUS("previous")
}

/** What the hub's own request said about where the phone is: `caller.path` of `/api/v1/fleet`. */
internal enum class HubGate {
  /** No hub answer since the network last changed. */
  UNKNOWN,
  HOME,
  AWAY
}

/** Why a machine is on the viewer host, or that a direct attempt must run to find out. */
internal enum class ViewerReason(val code: String) {
  NOT_ENROLLED("not-enrolled"),
  NO_TRUST("no-trust"),
  TRUST_EXPIRED("trust-expired"),
  NO_ROUTE("no-route"),
  ROUTE_EXPIRED("route-expired"),
  AWAY("away"),

  /** Android 17 drops the connection to a LAN address while the local network permission is missing. */
  LOCAL_NETWORK_DENIED("local-network-denied"),
  PROBE_FAILED("probe-failed"),

  /** Not a cached decision: the answer for a request that did not wait for one to be made. */
  PENDING("pending")
}

internal sealed interface PathDecision {
  data class Direct(val identity: IdentityKind) : PathDecision

  data class Viewer(val reason: ViewerReason) : PathDecision

  /** A probe has to run before the path is known. */
  data object Probe : PathDecision
}

/** Why a direct attempt failed; certificate and authorization problems are shown to the person. */
internal enum class FailureKind(val code: String, val shown: Boolean) {
  /** The agent's certificate was refused by the app. */
  CERTIFICATE("certificate", true),

  /** The agent refused the phone: no admission for the enrolled identity. */
  AUTHORIZATION("authorization", true),
  UNREACHABLE("unreachable", false),
  TIMEOUT("timeout", false),
  UNEXPECTED("unexpected", false)
}

internal data class DirectFailure(val kind: FailureKind, val detail: String, val at: Long)

internal sealed interface ProbeRecord {
  val epoch: Long
  val place: String
  val at: Long

  data class Succeeded(
    override val epoch: Long,
    override val place: String,
    override val at: Long,
    val identity: IdentityKind,
    val leafFingerprint: String?
  ) : ProbeRecord

  data class Failed(
    override val epoch: Long,
    override val place: String,
    override val at: Long,
    val failure: DirectFailure
  ) : ProbeRecord
}

/**
 * The decision about each machine's path, with no threads or I/O. The hub gate, the cached trust
 * and routes and the probe results go in; a decision comes out.
 *
 * - Away from home, as the hub's own request saw it, no direct attempt is made.
 * - Without the local network permission (Android 17, target 37) no direct attempt is made either:
 *   the platform would drop the connection, and a probe that times out is no verdict on the machine.
 * - Otherwise (home, or no hub answer since the network changed) one probe runs per network change
 *   and per route, and a failed one keeps the machine on the viewer host for 60 s.
 * - A hub that does not answer (unreachable, or answering errors) changes none of this except that
 *   an earlier away verdict lapses: the hub is the only source of that verdict and the viewer host
 *   is down with it.
 * - After a week without a trust refresh the direct path is off; so is a route a week after the
 *   hub last reported it.
 */
internal class DirectPathModel(private val clock: () -> Long = System::currentTimeMillis) {
  var enrolled = false

  var trust: DirectTrust? = null
    private set

  var routes: Map<String, DirectRoute> = emptyMap()
    private set

  var gate = HubGate.UNKNOWN
    private set

  var localNetwork = LocalNetworkState.NOT_REQUIRED
    private set

  /** Counts network changes: a probe result belongs to the network it was made on. */
  var epoch = 0L
    private set

  private val probes = mutableMapOf<String, ProbeRecord>()
  private val shownFailures = mutableMapOf<String, DirectFailure>()

  fun restore(snapshot: DirectSnapshot) {
    trust = snapshot.trust
    routes = snapshot.routes
  }

  fun snapshot() = DirectSnapshot(trust, routes)

  fun decision(machine: String): PathDecision {
    val now = clock()
    val blocked = viewerReason(machine, now)
    if (blocked != null) return PathDecision.Viewer(blocked)
    val route = routes.getValue(machine)
    val probe = probes[machine]?.takeIf { it.epoch == epoch && it.place == route.place }
    return when {
      probe is ProbeRecord.Succeeded -> PathDecision.Direct(probe.identity)
      probe is ProbeRecord.Failed && now - probe.at < PROBE_FAILURE_CACHE_MS ->
        PathDecision.Viewer(ViewerReason.PROBE_FAILED)
      else -> PathDecision.Probe
    }
  }

  private fun viewerReason(machine: String, now: Long): ViewerReason? {
    val current = trust
    val route = routes[machine]
    return when {
      !enrolled -> ViewerReason.NOT_ENROLLED
      current == null -> ViewerReason.NO_TRUST
      current.expired(now) -> ViewerReason.TRUST_EXPIRED
      route == null -> ViewerReason.NO_ROUTE
      route.expired(now) -> ViewerReason.ROUTE_EXPIRED
      gate == HubGate.AWAY -> ViewerReason.AWAY
      localNetwork == LocalNetworkState.DENIED -> ViewerReason.LOCAL_NETWORK_DENIED
      else -> null
    }
  }

  /** The route to probe or dial for [machine], when the trust and the route are both in date. */
  fun routeFor(machine: String): DirectRoute? {
    val now = clock()
    val route = routes[machine]
    return route?.takeIf { enrolled && trust?.expired(now) == false && !it.expired(now) }
  }

  /** The record of the last probe of [machine] on this network, if it still applies. */
  fun probe(machine: String): ProbeRecord? =
    probes[machine]?.takeIf { it.epoch == epoch && it.place == routes[machine]?.place }

  /** The last failure worth showing for [machine], until the next success. */
  fun shownFailure(machine: String): DirectFailure? = shownFailures[machine]

  // A hub refresh can move the machine while the worker is still checking its old address.
  private fun isCurrent(route: DirectRoute, epoch: Long) =
    epoch == this.epoch && routes[route.machine]?.place == route.place

  fun probeSucceeded(
    route: DirectRoute?,
    epoch: Long,
    identity: IdentityKind,
    leafFingerprint: String?
  ): Boolean {
    if (route == null || !isCurrent(route, epoch)) return false
    probes[route.machine] =
      ProbeRecord.Succeeded(epoch, route.place, clock(), identity, leafFingerprint)
    shownFailures.remove(route.machine)
    return true
  }

  fun probeFailed(route: DirectRoute?, epoch: Long, kind: FailureKind, detail: String): Boolean {
    if (route == null || !isCurrent(route, epoch)) return false
    val failure = DirectFailure(kind, detail, clock())
    probes[route.machine] = ProbeRecord.Failed(epoch, route.place, failure.at, failure)
    if (kind.shown) shownFailures[route.machine] = failure else shownFailures.remove(route.machine)
    return true
  }

  /**
   * A hub request answered: where the phone is, and (when it carried them) the routes it reports.
   * A machine the hub reports no route for keeps the one it had until that is a week old: the hub
   * has no route for a machine that lost its tunnel, though its listener may well be up at home.
   */
  fun hubAnswered(gate: HubGate, reported: Map<String, DirectRoute>?) {
    this.gate = gate
    if (reported != null) {
      val now = clock()
      routes = (routes + reported).filterValues { !it.expired(now) }
    }
  }

  /**
   * A hub request got no usable answer: unreachable, an error status such as the 503 of a front with
   * no backend, or something that is not a fleet. A home verdict stays (the path is probed anyway),
   * but an away verdict can no longer be confirmed, and the viewer host is behind the same hub, so
   * keeping it would leave the phone with no path at all for as long as the outage lasts. The
   * machine is probed instead: once per network change, and a failure is cached for 60 s.
   */
  fun hubFailed() {
    if (gate == HubGate.AWAY) gate = HubGate.UNKNOWN
  }

  /** The local network permission was granted or taken away: what a probe saw no longer applies. */
  fun localNetworkChanged(next: LocalNetworkState) {
    if (next == localNetwork) return
    localNetwork = next
    probes.clear()
  }

  fun trustRefreshed(next: DirectTrust) {
    val before = trust
    trust = next
    // A new CA or a revocation can make an agent that passed a probe fail now; probe again.
    val revokedLeaf = probes.filterValues {
      it is ProbeRecord.Succeeded && it.leafFingerprint in next.revoked
    }.keys
    if (before != null && before.caRevision != next.caRevision) probes.clear()
    revokedLeaf.forEach { probes.remove(it) }
  }

  /** The phone's network changed: the hub gate and every probe result are stale. */
  fun networkChanged() {
    epoch++
    gate = HubGate.UNKNOWN
    probes.clear()
  }

  /**
   * A request on the direct path failed. A certificate or authorization failure is definitive and
   * is recorded as a failed probe. Any other failure of a path that passed its probe a while ago
   * (an agent that restarted, a connection a Wi-Fi blip cut) is not a verdict on the path: the
   * decision stays and true is returned, so that the path is probed again at once. That probe
   * records a failure, cached for 60 s, only when it fails too; a failed request must not keep the
   * machine off the direct path for 60 s when the agent answers again a moment later. A failure
   * right after a passed probe is recorded as a failed probe, so a path that probes well and
   * breaks every request is not probed in a loop.
   */
  fun directBroke(machine: String, kind: FailureKind, detail: String): Boolean {
    val last = probe(machine)
    val recheck =
      !kind.shown && last is ProbeRecord.Succeeded && clock() - last.at >= REPROBE_GAP_MS
    if (!recheck) probeFailed(routes[machine], epoch, kind, detail)
    return recheck
  }

  /** The device's identity changed: what a probe learned with the old one no longer applies. */
  fun clearProbes() {
    probes.clear()
  }

  fun forget() {
    trust = null
    routes = emptyMap()
    probes.clear()
    shownFailures.clear()
  }
}
