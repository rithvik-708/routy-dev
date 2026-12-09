import { TIER_ORDER, TIER_PROFILE } from "@/lib/constants";
import type { StrategyId, Tier } from "@/types";

/** Illustrative scoring used by the strategy demo. Not Routy's real weights. */
const WEIGHTS: Record<Exclude<StrategyId, "fixed">, { quality: number; cost: number; speed: number }> = {
  balanced: { quality: 0.45, cost: 0.3, speed: 0.25 },
  cheapest: { quality: 0, cost: 1, speed: 0 },
  quality_first: { quality: 1, cost: 0, speed: 0 },
};

export function scoreTiers(strategy: StrategyId, pinned: Tier = "medium"): Record<Tier, number | null> {
  const out = {} as Record<Tier, number | null>;
  for (const t of TIER_ORDER) {
    if (strategy === "fixed") {
      out[t] = t === pinned ? 100 : null;
      continue;
    }
    const w = WEIGHTS[strategy];
    const p = TIER_PROFILE[t];
    out[t] = Math.round(w.quality * p.quality + w.cost * p.cost + w.speed * p.speed);
  }
  return out;
}

export function bestTier(scores: Record<Tier, number | null>): Tier {
  return TIER_ORDER.reduce((best, t) => ((scores[t] ?? -1) > (scores[best] ?? -1) ? t : best), TIER_ORDER[0]);
}
