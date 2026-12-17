/** Overview texts and rules (2.5.3, C12 #4). Pure, so they're unit-tested. */
import type { OverviewWindow, Plan } from "@routy/shared";

export const WINDOW_DAYS: Record<OverviewWindow, number> = { "24h": 1, "7d": 7, "30d": 30 };

/** The shadow estimate scaled to a month: estimated_saving × 30 / window_days. */
export function monthlySavingUsd(estimatedSavingUsd: number, window: OverviewWindow): number {
  return (estimatedSavingUsd * 30) / WINDOW_DAYS[window];
}

export interface SavingsCta {
  text: string;
  href: string | null;
}

/** The savings card's call to action by plan and gateway capability. */
export function savingsCta(plan: Plan, gatewayModes: readonly string[] | null, slug: string): SavingsCta {
  if (plan === "free") return { text: "Upgrade to turn routing on", href: "/billing" };
  if (!gatewayModes?.includes("auto")) return { text: "Routing goes live soon. We'll tell you.", href: null };
  return { text: "Try routing in staging", href: `/p/${slug}/routing?env=staging` };
}

/** The line under the cards when requests went over the limit (24h spans today and yesterday, C12 #4). */
export function unanalysedLine(requests: string, cost: string, window: OverviewWindow): string {
  const when = window === "24h" ? " today and yesterday" : "";
  return `${requests} requests went over your daily limit${when} and weren't analysed (${cost} spend counted).`;
}

export function proxiedLine(requests: string): string {
  return `${requests} other API calls (embeddings, files, audio…) passed through without analysis.`;
}

export function isOverviewWindow(v: string | null | undefined): v is OverviewWindow {
  return v === "24h" || v === "7d" || v === "30d";
}
