import type { Metadata } from "next";
import { AdminInvites, AdminOrgsTable, type AdminOrgView } from "@/components/app/AdminPanel";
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
  const [orgs, used, invites, usage] = await Promise.all([
    listAdminOrgs(db, { search, limit: 100 }),
    foundingPlacesUsed(db),
    listInviteCodes(db),
    gateway().adminUsage(new Date().toISOString().slice(0, 10)),
  ]);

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
      founding: o.isFounding ? (o.foundingLapsedAt ? "lapsed" : "yes") : "no",
      subscriptionStatus: o.subscriptionStatus,
      projects: o.projects,
      requestsToday: requests,
    };
  });

  return (
    <div className="mx-auto w-full max-w-7xl px-5 py-10 sm:px-8">
      <h1 className="text-2xl font-bold tracking-tight">Admin</h1>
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
