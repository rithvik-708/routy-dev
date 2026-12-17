"use client";

import { Lock } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { IllustrativeTag } from "@/components/ui/MonoLabel";
import { Panel, PanelHeader } from "@/components/ui/Section";
import { MODEL_TIERS, STRATEGIES, TIER_ORDER, TIER_PROFILE } from "@/lib/constants";
import { bestTier, scoreTiers } from "@/lib/strategy-scoring";
import { cn } from "@/lib/utils";
import type { StrategyId } from "@/types";

const METRICS = [
  { key: "quality", label: "Quality prior" },
  { key: "cost", label: "Cost efficiency" },
  { key: "speed", label: "Latency" },
] as const;

export function ModelComparison() {
  const [id, setId] = useState<StrategyId>("balanced");
  const strategy = STRATEGIES.find((s) => s.id === id)!;
  const scores = scoreTiers(id, strategy.selected);
  const winner = bestTier(scores);

  return (
    <Panel className="overflow-hidden">
      <PanelHeader title="strategy simulator" right={<IllustrativeTag />} />
      <div className="p-4 sm:p-6">
        <div
          role="radiogroup"
          aria-label="Routing strategy"
          className="grid grid-cols-2 gap-1 rounded-md border border-line bg-black/50 p-1 sm:grid-cols-4"
          onKeyDown={(e) => {
            const idx = STRATEGIES.findIndex((s) => s.id === id);
            if (e.key === "ArrowRight" || e.key === "ArrowDown") {
              e.preventDefault();
              setId(STRATEGIES[(idx + 1) % STRATEGIES.length].id);
            } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
              e.preventDefault();
              setId(STRATEGIES[(idx - 1 + STRATEGIES.length) % STRATEGIES.length].id);
            }
          }}
        >
          {STRATEGIES.map((s) => {
            const active = s.id === id;
            return (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={active}
                tabIndex={active ? 0 : -1}
                onClick={() => setId(s.id)}
                className={cn(
                  "relative h-10 rounded-sm px-3 text-sm font-medium transition-colors",
                  active ? "text-black" : "text-muted hover:text-paper",
                )}
              >
                {active && (
                  <motion.span
                    layoutId="strategy-pill"
                    className="absolute inset-0 rounded-sm bg-sage"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  />
                )}
                <span className="relative">{s.label}</span>
              </button>
            );
          })}
        </div>

        <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.12em] text-muted">
          strategy: <span className="text-sage-light">{strategy.id}</span>
          <span className="mx-2 text-line-strong">·</span>
          {strategy.summary}
        </p>

        <ul className="mt-5 space-y-2.5" aria-label="Candidate models">
          {TIER_ORDER.map((tier) => {
            const sel = tier === winner;
            const score = scores[tier];
            const profile = TIER_PROFILE[tier];
            return (
              <motion.li
                key={tier}
                layout
                className={cn(
                  "rounded-md border p-3.5 transition-colors duration-300 sm:p-4",
                  sel ? "border-emerald/70 bg-emerald/[0.08]" : "border-line bg-white/[0.015]",
                  score === null && "opacity-45",
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">{MODEL_TIERS[tier].label}</span>
                    <p className="truncate font-heading text-[15px] font-semibold text-paper">{MODEL_TIERS[tier].model}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs text-muted">
                      {score === null ? "not considered" : <>score <span className="text-paper">{score}</span></>}
                    </span>
                    <AnimatePresence>
                      {sel && (
                        <motion.span
                          initial={{ opacity: 0, scale: 0.8 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.8 }}
                          className="inline-flex items-center gap-1 rounded-sm bg-emerald/30 px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-sage-light"
                        >
                          {id === "fixed" && <Lock className="size-3" />}
                          {id === "fixed" ? "pinned" : "selected"}
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </div>
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-3">
                  {METRICS.map((m) => {
                    const weighted =
                      (id === "cheapest" && m.key === "cost") ||
                      (id === "quality_first" && m.key === "quality") ||
                      id === "balanced";
                    return (
                      <div key={m.key}>
                        <dt className={cn("font-mono text-[9.5px] uppercase tracking-[0.1em]", weighted ? "text-paper/80" : "text-muted/70")}>
                          {m.label}
                        </dt>
                        <dd className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/[0.06]">
                          <motion.div
                            className={cn("h-full rounded-full", sel ? "bg-sage" : "bg-forest")}
                            initial={false}
                            animate={{ width: `${profile[m.key]}%`, opacity: weighted || id === "fixed" ? 1 : 0.35 }}
                            transition={{ type: "spring", stiffness: 120, damping: 22 }}
                          />
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </motion.li>
            );
          })}
        </ul>

        <AnimatePresence mode="wait">
          <motion.div
            key={id}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className="mt-5 grid grid-cols-1 gap-4 rounded-md border border-line bg-black/50 p-4 sm:grid-cols-[1fr_auto]"
          >
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">Decision rationale</p>
              <p className="mt-1.5 text-sm leading-relaxed text-paper/90">{strategy.rationale}</p>
              <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">Trade-off</p>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{strategy.tradeoff}</p>
            </div>
            <div className="border-t border-line pt-3 sm:min-w-40 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">Selected tier</p>
              <p className="mt-1.5 font-heading text-lg font-bold capitalize text-sage-light">{winner}</p>
              <p className="font-mono text-[11px] text-muted">{MODEL_TIERS[winner].modelId}</p>
            </div>
          </motion.div>
        </AnimatePresence>
        <p className="mt-3 text-xs text-muted/80">
          Scores and model profiles here are illustrative and exist to explain each strategy. Real
          decisions use your configured models, prices and live latency statistics.
        </p>
      </div>
    </Panel>
  );
}
