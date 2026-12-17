/** Plans and limits, contract C8. Changing any value here needs the Emperor's approval. */

export const PLANS = ["free", "pro", "enterprise"] as const;
export type Plan = (typeof PLANS)[number];

interface PlanRules {
  /** Non-deleted projects per org; null = unlimited. Enforced by the dashboard only. */
  projects: number | null;
  /** Default daily request limit per project; null = none. */
  dailyRequestLimit: number | null;
  /** Per-request telemetry history kept by the gateway. */
  retentionDays: number;
  /** Mode `auto` and model `"auto"`. */
  routing: boolean;
}

export const PLAN_RULES: Readonly<Record<Plan, PlanRules>> = {
  free: { projects: 1, dailyRequestLimit: 5000, retentionDays: 7, routing: false },
  pro: { projects: 3, dailyRequestLimit: null, retentionDays: 90, routing: true },
  enterprise: { projects: null, dailyRequestLimit: null, retentionDays: 365, routing: true },
};

export const ENVIRONMENTS_PER_PROJECT = 3;
/** Requests are rejected (429) above this multiple of the daily limit. */
export const HARD_BLOCK_MULTIPLIER = 10;
export const TRIAL_DAYS = 14;
/** Founding price places, counting every org ever marked founding. */
export const FOUNDING_CAP = 5;

/** Monthly prices in INR, as shown. Enterprise is custom. */
export const PRICES_INR = { free: 0, pro: 14999, founding: 9999 } as const;
/** Razorpay plan amounts in paise. */
export const PRICES_PAISE = { pro: 1_499_900, founding: 999_900 } as const;

export function isPlan(value: string): value is Plan {
  return (PLANS as readonly string[]).includes(value);
}

/** Max non-deleted projects for the plan; null = unlimited. */
export function projectLimit(plan: Plan): number | null {
  return PLAN_RULES[plan].projects;
}

export function retentionDays(plan: Plan): number {
  return PLAN_RULES[plan].retentionDays;
}

/**
 * A project's effective daily request limit: `projects.daily_request_limit` when set,
 * else the plan default. null = no limit.
 */
export function dailyLimitFor(plan: Plan, override: number | null | undefined): number | null {
  return override ?? PLAN_RULES[plan].dailyRequestLimit;
}

export function canCreateProject(plan: Plan, existingProjects: number): boolean {
  const limit = projectLimit(plan);
  return limit === null || existingProjects < limit;
}
