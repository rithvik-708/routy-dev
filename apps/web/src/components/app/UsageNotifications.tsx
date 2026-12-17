"use client";

import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogContent } from "@/components/ui/Dialog";
import { type DismissKind, type NotificationPlan, notificationPlan, toastKey } from "@/lib/notifications";
import { cn } from "@/lib/utils";
import { type UsageWithDismissed, useProjectsUsage } from "./usage";

export interface NotifiedProject {
  id: string;
  slug: string;
  name: string;
}

/** The current project on project pages, every project on /projects, none elsewhere (2.9). */
function useWatchedProjects(projects: NotifiedProject[]): NotifiedProject[] {
  const pathname = usePathname();
  const { slug } = useParams<{ slug?: string }>();
  if (pathname === "/projects") return projects;
  if (slug) return projects.filter((p) => p.slug === slug);
  return [];
}

interface Entry {
  project: NotifiedProject;
  usage: UsageWithDismissed;
  plan: NotificationPlan;
}

/** Plans without the toast decision (that needs localStorage, so it's made in an effect). */
function useEntries(projects: NotifiedProject[], userId: string): Entry[] {
  const watched = useWatchedProjects(projects);
  const results = useProjectsUsage(watched.map((p) => p.id));
  return watched.flatMap((project, i) => {
    const usage = results[i]?.data;
    return usage ? [{ project, usage, plan: notificationPlan(usage, project.name, { userId, toastSeen: true }) }] : [];
  });
}

export function NotificationBell({ projects, userId }: { projects: NotifiedProject[]; userId: string }) {
  const items = useEntries(projects, userId).filter((e) => e.plan.bell);
  const urgent = items.some((e) => e.plan.bell!.urgent);
  return (
    <Dropdown.Root>
      <Dropdown.Trigger
        aria-label={items.length ? `Notifications (${items.length})` : "Notifications"}
        className="relative grid size-9 place-items-center rounded-md text-muted hover:bg-sage/10 hover:text-paper"
      >
        <Bell className="size-4" />
        {items.length > 0 && (
          <span
            data-testid="bell-dot"
            aria-hidden="true"
            className={cn("absolute right-1.5 top-1.5 size-2 rounded-full", urgent ? "bg-danger" : "bg-amber")}
          />
        )}
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content align="end" sideOffset={8} className="app-theme z-50 w-80 rounded-md border border-line-strong bg-panel p-1 shadow-xl">
          {items.length === 0 ? (
            <p className="px-3 py-3 text-sm text-muted">No notifications.</p>
          ) : (
            items.map((e) => (
              <Dropdown.Item
                key={e.project.id}
                asChild
                className="flex cursor-pointer gap-2 rounded px-3 py-2.5 text-sm text-paper outline-none data-[highlighted]:bg-sage/10"
              >
                <Link href={`/p/${e.project.slug}`}>
                  <span aria-hidden="true" className={cn("mt-1.5 size-2 shrink-0 rounded-full", e.plan.bell!.urgent ? "bg-danger" : "bg-amber")} />
                  {e.plan.bell!.text}
                </Link>
              </Dropdown.Item>
            ))
          )}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}

/** Toasts (once per user/project/day/state) and the limit pop-up (until dismissed for the day). */
export function UsageAlerts({ projects, userId }: { projects: NotifiedProject[]; userId: string }) {
  const entries = useEntries(projects, userId);
  const queryClient = useQueryClient();
  const [closed, setClosed] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    for (const e of entries) {
      if (!e.plan.bell) continue;
      const key = toastKey(userId, e.usage, e.usage.state);
      let seen = false;
      try {
        seen = localStorage.getItem(key) !== null;
      } catch {
        /* storage unavailable: show the toast */
      }
      const t = notificationPlan(e.usage, e.project.name, { userId, toastSeen: seen }).toast;
      if (!t) continue;
      try {
        localStorage.setItem(key, new Date().toISOString());
      } catch {
        /* ignore */
      }
      (t.tone === "error" ? toast.error : toast.warning)(t.text, { id: key });
    }
  });

  const pending = entries.find((e) => e.plan.modal && !closed.has(`${e.project.id}:${e.usage.day}:${e.plan.modal.kind}`));
  if (!pending) return null;
  const modal = pending.plan.modal!;

  const dismiss = (kind: DismissKind) => {
    const { project, usage } = pending;
    setClosed((s) => new Set(s).add(`${project.id}:${usage.day}:${kind}`));
    queryClient.setQueryData<UsageWithDismissed>(["usage", project.id], (old) =>
      old?.dismissed ? { ...old, dismissed: { ...old.dismissed, [kind]: true } } : old,
    );
    void fetch(`/api/projects/${project.id}/notifications/dismiss`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind, day: usage.day }),
    }).catch(() => {});
  };

  return (
    <Dialog open onOpenChange={(open) => !open && dismiss(modal.kind)}>
      <DialogContent title={modal.title}>
        <p className="text-sm leading-relaxed">{modal.body}</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={() => dismiss(modal.kind)}>
            OK
          </Button>
          <Button asChild size="sm" variant="primary">
            <Link href="/billing" onClick={() => dismiss(modal.kind)}>
              Upgrade to Pro
            </Link>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Amber (exceeded) or red (blocked) banner on project pages until the UTC day resets. */
export function UsageBanner({ projects, userId }: { projects: NotifiedProject[]; userId: string }) {
  const { slug } = useParams<{ slug?: string }>();
  const entries = useEntries(projects, userId);
  const e = slug ? entries.find((x) => x.project.slug === slug) : undefined;
  const banner = e?.plan.banner;
  if (!banner) return null;
  return (
    <div
      role="status"
      data-banner={banner.tone}
      className={cn(
        "flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b px-4 py-2 text-center text-sm",
        banner.tone === "red" ? "border-danger/40 bg-danger/15 text-danger" : "border-amber/40 bg-amber/10 text-amber",
      )}
    >
      <span>{banner.text}</span>
      <Link href="/billing" className="font-semibold underline underline-offset-4">
        {banner.cta}
      </Link>
    </div>
  );
}
