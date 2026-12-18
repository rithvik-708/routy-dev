"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  type AdminResult,
  clearGraceAction,
  createInviteAction,
  reencryptAction,
  setFoundingAction,
  setDailyLimitAction,
  setOrgPlanAction,
  setTrialEndAction,
} from "@/app/(app)/admin/actions";
import { Button } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/CopyButton";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/Dialog";
import { helpClass, inputClass, labelClass } from "@/components/ui/fields";
import { formatCount, formatDay, formatDayTime } from "@/lib/format";

export interface AdminOrgView {
  id: string;
  name: string;
  ownerEmail: string | null;
  createdAt: string;
  effectivePlan: string;
  plan: string;
  trialEndsAt: string | null;
  planGraceUntil: string | null;
  founding: "yes" | "lapsed" | "no";
  subscriptionStatus: string | null;
  /** Payments stopped on the founding subscription: clearing grace ends the founding price. */
  clearingGraceEndsFounding: boolean;
  projects: { id: string; name: string; slug: string; dailyRequestLimit: number | null }[];
  /** null = unknown (gateway unavailable, or not in C12 #8's top 200). */
  requestsToday: number | null;
}

export interface InviteView {
  code: string;
  note: string | null;
  createdAt: string;
  createdByEmail: string | null;
  usedAt: string | null;
  usedByOrgName: string | null;
}

const th = "px-3 py-2 text-left font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-muted";
const td = "px-3 py-2.5 align-top";

function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = <T extends object>(fn: () => Promise<AdminResult<T>>, success: string, onOk?: (r: AdminResult<T> & { ok: true }) => void) => {
    setError(null);
    start(async () => {
      const r = await fn();
      if (!r.ok) return setError(r.error);
      toast.success(r.changed === false ? "No change." : success);
      onOk?.(r);
    });
  };
  return { pending, error, run };
}

function ErrorLine({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="text-sm text-danger">
      {error}
    </p>
  ) : null;
}

