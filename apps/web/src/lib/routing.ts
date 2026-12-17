/** Routing-page rules (2.5.6, C8, C9). Pure, so they're unit-tested and shared by server and client. */
import type { Plan } from "@routy/shared";

export const MODES = ["shadow", "auto", "passthrough"] as const;
export type Mode = (typeof MODES)[number];
export const STRATEGIES = ["balanced", "cheapest", "quality_first"] as const;
export type Strategy = (typeof STRATEGIES)[number];

export type RoutingAvailability = { enabled: true } | { enabled: false; reason: "upgrade" | "coming_soon" };

/**
 * Whether the "Routing" (mode `auto`) option can be chosen: Pro or Enterprise, and the gateway lists
 * `auto` in its capabilities. Unknown capabilities (gateway unreachable) count as missing.
 */
export function routingAvailability(plan: Plan, gatewayModes: readonly string[] | null): RoutingAvailability {
  if (plan === "free") return { enabled: false, reason: "upgrade" };
  if (!gatewayModes?.includes("auto")) return { enabled: false, reason: "coming_soon" };
  return { enabled: true };
}

/** A Free org whose environment still says `auto` (trial ended): the gateway treats it as shadow (C8). */
export function routingPaused(plan: Plan, mode: Mode): boolean {
  return plan === "free" && mode === "auto";
}

/** The production → Routing switch asks first (2.5.6). */
export function needsProductionConfirm(environment: string, from: Mode, to: Mode): boolean {
  return environment === "production" && to === "auto" && from !== "auto";
}

/** "" = no cap. Otherwise a positive dollar amount with at most 2 decimals. Returns null for "no cap". */
export function parseSpendCap(raw: string): { ok: true; value: number | null } | { ok: false; message: string } {
  const s = raw.trim().replace(/^\$/, "");
  if (s === "") return { ok: true, value: null };
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s) || Number(s) <= 0) {
    return { ok: false, message: "Enter an amount in dollars above 0, like 25 or 12.50, or leave it empty for no cap." };
  }
  return { ok: true, value: Number(s) };
}

export const MODE_LABEL: Record<Mode, string> = { shadow: "Shadow", auto: "Routing", passthrough: "Passthrough" };
export const PLAN_LABEL: Record<Plan, string> = { free: "Free", pro: "Pro", enterprise: "Enterprise" };
