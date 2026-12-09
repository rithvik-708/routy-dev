"use client";

import { animate, motion, useInView, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { useEffect, useRef } from "react";
import { BENCHMARK_ATTEMPTS, BENCHMARK_RESULTS } from "@/lib/benchmark-data";
import { cn } from "@/lib/utils";
import type { BenchmarkRow } from "@/types";

const GROUP_STYLE: Record<BenchmarkRow["group"], { bar: string; label: string; legend: string }> = {
  auto: { bar: "bg-gradient-to-r from-emerald to-sage shadow-[0_0_24px_-4px_rgba(139,187,145,0.7)]", label: "text-sage-light", legend: "Auto routing" },
  fixed: { bar: "bg-[#2b3a37]", label: "text-paper/80", legend: "Fixed model" },
  session: { bar: "bg-forest", label: "text-paper/80", legend: "Session routing" },
};

const GRID = [0, 25, 50, 75, 100];

export function BenchmarkChart() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: "-15% 0px" });

  return (
    <div ref={ref}>
      <ul className="mb-6 flex flex-wrap gap-x-5 gap-y-2" aria-label="Legend">
        {(Object.keys(GROUP_STYLE) as BenchmarkRow["group"][]).map((g) => (
          <li key={g} className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.12em] text-muted">
            <span aria-hidden className={cn("h-2 w-4 rounded-sm", GROUP_STYLE[g].bar)} />
            {GROUP_STYLE[g].legend}
          </li>
        ))}
      </ul>

      {/* Visual chart (hidden from AT; data table below is the accessible version) */}
      <div aria-hidden className="relative">
        <div className="pointer-events-none absolute bottom-8 left-0 right-0 top-0 sm:left-[220px] sm:right-[92px]">
          {GRID.map((g) => (
            <div key={g} className="absolute inset-y-0 w-px bg-line" style={{ left: `${g}%` }}>
              <span className="absolute -bottom-6 -translate-x-1/2 font-mono text-[10px] text-muted/70">{g}%</span>
            </div>
          ))}
        </div>
        <ul className="relative space-y-4 sm:space-y-3">
          {BENCHMARK_RESULTS.map((row, i) => {
            const s = GROUP_STYLE[row.group];
            const highlight = row.group === "auto";
            return (
              <li key={row.strategy} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 sm:grid-cols-[208px_1fr_80px] sm:gap-x-3">
                <span className={cn("truncate text-sm sm:text-right", highlight ? "font-semibold text-paper" : "text-muted")}>
                  {row.strategy}
                </span>
                <span className={cn("text-right font-mono text-sm tabular-nums sm:order-last", s.label)}>
                  {row.passRate.toFixed(1)}%
                  <span className="ml-1.5 text-[10px] text-muted">
                    {row.passed}/{BENCHMARK_ATTEMPTS}
                  </span>
                </span>
                <div className={cn("col-span-2 h-7 rounded-sm bg-white/[0.025] sm:col-span-1", highlight && "ring-1 ring-sage/30")}>
                  <motion.div
                    className={cn("h-full rounded-sm", s.bar)}
                    initial={{ width: 0 }}
                    animate={{ width: inView ? `${row.passRate}%` : 0 }}
                    transition={{ type: "spring", stiffness: 60, damping: 18, delay: 0.1 + i * 0.08 }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
        <div className="h-8" />
      </div>

      <div className="sr-only">
      <table>
        <caption>Pass rate by strategy, v2 holdout benchmark, 24 attempts per strategy</caption>
        <thead>
          <tr>
            <th scope="col">Strategy</th>
            <th scope="col">Pass rate</th>
            <th scope="col">Passed attempts</th>
          </tr>
        </thead>
        <tbody>
          {BENCHMARK_RESULTS.map((r) => (
            <tr key={r.strategy}>
              <th scope="row">{r.strategy}</th>
              <td>{r.passRate.toFixed(1)}%</td>
              <td>
                {r.passed} of {BENCHMARK_ATTEMPTS}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  );
}

/** Count-up for the headline figure. Final value renders on the server for no-JS/SEO. */
export function CountUp({ value, decimals = 1, suffix = "%" }: { value: number; decimals?: number; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();
  const mv = useMotionValue(value);
  const text = useTransform(mv, (v) => `${v.toFixed(decimals)}${suffix}`);

  useEffect(() => {
    if (!inView || reduce) return;
    mv.set(0);
    const controls = animate(mv, value, { duration: 1.4, ease: [0.16, 1, 0.3, 1] });
    return () => controls.stop();
  }, [inView, reduce, mv, value]);

  return <motion.span ref={ref}>{text}</motion.span>;
}
