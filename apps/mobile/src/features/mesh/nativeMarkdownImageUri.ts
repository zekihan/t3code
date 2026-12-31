import { certificateMediaExtension, loadCertificateMedia } from "../../lib/certificateMedia";
import { selectedClientCertificate } from "../../lib/clientCertificates";

const MAX_LEASES = 32;
type Lease = { readonly uri: string; dispose(): void };
const pending = new Map<string, Promise<Lease>>();
const leases = new Map<string, Lease>();

/**
 * The enriched markdown view draws inline images with a private OkHttp client that cannot present
 * the certificate. Protected URLs become private files; only the newest are kept.
 */
export async function nativeMarkdownImageUri(uri: string): Promise<string> {
  if (selectedClientCertificate(uri) === null) return uri;
  const cached = leases.get(uri);
  if (cached) return cached.uri;
  const download = pending.get(uri);
  if (download) return (await download).uri;

  const created = loadCertificateMedia(uri, new AbortController().signal, {
    extension: certificateMediaExtension(uri),
  });
  pending.set(uri, created);
  try {
    const lease = await created;
    leases.set(uri, lease);
    for (const [key, old] of leases) {
      if (leases.size <= MAX_LEASES) break;
      leases.delete(key);
      try {
        old.dispose();
      } catch {
        // A cleanup failure on an older cache file must not fail the new image.
      }
    }
    return lease.uri;
  } finally {
    pending.delete(uri);
  }
}
