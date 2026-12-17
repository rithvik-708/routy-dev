import type { BenchmarkRow } from "@/types";

/**
 * Routy v2 holdout benchmark, early beta.
 * 12 unseen tasks × 2 runs × 9 strategies = 216 sessions.
 * Each strategy therefore has 24 attempts. Figures are reproduced exactly as
 * reported; `passed` is the corresponding count out of 24.
 */
export const BENCHMARK_ATTEMPTS = 24;
export const BENCHMARK_TASKS = 12;
export const BENCHMARK_RUNS = 2;
export const BENCHMARK_STRATEGIES = 9;
export const BENCHMARK_SESSIONS = BENCHMARK_TASKS * BENCHMARK_RUNS * BENCHMARK_STRATEGIES; // 216

export const BENCHMARK_RESULTS: BenchmarkRow[] = [
  { strategy: "Auto: Balanced", group: "auto", passRate: 79.2, passed: 19 },
  { strategy: "Fixed: MiniMax M3.1 Flash", group: "fixed", passRate: 75.0, passed: 18 },
  { strategy: "Session: Strict/Balanced", group: "session", passRate: 70.8, passed: 17 },
  { strategy: "Session: Adaptive/Balanced", group: "session", passRate: 66.7, passed: 16 },
  { strategy: "Fixed: Nemotron Ultra", group: "fixed", passRate: 58.3, passed: 14 },
  { strategy: "Fixed: Nemotron Lightning", group: "fixed", passRate: 45.8, passed: 11 },
  { strategy: "Fixed: Laguna XS", group: "fixed", passRate: 41.7, passed: 10 },
];

export const HEADLINE_RESULT = BENCHMARK_RESULTS[0];
