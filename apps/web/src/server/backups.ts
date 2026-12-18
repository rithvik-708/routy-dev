import "server-only";

/**
 * The admin database card's "last backup" line (2.5.11, C4.4): the newest object under
 * `control/` in ROUTY_BACKUP_BUCKET, read with the Cloud Run service account's token from the
 * metadata server (no SDK). The service account needs read access to the bucket
 * (scripts/setup-backup.sh grants roles/storage.objectViewer).
 */
export type BackupStatus =
  | { state: "not_configured" }
  | { state: "unavailable" }
  | { state: "none" }
  | { state: "ok"; name: string; updated: string; sizeBytes: number; stale: boolean };

/** "No backup in the last 26 h" (2.5.11). */
export const STALE_AFTER_MS = 26 * 3_600_000;

type Fetch = typeof fetch;

export function newestBackup(items: { name: string; updated: string; size: string }[], now: number): BackupStatus {
  const dumps = items.filter((i) => i.name.endsWith(".dump.gz"));
  if (dumps.length === 0) return { state: "none" };
  const newest = dumps.reduce((a, b) => (Date.parse(b.updated) > Date.parse(a.updated) ? b : a));
  return {
    state: "ok",
    name: newest.name,
    updated: newest.updated,
    sizeBytes: Number(newest.size),
    stale: now - Date.parse(newest.updated) > STALE_AFTER_MS,
  };
}

export async function lastBackup(
  env: Readonly<Record<string, string | undefined>> = process.env,
  fetchImpl: Fetch = fetch,
  now = Date.now(),
): Promise<BackupStatus> {
  const m = /^gs:\/\/([a-z0-9][a-z0-9._-]{1,220})\/?$/.exec(env.ROUTY_BACKUP_BUCKET ?? "");
  if (!m) return { state: "not_configured" };
  try {
    const tokenRes = await fetchImpl(
      "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
      { headers: { "Metadata-Flavor": "Google" }, signal: AbortSignal.timeout(2000) },
    );
    if (!tokenRes.ok) return { state: "unavailable" };
    const { access_token } = (await tokenRes.json()) as { access_token?: string };
    if (!access_token) return { state: "unavailable" };
    const items: { name: string; updated: string; size: string }[] = [];
    let pageToken: string | undefined;
    // 14 days of daily dumps fit in one page; follow pages anyway, up to a few.
    for (let page = 0; page < 5; page++) {
      const url = new URL(`https://storage.googleapis.com/storage/v1/b/${m[1]}/o`);
      url.searchParams.set("prefix", "control/");
      url.searchParams.set("fields", "items(name,updated,size),nextPageToken");
      if (pageToken) url.searchParams.set("pageToken", pageToken);
      const res = await fetchImpl(url, { headers: { Authorization: `Bearer ${access_token}` }, signal: AbortSignal.timeout(5000) });
      if (!res.ok) return { state: "unavailable" };
      const body = (await res.json()) as { items?: typeof items; nextPageToken?: string };
      items.push(...(body.items ?? []));
      pageToken = body.nextPageToken;
      if (!pageToken) break;
    }
    return newestBackup(items, now);
  } catch {
    return { state: "unavailable" };
  }
}
