import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db/client";
import { formatDayTime } from "@/lib/format";
import { requireAdmin } from "@/server/access";
import { isAuditAction, listAudit } from "@/server/admin-ops";
import { AUDIT_ACTIONS } from "@/server/audit";

export const metadata: Metadata = { title: "Audit log" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PAGE = 50;
const th = "px-3 py-2 text-left font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-muted";
const td = "px-3 py-2 align-top";

/** Audit log viewer (2.5.11), ROUTY_ADMIN_EMAILS only. Filters: org, action. Details never hold secrets (2.14). */
export default async function AuditPage({ searchParams }: PageProps<"/admin/audit">) {
  await requireAdmin();
  const sp = await searchParams;
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const org = str(sp.org);
  const action = str(sp.action);
  const before = Number(str(sp.before)) || undefined;
  const orgId = UUID.test(org) ? org : undefined;
  const rows = await listAudit(getDb(), { orgId, action: isAuditAction(action) ? action : undefined, before, limit: PAGE });
  const next = rows.length === PAGE ? rows[rows.length - 1].id : null;
  const query = (extra: Record<string, string | number>) =>
    `/admin/audit?${new URLSearchParams({ ...(orgId ? { org: orgId } : {}), ...(isAuditAction(action) ? { action } : {}), ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, String(v)])) })}`;

  return (
    <div className="mx-auto w-full max-w-7xl px-5 py-10 sm:px-8">
      <p className="text-sm">
        <Link href="/admin" className="text-sage underline underline-offset-2">
          ← Admin
        </Link>
      </p>
      <h1 className="mt-3 text-2xl font-bold tracking-tight">Audit log</h1>
      <form className="mt-6 flex flex-wrap items-end gap-3" action="/admin/audit">
        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">Org id</span>
          <input name="org" defaultValue={org} placeholder="uuid" className="h-9 w-80 rounded-md border border-line-strong bg-panel px-3 font-mono text-sm" />
        </label>
        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">Action</span>
          <select name="action" defaultValue={isAuditAction(action) ? action : ""} className="h-9 rounded-md border border-line-strong bg-panel px-3 text-sm">
            <option value="">All actions</option>
            {AUDIT_ACTIONS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="h-9 rounded-md border border-line-strong px-4 text-sm hover:border-sage/50">
          Filter
        </button>
      </form>
      {org && !orgId && <p className="mt-3 text-sm text-danger">That isn&apos;t an org id; showing every org.</p>}
      <div className="mt-6 overflow-x-auto rounded-lg border border-line bg-panel">
        <table className="w-full min-w-[1000px] text-sm">
          <thead className="border-b border-line">
            <tr>
              <th className={th}>Time (IST)</th>
              <th className={th}>Actor</th>
              <th className={th}>Action</th>
              <th className={th}>Org</th>
              <th className={th}>User</th>
              <th className={th}>Target</th>
              <th className={th}>Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.length === 0 && (
              <tr>
                <td className={td} colSpan={7}>
                  No entries.
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.id} data-audit={r.action}>
                <td className={`${td} whitespace-nowrap`}>{formatDayTime(r.createdAt.toISOString())}</td>
                <td className={td}>{r.actor}</td>
                <td className={`${td} font-mono text-xs`}>{r.action}</td>
                <td className={td}>
                  {r.orgId ? (
                    <Link href={`/admin/audit?org=${r.orgId}`} className="underline underline-offset-2">
                      {r.orgName ?? r.orgId.slice(0, 8)}
                    </Link>
                  ) : (
                    "–"
                  )}
                </td>
                <td className={td}>{r.userEmail ?? "–"}</td>
                <td className={`${td} font-mono text-xs`}>{r.targetType ? `${r.targetType} ${r.targetId ?? ""}` : "–"}</td>
                <td className={`${td} max-w-md break-all font-mono text-xs text-muted`}>{JSON.stringify(r.details)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {next !== null && (
        <p className="mt-4">
          <Link href={query({ before: next })} className="text-sm text-sage underline underline-offset-2">
            Older entries →
          </Link>
        </p>
      )}
    </div>
  );
}
