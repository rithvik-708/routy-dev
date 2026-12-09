"use client";

import { AnimatePresence, motion, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Panel, PanelHeader } from "@/components/ui/Section";
import { MODEL_TIERS, TIER_ORDER } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { Tier, TierStatus } from "@/types";

interface Scenario {
  requestId: string;
  session: string;
  turn: number;
  task: string;
  ctx: string;
  tools: number;
  selected: Tier;
  status: Record<Tier, TierStatus>;
  note: Partial<Record<Tier, string>>;
  action: "anchor" | "retain";
  reason: string;
}

/** Simulated decisions: illustrative only, not connected to a live gateway. */
const SCENARIOS: Scenario[] = [
  {
    requestId: "req_8f2a", session: "session_8f2a", turn: 1, task: "code_edit", ctx: "18.4k", tools: 4,
    selected: "medium", status: { small: "filtered", medium: "selected", large: "standby" },
    note: { small: "ctx limit", large: "cost" }, action: "anchor", reason: "balanced_score",
  },
  {
    requestId: "req_8f2b", session: "session_8f2a", turn: 2, task: "code_edit", ctx: "21.0k", tools: 4,
    selected: "medium", status: { small: "filtered", medium: "selected", large: "standby" },
    note: { small: "ctx limit", large: "affinity" }, action: "retain", reason: "session_affinity",
  },
  {
    requestId: "req_91c0", session: "session_91c0", turn: 1, task: "summarize", ctx: "2.1k", tools: 0,
    selected: "small", status: { small: "selected", medium: "standby", large: "standby" },
    note: { medium: "cost", large: "cost" }, action: "anchor", reason: "balanced_score",
  },
  {
    requestId: "req_a71d", session: "session_a71d", turn: 1, task: "architecture", ctx: "96.2k", tools: 6,
    selected: "large", status: { small: "filtered", medium: "filtered", large: "selected" },
    note: { small: "ctx limit", medium: "ctx limit" }, action: "anchor", reason: "capability_required",
  },
  {
    requestId: "req_8f2c", session: "session_8f2a", turn: 3, task: "debug", ctx: "26.7k", tools: 4,
    selected: "medium", status: { small: "filtered", medium: "selected", large: "standby" },
    note: { small: "ctx limit", large: "affinity" }, action: "retain", reason: "session_affinity",
  },
];

const CYCLE_MS = 4200;
const TIER_X: Record<Tier, number> = { small: 70, medium: 200, large: 330 };
const ENGINE_BOTTOM = 214;
const TIER_TOP = 292;

const pathTo = (tier: Tier) => {
  const x = TIER_X[tier];
  if (x === 200) return `M200 ${ENGINE_BOTTOM} V${TIER_TOP}`;
  return `M200 ${ENGINE_BOTTOM} C200 ${ENGINE_BOTTOM + 44}, ${x} ${TIER_TOP - 44}, ${x} ${TIER_TOP}`;
};

const STATUS_STYLE: Record<TierStatus, { stroke: string; fill: string; text: string; label: string }> = {
  selected: { stroke: "#29835E", fill: "rgba(41,131,94,0.14)", text: "#8BBB91", label: "SELECTED" },
  standby: { stroke: "rgba(139,187,145,0.22)", fill: "rgba(9,35,40,0.55)", text: "#84938D", label: "STANDBY" },
  filtered: { stroke: "rgba(217,130,111,0.28)", fill: "rgba(9,35,40,0.3)", text: "#b07a6c", label: "FILTERED" },
};

const STEPS = ["Evaluate", "Rank", "Route"] as const;

function Particle({ path, delay, dur, r = 2.6, color = "#C8DFC7" }: { path: string; delay: number; dur: number; r?: number; color?: string }) {
  return (
    <circle r={r} fill={color} opacity={0}>
      <animateMotion dur={`${dur}s`} begin={`${delay}s`} repeatCount="indefinite" path={path} keyPoints="0;1" keyTimes="0;1" calcMode="linear" />
      <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.1;0.85;1" dur={`${dur}s`} begin={`${delay}s`} repeatCount="indefinite" />
    </circle>
  );
}

