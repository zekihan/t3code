import { msg, plural, part, type Msg, mSource } from "gt-react-native";

import { type MessageResolver } from "../../i18n/messages";
import { meshViewerOrigin } from "./meshViewerUrl";

/** Which of the hub's two entrypoints a connection came in on. */
export type MeshPath = "LAN" | "OCI";

export interface MeshServiceHealth {
  readonly state: "reachable" | "unreachable" | "unknown";
  readonly since: number | null;
}

export interface MeshFleetMachine {
  readonly name: string;
  /** A live tunnel session to the hub; says nothing about whether T3 itself is healthy. */
  readonly online: boolean;
  /** Epoch milliseconds, or null when the hub has never seen the machine. */
  readonly lastSeen: number | null;
  /** `https://t3.<name>.mesh.noqer.com`, already validated. */
  readonly viewerOrigin: string;
  readonly agentVersion: string | null;
  /** Epoch milliseconds when the machine's certificate expires, or null when unknown. */
  readonly certNotAfter: number | null;
  readonly tunnelPath: MeshPath | null;
  /** Epoch milliseconds when the current tunnel session began, or null. */
  readonly connectedSince: number | null;
  readonly alerts: readonly string[];
  readonly services: Readonly<Record<string, MeshServiceHealth>>;
}

export interface MeshFleet {
  /** The path of the request that fetched the fleet, as the hub classified it. */
  readonly callerPath: MeshPath | null;
  readonly machines: readonly MeshFleetMachine[];
}

