export type Tier = "small" | "medium" | "large";

export type TierStatus = "filtered" | "selected" | "standby";

export type StrategyId = "balanced" | "cheapest" | "quality_first" | "fixed";

export type SessionMode = "adaptive" | "strict" | "disabled";

export type SessionAction = "retain" | "switch" | "anchor" | "independent";

export interface NavLink {
  href: `#${string}`;
  label: string;
}

export interface ModelTier {
  tier: Tier;
  label: string;
  /** Example model used in illustrations. */
  model: string;
  modelId: string;
}

export interface Strategy {
  id: StrategyId;
  label: string;
  summary: string;
  selected: Tier;
  rationale: string;
  tradeoff: string;
}

export interface SessionTurn {
  turn: number;
  task: string;
  tier: Tier;
  action: SessionAction;
  note?: string;
}

export interface SessionModeConfig {
  id: SessionMode;
  label: string;
  description: string;
  turns: SessionTurn[];
}

export interface BenchmarkRow {
  strategy: string;
  group: "auto" | "fixed" | "session";
  passRate: number;
  /** Successful attempts out of 24 (12 tasks × 2 runs). */
  passed: number;
}

export interface FaqItem {
  q: string;
  a: string;
}
