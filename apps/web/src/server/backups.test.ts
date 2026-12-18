import { describe, expect, it, vi } from "vitest";
import { lastBackup, newestBackup } from "./backups";

const NOW = Date.parse("2026-12-20T00:00:00Z");

describe("admin backup line (2.5.11)", () => {
  it("picks the newest dump and flags it after 26 h", () => {
    const items = [
      { name: "control/2026-12-18.dump.gz", updated: "2026-12-18T20:31:00Z", size: "1000" },
      { name: "control/2026-12-19.dump.gz", updated: "2026-12-19T20:31:00Z", size: "2048" },
      { name: "control/readme.txt", updated: "2026-12-19T23:00:00Z", size: "1" },
    ];
    expect(newestBackup(items, NOW)).toEqual({ state: "ok", name: "control/2026-12-19.dump.gz", updated: "2026-12-19T20:31:00Z", sizeBytes: 2048, stale: false });
    expect(newestBackup(items, NOW + 26 * 3_600_000)).toMatchObject({ stale: true });
    expect(newestBackup([], NOW)).toEqual({ state: "none" });
  });

  it("is not configured without ROUTY_BACKUP_BUCKET and never calls out", async () => {
    const f = vi.fn();
    expect(await lastBackup({}, f as never, NOW)).toEqual({ state: "not_configured" });
    expect(await lastBackup({ ROUTY_BACKUP_BUCKET: "s3://nope" }, f as never, NOW)).toEqual({ state: "not_configured" });
    expect(f).not.toHaveBeenCalled();
  });

  it("lists the bucket with the metadata-server token", async () => {
    const calls: string[] = [];
    const f = vi.fn(async (url: string | URL, init?: RequestInit) => {
      calls.push(String(url));
      if (String(url).startsWith("http://metadata.google.internal")) {
        expect((init?.headers as Record<string, string>)["Metadata-Flavor"]).toBe("Google");
        return Response.json({ access_token: "tok" });
      }
      expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer tok");
      return Response.json({ items: [{ name: "control/2026-12-19.dump.gz", updated: "2026-12-19T20:31:00Z", size: "10" }] });
    });
    const r = await lastBackup({ ROUTY_BACKUP_BUCKET: "gs://p-routy-backups" }, f as never, NOW);
    expect(r).toMatchObject({ state: "ok", sizeBytes: 10 });
    expect(calls[1]).toContain("/storage/v1/b/p-routy-backups/o?prefix=control%2F");
  });

  it("is unavailable when the metadata server isn't there (local, tests)", async () => {
    const f = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await lastBackup({ ROUTY_BACKUP_BUCKET: "gs://p-routy-backups" }, f as never, NOW)).toEqual({ state: "unavailable" });
  });
});