/** The hub request that produced a fleet: its path and how long the hub took to answer it. */
export interface MeshHubRequest {
  readonly path: MeshPath | null;
  readonly rttMs: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseTime(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

function parsePath(value: unknown): MeshPath | null {
  return value === "LAN" || value === "OCI" ? value : null;
}

const MAX_ALERT_LENGTH = 64;

function parseAlerts(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const alerts: string[] = [];
  for (const alert of value as unknown[]) {
    if (typeof alert !== "string" || alert === "" || alert.length > MAX_ALERT_LENGTH) continue;
    if (!alerts.includes(alert)) alerts.push(alert);
  }
  return alerts;
}

function parseServices(value: unknown): Record<string, MeshServiceHealth> {
  const services: Record<string, MeshServiceHealth> = Object.create(null);
  if (!isRecord(value)) return services;
  for (const [name, service] of Object.entries(value)) {
    if (!isRecord(service)) continue;
    const { state } = service;
    if (state !== "reachable" && state !== "unreachable" && state !== "unknown") continue;
    if (service.since !== null && typeof service.since !== "string") continue;
    const since = parseTime(service.since);
    if (service.since !== null && since === null) continue;
    services[name] = { state, since };
  }
  return services;
}

/**
 * The fleet in a hub response, or null when the response is not a fleet at all. An entry that is
 * malformed or whose viewer URL is not its own mesh viewer origin is dropped, and so is a
 * repeated name. Every other field is optional: the hub sends null for what it does not know.
 */
export function parseMeshFleet(payload: unknown): MeshFleet | null {
  if (!isRecord(payload) || !Array.isArray(payload.machines)) return null;
  const machines = new Map<string, MeshFleetMachine>();
  for (const entry of payload.machines as unknown[]) {
    if (!isRecord(entry) || typeof entry.name !== "string" || machines.has(entry.name)) continue;
    const viewerOrigin = meshViewerOrigin(entry.name, entry.viewerUrl);
    if (viewerOrigin === null) continue;
    const tunnel = isRecord(entry.tunnel) ? entry.tunnel : {};
    machines.set(entry.name, {
      name: entry.name,
      online: entry.online === true,
      lastSeen: parseTime(entry.lastSeen),
      viewerOrigin,
      agentVersion:
        typeof entry.agentVersion === "string" && entry.agentVersion !== ""
          ? entry.agentVersion
          : null,
      certNotAfter: parseTime(entry.certNotAfter),
      tunnelPath: parsePath(tunnel.path),
      connectedSince: parseTime(tunnel.connectedSince),
      alerts: parseAlerts(entry.alerts),
      services: parseServices(entry.services),
    });
  }
  return {
    callerPath: parsePath(isRecord(payload.caller) ? payload.caller.path : null),
    machines: [...machines.values()],
  };
}

export interface MeshVersionGroup {
  readonly version: string;
  readonly machines: readonly string[];
}

/** The agents' versions with the machines on each, or null when they all match. */
export function getMeshVersionGroups(fleet: MeshFleet): readonly MeshVersionGroup[] | null {
  const groups = new Map<string, string[]>();
  for (const machine of fleet.machines) {
    if (machine.agentVersion === null) continue;
    const names = groups.get(machine.agentVersion) ?? [];
    names.push(machine.name);
    groups.set(machine.agentVersion, names);
  }
  if (groups.size < 2) return null;
  return [...groups].map(([version, machines]) => ({ version, machines }));
}

export const CERT_WARNING_DAYS = 30;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function formatPath(path: MeshPath | null, resolve: MessageResolver = mSource): string {
  return path ?? resolve(msg({ context: "network path of a connection" })`unknown`);
}

/** "Up 3h 12m", "Up 2d 4h"; null when the hub gave no start time. */
export function formatTunnelUptime(
  connectedSince: number | null,
  now: number,
  resolve: MessageResolver = mSource,
): string | null {
  if (connectedSince === null) return null;
  const elapsed = Math.max(0, now - connectedSince);
  if (elapsed < MINUTE) return resolve(msg("Up less than a minute"));
  if (elapsed < HOUR) {
    return resolve(msg`Up ${{ minutes: String(Math.floor(elapsed / MINUTE)) }}m`);
  }
  if (elapsed < DAY) {
    return resolve(
      msg`Up ${{ hours: String(Math.floor(elapsed / HOUR)) }}h ${{ minutes: String(Math.floor((elapsed % HOUR) / MINUTE)) }}m`,
    );
  }
  return resolve(
    msg`Up ${{ days: String(Math.floor(elapsed / DAY)) }}d ${{ hours: String(Math.floor((elapsed % DAY) / HOUR)) }}h`,
  );
}

export function formatServiceUnavailable(
  since: number | null,
  now: number,
  resolve: MessageResolver = mSource,
): string {
  if (since === null || now - since < MINUTE) return resolve(msg("T3 unavailable"));
  const elapsed = Math.max(0, now - since);
  if (elapsed < HOUR)
    return resolve(msg`T3 unavailable for ${{ count: String(Math.floor(elapsed / MINUTE)) }}m`);
  if (elapsed < DAY)
    return resolve(msg`T3 unavailable for ${{ count: String(Math.floor(elapsed / HOUR)) }}h`);
  return resolve(msg`T3 unavailable for ${{ count: String(Math.floor(elapsed / DAY)) }}d`);
}

export interface CertificateExpiry {
  readonly label: string;
  /** Expired, or fewer than `CERT_WARNING_DAYS` days left. */
  readonly warn: boolean;
}

/** "Certificate expires in 12 days", warning under 30 days; "expired 3 days ago" once past. */
export function formatCertificateExpiry(
  certNotAfter: number | null,
  now: number,
  resolve: MessageResolver = mSource,
): CertificateExpiry {
  if (certNotAfter === null)
    return { label: resolve(msg("Certificate expiry unknown")), warn: false };
  const remaining = certNotAfter - now;
  if (remaining <= 0) {
    const ago = -remaining;
    const label =
      ago < HOUR
        ? resolve(msg("Certificate expired just now"))
        : ago < DAY
          ? resolve(
              msg`${plural({ count: Math.floor(ago / HOUR) }, { one: part`Certificate expired ${{ count: Math.floor(ago / HOUR) }} hour ago`, other: part`Certificate expired ${{ count: Math.floor(ago / HOUR) }} hours ago` })}`,
            )
          : resolve(
              msg`${plural({ count: Math.floor(ago / DAY) }, { one: part`Certificate expired ${{ count: Math.floor(ago / DAY) }} day ago`, other: part`Certificate expired ${{ count: Math.floor(ago / DAY) }} days ago` })}`,
            );
    return { label, warn: true };
  }
  const label =
    remaining < HOUR
      ? resolve(msg("Certificate expires in under an hour"))
      : remaining < DAY
        ? resolve(
            msg`${plural({ count: Math.floor(remaining / HOUR) }, { one: part`Certificate expires in ${{ count: Math.floor(remaining / HOUR) }} hour`, other: part`Certificate expires in ${{ count: Math.floor(remaining / HOUR) }} hours` })}`,
          )
        : resolve(
            msg`${plural({ count: Math.floor(remaining / DAY) }, { one: part`Certificate expires in ${{ count: Math.floor(remaining / DAY) }} day`, other: part`Certificate expires in ${{ count: Math.floor(remaining / DAY) }} days` })}`,
          );
  return { label, warn: remaining < CERT_WARNING_DAYS * DAY };
}

const ALERT_LABELS: Readonly<Record<string, string | Msg>> = {
  "cert-expiry": msg({ context: "machine alert" })`Certificate expiring`,
  disconnected: msg({ context: "machine alert" })`Disconnected`,
};

/** A known alert in the current language; an alert the app does not know is the hub's own text. */
export function formatAlert(alert: string, resolve: MessageResolver = mSource): string {
  const label = ALERT_LABELS[alert];
  return label === undefined ? alert : resolve(label);
}

export function formatRtt(rttMs: number, resolve: MessageResolver = mSource): string {
  return resolve(
    msg({
      context: "round-trip time in milliseconds",
    })`${{ rtt: String(Math.max(0, Math.round(rttMs))) }} ms`,
  );
}

/**
 * The phone's hub request, labelled as what it is. The viewer connection is a different
 * connection and can take the other path (split DNS, a network change, a pooled connection).
 */
export function describeHubRequest(
  request: MeshHubRequest,
  resolve: MessageResolver = mSource,
): {
  readonly path: string;
  readonly rtt: string;
  readonly note: string;
} {
  return {
    path: resolve(msg`Hub request path: ${{ path: formatPath(request.path, resolve) }}`),
    rtt: resolve(msg`Round-trip time: ${{ rtt: formatRtt(request.rttMs, resolve) }}`),
    note: resolve(
      msg("This phone's last request to the hub; the viewer connection can use a different path."),
    ),
  };
}
