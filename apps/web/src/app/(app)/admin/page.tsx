import type { Metadata } from "next";
import Link from "next/link";
import { AdminInvites, AdminOrgsTable, type AdminOrgView, ReencryptButton } from "@/components/app/AdminPanel";
import { formatDayTime } from "@/lib/format";
import { DB_LIMIT_MB, DB_WARN_MB, clearingGraceEndsFounding, credentialsNotOnCurrentKey, databaseSizeBytes } from "@/server/admin-ops";
import { lastBackup } from "@/server/backups";
import { currentCredentialsKey } from "@/server/credentials-key";
import { getDb } from "@/db/client";
import { requireAdmin } from "@/server/access";
import { FOUNDING_CAP, foundingPlacesUsed, listAdminOrgs, listInviteCodes } from "@/server/admin-service";
import { gateway } from "@/server/gateway";

export const metadata: Metadata = { title: "Admin" };

/** C12 #8 lists the top 200 projects by requests. */
const ADMIN_USAGE_TOP = 200;

/**
 * ROUTY_ADMIN_EMAILS only; everyone else gets 404 (2.3). P1 part of 2.5.11: orgs with plan,
 * trial and limit actions, and founding invites. The database and gateway cards, audit viewer
 * and re-encryption are P2.
 */
export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  await requireAdmin();
  const q = (await searchParams).q;
  const search = typeof q === "string" ? q.slice(0, 100) : "";
  const db = getDb();
  const keyVersion = currentKeyVersion();
  const [orgs, used, invites, usage, dbBytes, backup, caps, staleCreds] = await Promise.all([
    listAdminOrgs(db, { search, limit: 100 }),
    foundingPlacesUsed(db),
    listInviteCodes(db),
    gateway().adminUsage(new Date().toISOString().slice(0, 10)),
    databaseSizeBytes(db).catch(() => null),
    lastBackup(),
    gateway().capabilities(),
    keyVersion === null ? Promise.resolve(null) : credentialsNotOnCurrentKey(db, keyVersion),
  ]);
  const dbMb = dbBytes === null ? null : dbBytes / 1_048_576;

  const byProject = usage.ok ? new Map(usage.data.projects.map((p) => [p.project_id, p.requests])) : null;
  // A project missing from a full top-200 list may still have requests: unknown, not 0.
  const listFull = usage.ok && usage.data.projects.length >= ADMIN_USAGE_TOP;
  const view: AdminOrgView[] = orgs.map((o) => {
    let requests: number | null = byProject ? 0 : null;
    for (const p of o.projects) {
      const n = byProject?.get(p.id);
      if (n !== undefined) requests = (requests ?? 0) + n;
      else if (listFull) requests = null;
    }
    return {
      id: o.id,
      name: o.name,
      ownerEmail: o.ownerEmail,
      createdAt: o.createdAt.toISOString(),
      effectivePlan: o.effectivePlan,
      plan: o.plan,
      trialEndsAt: o.trialEndsAt?.toISOString() ?? null,
      planGraceUntil: o.planGraceUntil?.toISOString() ?? null,
      founding: o.isFounding ? (o.foundingLapsedAt ? "lapsed" : "yes") : "no",
      subscriptionStatus: o.subscriptionStatus,
      clearingGraceEndsFounding: clearingGraceEndsFounding(o),
      projects: o.projects,
      requestsToday: requests,
    };
  });

  return (
    <div className="mx-auto w-full max-w-7xl px-5 py-10 sm:px-8">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Admin</h1>
        <Link href="/admin/audit" className="text-sm text-sage underline underline-offset-2">
          Audit log
        </Link>
      </div>
      <div className="mt-8 grid gap-4 md:grid-cols-3">
        <Card title="Database" testId="db-card">
          {dbMb === null ? (
            <p className="text-muted">Couldn&apos;t read the database size.</p>
          ) : (
            <p className={dbMb >= DB_WARN_MB ? "text-amber" : undefined}>
              {Math.round(dbMb)} MB of {DB_LIMIT_MB} MB (Supabase Free)
              {dbMb >= DB_WARN_MB && <span className="mt-1 block">Upgrade Supabase to Pro before this reaches 500 MB</span>}
            </p>
          )}
          <p className="mt-2">
            {backup.state === "ok" && !backup.stale && (
              <>
                Last backup {formatDayTime(backup.updated)} · {(backup.sizeBytes / 1024).toFixed(0)} KB
              </>
            )}
            {((backup.state === "ok" && backup.stale) || backup.state === "none") && <span className="text-danger">No backup in the last 26 h</span>}
            {backup.state === "not_configured" && <span className="text-muted">Backups: ROUTY_BACKUP_BUCKET is not set.</span>}
            {backup.state === "unavailable" && <span className="text-muted">Couldn&apos;t read the backup bucket.</span>}
          </p>
        </Card>
        <Card title="Gateway" testId="gateway-card">
          {caps.ok ? (
            <p className="text-sage">
              ● Contract {caps.data.contract_version} · gateway {caps.data.gateway_version}
              <span className="mt-1 block text-paper/80">Modes: {caps.data.modes.join(", ")}</span>
            </p>
          ) : (
            <p className="text-danger">● Unreachable ({caps.reason})</p>
          )}
        </Card>
        <Card title="Provider key encryption" testId="crypto-card">
          {keyVersion === null ? (
            <p className="text-danger">ROUTY_CREDENTIALS_KEY_CURRENT is not set up.</p>
          ) : (
            <>
              <p className="mb-2">Current key: v{keyVersion}</p>
              <ReencryptButton pending={staleCreds ?? 0} />
            </>
          )}
        </Card>
      </div>
      <section className="mt-8 grid gap-3" aria-labelledby="orgs-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="orgs-heading" className="text-base font-semibold">
            Orgs
          </h2>
          <form role="search" className="flex gap-2" action="/admin">
            <input
              type="search"
              name="q"
              defaultValue={search}
              placeholder="Org name, owner email or id"
              aria-label="Search orgs"
              className="h-9 w-64 rounded-md border border-line-strong bg-panel px-3 text-sm text-paper placeholder:text-muted"
            />
          </form>
        </div>
        {!usage.ok && <p className="text-sm text-muted">Today&apos;s requests: usage data is temporarily unavailable.</p>}
        <AdminOrgsTable orgs={view} />
        <p className="text-xs text-muted">Newest 100 orgs{search ? " matching the search" : ""}. Today&apos;s requests count from 5:30 am IST (UTC day).</p>
      </section>
      <AdminInvites
        used={used}
        cap={FOUNDING_CAP}
        invites={invites.map((i) => ({
          code: i.code,
          note: i.note,
          createdAt: i.createdAt.toISOString(),
          createdByEmail: i.createdByEmail,
          usedAt: i.usedAt?.toISOString() ?? null,
          usedByOrgName: i.usedByOrgName,
        }))}
      />
    </div>
  );
}

function currentKeyVersion(): number | null {
  try {
    return currentCredentialsKey().version;
  } catch {
    return null;
  }
}

function Card({ title, testId, children }: { title: string; testId: string; children: React.ReactNode }) {
  return (
    <section data-testid={testId} className="rounded-lg border border-line bg-panel p-4 text-sm">
      <h2 className="mb-2 font-mono text-[11px] uppercase tracking-[0.12em] text-muted">{title}</h2>
      {children}
    </section>
  );
}