export function AdminOrgsTable({ orgs }: { orgs: AdminOrgView[] }) {
  if (orgs.length === 0) return <p className="rounded-lg border border-line bg-panel p-6 text-sm text-muted">No orgs found.</p>;
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-panel">
      <table className="w-full min-w-[1100px] text-sm">
        <thead className="border-b border-line">
          <tr>
            <th className={th}>Org</th>
            <th className={th}>Owner</th>
            <th className={th}>Created</th>
            <th className={th}>Effective plan</th>
            <th className={th}>Plan</th>
            <th className={th}>Trial ends</th>
            <th className={th}>Founding</th>
            <th className={th}>Subscription</th>
            <th className={th}>Projects</th>
            <th className={th}>Requests today</th>
            <th className={th}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {orgs.map((o) => (
            <tr key={o.id} data-org={o.id}>
              <td className={td}>
                <div className="font-medium">{o.name}</div>
                <div className="font-mono text-[11px] text-muted">{o.id.slice(0, 8)}</div>
              </td>
              <td className={td}>{o.ownerEmail ?? "–"}</td>
              <td className={td}>{formatDay(o.createdAt)}</td>
              <td className={td}>{o.effectivePlan}</td>
              <td className={td}>{o.plan}</td>
              <td className={td}>{o.trialEndsAt ? formatDayTime(o.trialEndsAt) : "–"}</td>
              <td className={td}>{o.founding === "yes" ? "✓" : o.founding === "lapsed" ? "lapsed" : "–"}</td>
              <td className={td}>{o.subscriptionStatus ?? "–"}</td>
              <td className={td}>{o.projects.length}</td>
              <td className={td}>{o.requestsToday === null ? "–" : formatCount(o.requestsToday)}</td>
              <td className={td}>
                <ManageOrg org={o} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ManageOrg({ org }: { org: AdminOrgView }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" aria-label={`Manage ${org.ownerEmail ?? org.name}`}>
          Manage
        </Button>
      </DialogTrigger>
      <DialogContent title={org.name} description={`${org.ownerEmail ?? "No owner"} · effective plan ${org.effectivePlan}`} className="max-w-xl">
        <div className="mt-5 grid gap-7">
          <PlanForm org={org} />
          <TrialForm org={org} />
          <GraceAndFounding org={org} />
          <section className="grid gap-3">
            <h3 className="text-sm font-semibold">Daily request limit per project</h3>
            {org.projects.length === 0 ? (
              <p className={helpClass}>No projects.</p>
            ) : (
              org.projects.map((p) => <LimitForm key={p.id} project={p} />)
            )}
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PlanForm({ org }: { org: AdminOrgView }) {
  const [plan, setPlan] = useState(org.plan);
  const { pending, error, run } = useAction();
  return (
    <form
      className="grid gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => setOrgPlanAction({ orgId: org.id, plan }), "Plan saved.");
      }}
    >
      <label className="grid gap-1.5">
        <span className={labelClass}>Plan</span>
        <select className={inputClass} value={plan} onChange={(e) => setPlan(e.target.value)}>
          <option value="free">free</option>
          <option value="pro">pro</option>
          <option value="enterprise">enterprise</option>
        </select>
      </label>
      <p className={helpClass}>The paid plan. During a trial the effective plan is Pro whatever this says.</p>
      <ErrorLine error={error} />
      <div>
        <Button type="submit" size="sm" disabled={pending || plan === org.plan}>
          {pending ? "Saving…" : "Save plan"}
        </Button>
      </div>
    </form>
  );
}

function TrialForm({ org }: { org: AdminOrgView }) {
  const [date, setDate] = useState("");
  const { pending, error, run } = useAction();
  const extend = (days: 7 | 14) =>
    run(() => setTrialEndAction({ orgId: org.id, extendDays: days, currentTrialEnd: org.trialEndsAt }), `Trial extended by ${days} days.`);
  return (
    <section className="grid gap-2">
      <h3 className="text-sm font-semibold">Trial end</h3>
      <p className={helpClass}>Now: {org.trialEndsAt ? formatDayTime(org.trialEndsAt) : "no trial"}. +7 / +14 count from the current end, or from now if it has passed.</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={pending} onClick={() => extend(7)}>
          +7 days
        </Button>
        <Button size="sm" disabled={pending} onClick={() => extend(14)}>
          +14 days
        </Button>
      </div>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => setTrialEndAction({ orgId: org.id, date }), "Trial end saved.");
        }}
      >
        <label className="grid gap-1.5">
          <span className={labelClass}>Or end it on</span>
          <input type="date" className={inputClass} value={date} required onChange={(e) => setDate(e.target.value)} />
        </label>
        <Button type="submit" size="sm" disabled={pending || date === ""}>
          Set date
        </Button>
      </form>
      <p className={helpClass}>Runs to the end of that day (IST). A past date ends the trial now.</p>
      <ErrorLine error={error} />
    </section>
  );
}

function GraceAndFounding({ org }: { org: AdminOrgView }) {
  const grace = useAction();
  const founding = useAction();
  return (
    <section className="grid gap-4">
      <div className="grid gap-2">
        <h3 className="text-sm font-semibold">Payment grace</h3>
        <p className={helpClass}>{org.planGraceUntil ? `Grace until ${formatDayTime(org.planGraceUntil)}.` : "No grace period."}</p>
        {org.planGraceUntil && org.clearingGraceEndsFounding && (
          <p role="note" className="text-sm text-amber">
            Payments have stopped on the founding subscription: this also ends the founding price.
          </p>
        )}
        {org.planGraceUntil && (
          <div>
            <Button size="sm" disabled={grace.pending} onClick={() => grace.run(() => clearGraceAction({ orgId: org.id }), "Grace cleared.")}>
              Clear grace
            </Button>
          </div>
        )}
        <ErrorLine error={grace.error} />
      </div>
      <div className="grid gap-2">
        <h3 className="text-sm font-semibold">Founding</h3>
        <p className={helpClass}>
          {org.founding === "no" ? "Not founding." : org.founding === "lapsed" ? "Founding, lapsed." : "Founding price, for life while subscribed."}
        </p>
        <div>
          <Button
            size="sm"
            disabled={founding.pending}
            onClick={() =>
              founding.run(
                () => setFoundingAction({ orgId: org.id, founding: org.founding === "no" }),
                org.founding === "no" ? "Marked founding." : "Founding removed.",
              )
            }
          >
            {org.founding === "no" ? "Mark founding" : "Unmark founding"}
          </Button>
        </div>
        <ErrorLine error={founding.error} />
      </div>
    </section>
  );
}