export function RoutingGraph() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: "-10% 0px" });
  const reduce = useReducedMotion();
  const [cycle, setCycle] = useState(0);
  const s = SCENARIOS[cycle % SCENARIOS.length];

  useEffect(() => {
    if (!inView) return;
    const t = setInterval(() => setCycle((c) => c + 1), reduce ? CYCLE_MS * 1.6 : CYCLE_MS);
    return () => clearInterval(t);
  }, [inView, reduce]);

  // Last three decisions for the trace log (deterministic, no wall-clock time).
  const trace = [0, 1, 2]
    .map((k) => cycle - k)
    .filter((c) => c >= 0)
    .map((c) => ({ c, sc: SCENARIOS[c % SCENARIOS.length] }));

  const animate = !reduce;

  return (
    <div ref={ref} className="relative">
      {/* Ambient glow behind the panel */}
      <div aria-hidden className="pointer-events-none absolute -inset-10 -z-10 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(41,131,94,0.22),transparent_65%)] blur-2xl" />

      <Panel className="overflow-hidden">
        <PanelHeader
          title="routy · routing trace"
          right={
            <span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
              <span className="relative flex size-1.5">
                <span className="absolute inset-0 animate-ping rounded-full bg-sage/70" />
                <span className="relative size-1.5 rounded-full bg-sage" />
              </span>
              Simulated
            </span>
          }
        />

        <div className="relative">
          <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden mask-radial">
            <div className="absolute -inset-y-8 inset-x-0 bg-grid opacity-70 animate-grid-drift" />
          </div>

          <svg
            viewBox="0 0 400 400"
            className="relative block h-auto w-full"
            role="img"
            aria-label={`Routing diagram. A request with model auto enters the Routy engine, which evaluates, ranks and routes it. Current decision: ${MODEL_TIERS[s.selected].label} selected (${MODEL_TIERS[s.selected].model}), session action ${s.action}.`}
          >
            <defs>
              <linearGradient id="rg-line" gradientUnits="userSpaceOnUse" x1="0" y1="74" x2="0" y2="130">
                <stop offset="0" stopColor="#8BBB91" stopOpacity="0.7" />
                <stop offset="1" stopColor="#29835E" stopOpacity="0.9" />
              </linearGradient>
              <filter id="rg-glow" filterUnits="userSpaceOnUse" x="0" y="0" width="400" height="400">
                <feGaussianBlur stdDeviation="4" result="b" />
                <feMerge>
                  <feMergeNode in="b" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Request → engine */}
            <path d="M200 74 V130" stroke="url(#rg-line)" strokeWidth="1.5" fill="none" />
            {animate && (
              <>
                <Particle path="M200 74 V130" delay={0} dur={1.4} />
                <Particle path="M200 74 V130" delay={0.7} dur={1.4} />
              </>
            )}

            {/* Engine → tiers */}
            {TIER_ORDER.map((tier) => {
              const st = s.status[tier];
              const isSel = st === "selected";
              return (
                <g key={tier}>
                  <path d={pathTo(tier)} fill="none" stroke="rgba(139,187,145,0.14)" strokeWidth="1.25" strokeDasharray="3 4" />
                  <motion.path
                    d={pathTo(tier)}
                    fill="none"
                    stroke={isSel ? "#29835E" : st === "filtered" ? "rgba(217,130,111,0.45)" : "rgba(139,187,145,0.28)"}
                    strokeWidth={isSel ? 2 : 1.25}
                    initial={false}
                    animate={{ pathLength: isSel ? 1 : st === "filtered" ? 0.42 : 0.75, opacity: isSel ? 1 : 0.8 }}
                    transition={{ type: "spring", stiffness: 70, damping: 18 }}
                    filter={isSel ? "url(#rg-glow)" : undefined}
                  />
                </g>
              );
            })}
            {animate && (
              <g key={`p-${s.selected}`}>
                <Particle path={pathTo(s.selected)} delay={0.2} dur={1.6} color="#8BBB91" r={3} />
                <Particle path={pathTo(s.selected)} delay={1} dur={1.6} color="#8BBB91" r={3} />
              </g>
            )}

            {/* Request node */}
            <g>
              <rect x="105" y="14" width="190" height="60" rx="6" fill="#050c0c" stroke="rgba(139,187,145,0.28)" />
              <text x="200" y="36" textAnchor="middle" className="fill-muted font-mono" fontSize="9.5" letterSpacing="1.6">
                INCOMING REQUEST
              </text>
              <text x="200" y="58" textAnchor="middle" className="fill-paper font-mono" fontSize="13.5">
                <tspan className="fill-[#9fd3c7]">model</tspan>
                <tspan className="fill-muted">: </tspan>
                <tspan className="fill-sage-light">&quot;auto&quot;</tspan>
              </text>
            </g>

            {/* Engine node */}
            <g>
              <motion.rect
                x="70" y="130" width="260" height="84" rx="8"
                fill="none" stroke="#8BBB91" strokeWidth="1"
                animate={animate ? { opacity: [0.15, 0.5, 0.15] } : { opacity: 0.3 }}
                transition={{ duration: 2.6, repeat: Infinity, ease: "easeInOut" }}
                filter="url(#rg-glow)"
              />
              <rect x="70" y="130" width="260" height="84" rx="8" fill="#071313" stroke="rgba(139,187,145,0.4)" />
              <text x="88" y="153" className="fill-paper font-mono" fontSize="10.5" fontWeight="500" letterSpacing="1.8">
                ROUTY ENGINE
              </text>
              <text x="312" y="153" textAnchor="end" className="fill-muted font-mono" fontSize="9" letterSpacing="1">
                {s.requestId}
              </text>
              {STEPS.map((step, i) => (
                <g key={step} transform={`translate(${88 + i * 80} 166)`}>
                  <motion.rect
                    width="68" height="30" rx="4"
                    animate={{
                      fill: ["rgba(9,35,40,0.6)", "rgba(41,131,94,0.32)", "rgba(9,35,40,0.6)"],
                      stroke: ["rgba(139,187,145,0.18)", "rgba(139,187,145,0.7)", "rgba(139,187,145,0.18)"],
                    }}
                    transition={{ duration: 0.9, delay: animate ? 0.15 + i * 0.35 : 0, times: [0, 0.4, 1] }}
                    key={`${cycle}-${step}`}
                  />
                  <text x="34" y="19.5" textAnchor="middle" className="fill-sage-light font-mono" fontSize="10.5">
                    {step}
                  </text>
                  {i < 2 && (
                    <text x="74" y="19.5" textAnchor="middle" className="fill-muted font-mono" fontSize="10">
                      →
                    </text>
                  )}
                </g>
              ))}
            </g>

            {/* Tier nodes */}
            {TIER_ORDER.map((tier) => {
              const st = s.status[tier];
              const style = STATUS_STYLE[st];
              const x = TIER_X[tier] - 58;
              const isSel = st === "selected";
              return (
                <g key={tier} transform={`translate(${x} ${TIER_TOP})`}>
                  <motion.rect
                    width="116" height="96" rx="7"
                    initial={false}
                    animate={{ stroke: style.stroke, fill: style.fill }}
                    transition={{ duration: 0.5 }}
                    strokeWidth={isSel ? 1.6 : 1}
                    filter={isSel ? "url(#rg-glow)" : undefined}
                  />
                  <text x="12" y="22" className="fill-muted font-mono" fontSize="9.5" letterSpacing="1.5">
                    {tier.toUpperCase()}
                  </text>
                  <motion.circle
                    cx="102" cy="19" r="3.2"
                    initial={false}
                    animate={{ fill: isSel ? "#8BBB91" : st === "filtered" ? "#b07a6c" : "#3b5550" }}
                  />
                  {isSel && animate && (
                    <circle cx="102" cy="19" r="3.2" fill="none" stroke="#8BBB91">
                      <animate attributeName="r" values="3.2;9" dur="1.6s" repeatCount="indefinite" />
                      <animate attributeName="opacity" values="0.8;0" dur="1.6s" repeatCount="indefinite" />
                    </circle>
                  )}
                  <text x="12" y="44" className="fill-paper" fontSize="11.5" fontWeight="600" style={{ fontFamily: "var(--font-manrope)" }}>
                    {MODEL_TIERS[tier].model.split(" ").slice(0, 2).join(" ")}
                  </text>
                  <text x="12" y="59" className="fill-muted" fontSize="10.5" style={{ fontFamily: "var(--font-dm-sans)" }}>
                    {MODEL_TIERS[tier].model.split(" ").slice(2).join(" ") || " "}
                  </text>
                  <g transform="translate(12 70)">
                    <motion.rect
                      height="17" rx="3"
                      initial={false}
                      animate={{ width: isSel ? 66 : st === "filtered" ? 62 : 58, fill: isSel ? "rgba(41,131,94,0.35)" : "rgba(255,255,255,0.03)" }}
                    />
                    <text x="6" y="12" fill={style.text} className="font-mono" fontSize="9" letterSpacing="1.2">
                      {style.label}
                    </text>
                  </g>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Trace log */}
        <div className="border-t border-line px-4 py-3 font-mono text-[11px] leading-6 sm:text-xs">
          <ul aria-live="polite" aria-label="Recent routing decisions (simulated)">
            <AnimatePresence initial={false}>
              {trace.map(({ c, sc }, i) => (
                <motion.li
                  key={c}
                  layout
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: i === 0 ? 1 : 0.45 - i * 0.1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ type: "spring", stiffness: 260, damping: 30 }}
                  className="flex gap-2 overflow-hidden whitespace-nowrap"
                >
                  <span className="text-emerald">›</span>
                  <span className="text-muted">{sc.requestId}</span>
                  <span className="hidden text-muted/70 sm:inline">t{String(sc.turn).padStart(2, "0")}</span>
                  <span className="text-paper/80">{sc.task}</span>
                  <span className="hidden text-muted sm:inline">ctx={sc.ctx}</span>
                  <span className="text-muted">→</span>
                  <span className="text-sage">{sc.selected}</span>
                  <span className="truncate text-muted">({sc.reason})</span>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </div>

        {/* Status bar */}
        <div className="grid grid-cols-2 border-t border-line font-mono text-[10px] uppercase tracking-[0.12em] sm:grid-cols-3 sm:text-[10.5px]">
          <div className="border-r border-line px-4 py-2.5">
            <span className="block text-muted">Session affinity</span>
            <span className="text-sage-light">Adaptive</span>
          </div>
          <div className="px-4 py-2.5 sm:border-r sm:border-line">
            <span className="block text-muted">Routing decision</span>
            <span className="text-sage-light">Balanced</span>
          </div>
          <div className="col-span-2 flex items-center justify-between border-t border-line px-4 py-2.5 sm:col-span-1 sm:block sm:border-t-0">
            <span className="block text-muted">{s.session}</span>
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={`${cycle}-${s.action}`}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                className={cn(s.action === "retain" ? "text-sage" : "text-paper")}
              >
                action: {s.action}
              </motion.span>
            </AnimatePresence>
          </div>
        </div>
      </Panel>
    </div>
  );
}
