/**
 * Fixed-window rate limits (2.6), in memory per instance. With max 2 Cloud Run instances the
 * effective limit can be up to twice the number below; that is acceptable for these abuse guards
 * (key creation, credential adds) and keeps Postgres out of it.
 */
export interface RateLimit {
  /** Returns true if allowed, and counts the hit. */
  hit(key: string): boolean;
}

export function createRateLimit(max: number, windowMs: number, now: () => number = Date.now): RateLimit {
  const buckets = new Map<string, { start: number; count: number }>();
  return {
    hit(key) {
      const t = now();
      if (buckets.size > 10_000) {
        for (const [k, b] of buckets) if (t - b.start >= windowMs) buckets.delete(k);
      }
      const b = buckets.get(key);
      if (!b || t - b.start >= windowMs) {
        buckets.set(key, { start: t, count: 1 });
        return true;
      }
      if (b.count >= max) return false;
      b.count++;
      return true;
    },
  };
}

const HOUR = 60 * 60 * 1000;
const g = globalThis as unknown as { __routyLimits?: Record<string, RateLimit> };
g.__routyLimits ??= {
  keyCreate: createRateLimit(20, HOUR),
  credentialAdd: createRateLimit(20, HOUR),
};
/** 20 API keys per user per hour; 20 credential adds/replaces per user per hour (2.6). */
export const limits = g.__routyLimits as { keyCreate: RateLimit; credentialAdd: RateLimit };