function LimitForm({ project }: { project: AdminOrgView["projects"][number] }) {
  const initial = project.dailyRequestLimit === null ? "" : String(project.dailyRequestLimit);
  const [value, setValue] = useState(initial);
  const { pending, error, run } = useAction();
  return (
    <form
      className="grid gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => setDailyLimitAction({ projectId: project.id, limit: value }), "Limit saved.");
      }}
    >
      <label className="grid gap-1.5">
        <span className={labelClass}>
          {project.name} <span className="font-mono text-xs text-muted">{project.slug}</span>
        </span>
        <div className="flex gap-2">
          <input
            className={inputClass}
            inputMode="numeric"
            placeholder="Plan default"
            value={value}
            aria-label={`Daily request limit for ${project.slug}`}
            onChange={(e) => setValue(e.target.value)}
          />
          <Button type="submit" size="sm" disabled={pending || value.trim() === initial}>
            Save
          </Button>
        </div>
      </label>
      <p className={helpClass}>Blank = plan default.</p>
      <ErrorLine error={error} />
    </form>
  );
}

export function AdminInvites({ used, cap, invites }: { used: number; cap: number; invites: InviteView[] }) {
  const [note, setNote] = useState("");
  const [link, setLink] = useState<string | null>(null);
  const { pending, error, run } = useAction();
  return (
    <section className="mt-12 grid gap-3" aria-labelledby="invites-heading">
      <h2 id="invites-heading" className="text-base font-semibold">
        Founding invites
      </h2>
      <p className="text-sm" data-testid="founding-used">
        {used} of {cap} founding places used
      </p>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => createInviteAction({ note }), "Invite code created.", (r) => {
            setLink(r.link);
            setNote("");
          });
        }}
      >
        <label className="grid gap-1.5">
          <span className={labelClass}>Note</span>
          <input className={`${inputClass} w-72`} value={note} maxLength={200} placeholder="e.g. startup name" onChange={(e) => setNote(e.target.value)} />
        </label>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Creating…" : "Create code"}
        </Button>
      </form>
      <ErrorLine error={error} />
      {link && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-line-strong bg-panel px-3 py-2">
          <code className="font-mono text-sm" data-testid="invite-link">
            {link}
          </code>
          <CopyButton value={link} label="Copy link" />
        </div>
      )}
      {invites.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-line bg-panel">
          <table className="w-full min-w-[700px] text-sm">
            <thead className="border-b border-line">
              <tr>
                <th className={th}>Code</th>
                <th className={th}>Note</th>
                <th className={th}>Created</th>
                <th className={th}>Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {invites.map((i) => (
                <tr key={i.code} data-invite={i.code}>
                  <td className={`${td} font-mono`}>{i.code}</td>
                  <td className={td}>{i.note ?? "–"}</td>
                  <td className={td}>
                    {formatDay(i.createdAt)}
                    {i.createdByEmail ? <span className="text-muted"> · {i.createdByEmail}</span> : null}
                  </td>
                  <td className={td}>{i.usedAt ? `Used by ${i.usedByOrgName ?? "a deleted org"}, ${formatDay(i.usedAt)}` : "Unused"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function ReencryptButton({ pending: stale }: { pending: number }) {
  const { pending, error, run } = useAction();
  const [last, setLast] = useState<string | null>(null);
  return (
    <div className="grid gap-2">
      <div>
        <Button
          size="sm"
          disabled={pending}
          onClick={() =>
            run(() => reencryptAction(), "Re-encryption finished.", (r) =>
              setLast(`${r.reencrypted} re-encrypted across ${r.projects} project(s)${r.failed ? `, ${r.failed} could not be decrypted` : ""}.`),
            )
          }
        >
          {pending ? "Re-encrypting…" : "Re-encrypt credentials"}
        </Button>
      </div>
      <p className={helpClass}>{stale === 0 ? "Every credential is on the current key." : `${stale} credential(s) on an older key.`}</p>
      {last && <p className="text-sm">{last}</p>}
      <ErrorLine error={error} />
    </div>
  );
}
