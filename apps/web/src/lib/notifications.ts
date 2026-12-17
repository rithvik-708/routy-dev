/**
 * Usage notifications (2.9): the gateway's limit state → bell, toast, modal and banner, with the
 * spec's exact texts. Pure, so the decision table is unit-tested.
 */
import type { LimitState } from "@routy/shared";
import { formatCount, formatTimeIST } from "./format";

export const DISMISS_KINDS = ["limit_warning", "limit_exceeded", "limit_blocked"] as const;
export type DismissKind = (typeof DISMISS_KINDS)[number];
export type Dismissed = Record<DismissKind, boolean>;

/** The fields of C12 #3 (plus `dismissed`) the notifications need. */
export interface UsageSnapshot {
  project_id: string;
  day: string;
  limit: number | null;
  requests: number;
  unanalysed_requests: number;
  state: LimitState;
  exceeded_at: string | null;
  dismissed?: Dismissed;
}

export interface NotificationPlan {
  bell: { text: string; urgent: boolean } | null;
  toast: { key: string; tone: "warning" | "error"; text: string } | null;
  modal: { kind: DismissKind; title: string; body: string } | null;
  banner: { tone: "amber" | "red"; text: string; cta: string } | null;
}

const NONE: NotificationPlan = { bell: null, toast: null, modal: null, banner: null };
const RESET = "5:30 am IST";

/** localStorage key: one toast per user, project, UTC day and state. */
export function toastKey(userId: string, u: Pick<UsageSnapshot, "project_id" | "day">, state: LimitState): string {
  return `routy:toast:${userId}:${u.project_id}:${u.day}:${state}`;
}

/**
 * What to show for one project. `toastSeen` says whether this state's toast was already shown
 * today (localStorage); `dismissed` comes from the server (notification_dismissals).
 */
export function notificationPlan(u: UsageSnapshot, project: string, opts: { userId: string; toastSeen: boolean }): NotificationPlan {
  // Pro/Enterprise projects without a limit never show these.
  if (u.limit === null || u.state === "ok") return NONE;
  const dismissed = u.dismissed ?? { limit_warning: false, limit_exceeded: false, limit_blocked: false };
  const toast = (tone: "warning" | "error", text: string) => (opts.toastSeen ? null : { key: toastKey(opts.userId, u, u.state), tone, text });
  const at = u.exceeded_at ? formatTimeIST(u.exceeded_at) : null;
  const unanalysed = formatCount(u.unanalysed_requests);

  if (u.state === "warning") {
    return {
      bell: { text: `${project}: 80% of today's limit used (${formatCount(u.requests)}/${formatCount(u.limit)})`, urgent: false },
      toast: toast("warning", `${project} has used 80% of today's request limit.`),
      modal: null,
      banner: null,
    };
  }

  if (u.state === "exceeded") {
    return {
      bell: { text: `${project}: daily limit reached${at ? ` at ${at} IST` : ""}`, urgent: true },
      toast: toast("warning", `Daily limit reached on ${project}. Requests still go through but aren't analysed.`),
      modal: dismissed.limit_exceeded
        ? null
        : {
            kind: "limit_exceeded",
            title: "You've hit today's request limit",
            body:
              `${project} reached ${formatCount(u.limit)} requests today${at ? ` at ${at} IST` : ""}. ` +
              "Your app is fine: Routy keeps forwarding every request to your provider. " +
              "But requests after that aren't analysed, so they won't show up in your history or savings. " +
              `${unanalysed} so far. The limit resets at ${RESET}.`,
          },
      banner: {
        tone: "amber",
        text: `Daily limit reached${at ? ` at ${at} IST` : ""}. ${unanalysed} requests weren't analysed. Resets ${RESET}.`,
        cta: "Upgrade",
      },
    };
  }

  // blocked: its own modal kind, shown even if the exceeded one was dismissed.
  return {
    bell: { text: `${project}: requests are being rejected`, urgent: true },
    toast: toast("error", `${project}: requests are being rejected`),
    modal: dismissed.limit_blocked
      ? null
      : {
          kind: "limit_blocked",
          title: "Requests are being rejected",
          body:
            `${project} sent ${formatCount(u.requests)} requests today, 10× its daily limit. ` +
            `Routy is now returning 429 errors to your app until ${RESET}. Upgrade to Pro to lift the limit.`,
        },
    banner: { tone: "red", text: `Routy is rejecting requests for ${project} until ${RESET} (10× its daily limit).`, cta: "Upgrade now" },
  };
}
