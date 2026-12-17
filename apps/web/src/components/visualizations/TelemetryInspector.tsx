"use client";

import { motion, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { IllustrativeTag } from "@/components/ui/MonoLabel";
import { Panel, PanelHeader } from "@/components/ui/Section";
import { highlight, TOKEN_CLASS } from "@/lib/highlight";
import { cn } from "@/lib/utils";

interface SampleRecord {
  request_id: string;
  selected_model: string;
  strategy: string;
  latency_ms: number;
  ttft_ms: number;
  generation_ms: number;
  prompt_tokens: number;
  completion_tokens: number;
  est_cost_usd: number;
  session_action: string;
  decision_reason: string;
}

/** Sample records that illustrate the schema. Not real telemetry. */
const RECORDS: SampleRecord[] = [
  {
    request_id: "req_8f2a", selected_model: "nim-minimax-m3.1-flash", strategy: "balanced",
    latency_ms: 842, ttft_ms: 212, generation_ms: 630, prompt_tokens: 18412, completion_tokens: 611,
    est_cost_usd: 0.0041, session_action: "retain", decision_reason: "session_affinity",
  },
  {
    request_id: "req_91c0", selected_model: "nim-nemotron-lightning", strategy: "balanced",
    latency_ms: 391, ttft_ms: 98, generation_ms: 293, prompt_tokens: 2104, completion_tokens: 188,
    est_cost_usd: 0.0003, session_action: "anchor", decision_reason: "balanced_score",
  },
  {
    request_id: "req_a71d", selected_model: "nim-nemotron-ultra", strategy: "balanced",
    latency_ms: 2730, ttft_ms: 640, generation_ms: 2090, prompt_tokens: 96230, completion_tokens: 1420,
    est_cost_usd: 0.0512, session_action: "anchor", decision_reason: "capability_required",
  },
];

const JSON_KEYS: (keyof SampleRecord)[] = ["request_id", "selected_model", "strategy", "latency_ms", "session_action", "decision_reason"];

function toJson(r: SampleRecord) {
  const obj: Record<string, unknown> = {};
  for (const k of JSON_KEYS) obj[k] = r[k];
  return JSON.stringify(obj, null, 2);
}

export function TelemetryInspector() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: "-10% 0px" });
  const reduce = useReducedMotion();
  const [idx, setIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const r = RECORDS[idx];

  useEffect(() => {
    if (!inView || paused || reduce) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % RECORDS.length), 4200);
    return () => clearInterval(t);
  }, [inView, paused, reduce]);

  const lines = highlight(toJson(r), "json");
  const latencyMax = 3000;
  const metrics = [
    { label: "Latency", value: `${r.latency_ms} ms` },
    { label: "Time to first token", value: `${r.ttft_ms} ms` },
    { label: "Generation time", value: `${r.generation_ms} ms` },
    { label: "Tokens (provider)", value: `${r.prompt_tokens.toLocaleString("en-US")} / ${r.completion_tokens.toLocaleString("en-US")}` },
    { label: "Cost estimate", value: `$${r.est_cost_usd.toFixed(4)}` },
    { label: "Routing decision", value: r.decision_reason },
  ];

  return (
    <div ref={ref} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      <Panel className="overflow-hidden">
        <PanelHeader title="telemetry inspector" right={<IllustrativeTag>Sample data</IllustrativeTag>} />

        <div className="flex gap-1 border-b border-line px-3 py-2" role="tablist" aria-label="Sample records">
          {RECORDS.map((rec, i) => (
            <button
              key={rec.request_id}
              type="button"
              role="tab"
              aria-selected={i === idx}
              onClick={() => setIdx(i)}
              className={cn(
                "relative rounded-sm px-2.5 py-1 font-mono text-[11px] transition-colors",
                i === idx ? "text-paper" : "text-muted hover:text-paper",
              )}
            >
              {i === idx && (
                <motion.span layoutId="telemetry-tab" className="absolute inset-0 rounded-sm bg-white/[0.06]" transition={{ type: "spring", stiffness: 420, damping: 34 }} />
              )}
              <span className="relative">{rec.request_id}</span>
            </button>
          ))}
        </div>

        <div className="grid sm:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <pre className="overflow-x-auto border-line p-4 font-mono text-[12px] leading-[1.75] sm:border-r" aria-live="polite">
            <code>
              {lines.map((line, i) => (
                <motion.span
                  key={`${idx}-${i}`}
                  className="block min-w-max"
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.05, duration: 0.25 }}
                >
                  {line.map((t, j) => (
                    <span key={j} className={TOKEN_CLASS[t.type]}>
                      {t.value}
                    </span>
                  ))}
                </motion.span>
              ))}
            </code>
          </pre>
          <dl className="grid grid-cols-2 gap-px border-t border-line bg-line sm:grid-cols-1 sm:border-t-0">
            {metrics.map((m, i) => (
              <div key={m.label} className="bg-panel px-4 py-2.5">
                <dt className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-muted">{m.label}</dt>
                <motion.dd
                  key={`${idx}-${m.label}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.1 + i * 0.05 }}
                  className="mt-0.5 truncate font-mono text-[12.5px] text-paper"
                >
                  {m.value}
                </motion.dd>
                {m.label === "Latency" && (
                  <div className="mt-1.5 flex h-1 overflow-hidden rounded-full bg-white/[0.06]" aria-hidden>
                    <motion.span className="h-full bg-sage" initial={false} animate={{ width: `${(r.ttft_ms / latencyMax) * 100}%` }} />
                    <motion.span className="h-full bg-forest" initial={false} animate={{ width: `${(r.generation_ms / latencyMax) * 100}%` }} />
                  </div>
                )}
              </div>
            ))}
          </dl>
        </div>
      </Panel>
    </div>
  );
}

/** Small data-flow diagram: metadata flows to telemetry, content never does. */
export function DataFlow() {
  const reduce = useReducedMotion();
  return (
    <svg viewBox="0 0 360 150" className="h-auto w-full" role="img" aria-label="Data flow: request content passes through Routy to the provider and back without being stored. Only metadata such as latency, tokens, cost and routing decisions is written to telemetry.">
      <defs>
        <marker id="df-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M0 0 8 4 0 8z" fill="#84938D" />
        </marker>
      </defs>
      {/* nodes */}
      {[
        { x: 8, label: "APP / AGENT" },
        { x: 136, label: "ROUTY" },
        { x: 264, label: "PROVIDER" },
      ].map((n) => (
        <g key={n.label}>
          <rect x={n.x} y="20" width="88" height="36" rx="5" fill="#050c0c" stroke={n.label === "ROUTY" ? "#29835E" : "rgba(139,187,145,0.25)"} />
          <text x={n.x + 44} y="42" textAnchor="middle" className="fill-paper font-mono" fontSize="9.5" letterSpacing="1.2">
            {n.label}
          </text>
        </g>
      ))}
      <path id="df-a" d="M96 38 H136" stroke="rgba(139,187,145,0.35)" markerEnd="url(#df-arrow)" />
      <path id="df-b" d="M224 38 H264" stroke="rgba(139,187,145,0.35)" markerEnd="url(#df-arrow)" />
      {/* metadata to store */}
      <path d="M160 56 V100 H96" fill="none" stroke="#29835E" strokeDasharray="3 3" markerEnd="url(#df-arrow)" />
      <rect x="8" y="88" width="88" height="26" rx="4" fill="rgba(41,131,94,0.12)" stroke="rgba(41,131,94,0.6)" />
      <text x="52" y="105" textAnchor="middle" className="fill-sage-light font-mono" fontSize="9">TELEMETRY</text>
      <text x="128" y="94" textAnchor="middle" className="fill-sage font-mono" fontSize="8">metadata</text>
      {/* content never stored */}
      <path d="M200 56 V100 H252" fill="none" stroke="rgba(217,130,111,0.5)" strokeDasharray="3 3" />
      <g transform="translate(262 100)">
        <circle r="9" fill="rgba(217,130,111,0.1)" stroke="rgba(217,130,111,0.6)" />
        <path d="M-3.5 -3.5 3.5 3.5M3.5 -3.5 -3.5 3.5" stroke="#d9826f" strokeWidth="1.4" strokeLinecap="round" />
      </g>
      <text x="300" y="98" className="fill-danger font-mono" fontSize="8">prompts</text>
      <text x="300" y="108" className="fill-danger font-mono" fontSize="8">completions</text>
      <text x="230" y="132" textAnchor="middle" className="fill-muted font-mono" fontSize="8">never stored</text>
      {!reduce && (
        <>
          {[0, 0.6].map((d) => (
            <circle key={`a${d}`} r="2.4" fill="#C8DFC7">
              <animateMotion dur="1.2s" begin={`${d}s`} repeatCount="indefinite" path="M96 38 H136" />
            </circle>
          ))}
          {[0.3, 0.9].map((d) => (
            <circle key={`b${d}`} r="2.4" fill="#C8DFC7">
              <animateMotion dur="1.2s" begin={`${d}s`} repeatCount="indefinite" path="M224 38 H264" />
            </circle>
          ))}
          <circle r="2.4" fill="#29835E">
            <animateMotion dur="1.8s" repeatCount="indefinite" path="M160 56 V100 H96" />
          </circle>
        </>
      )}
    </svg>
  );
}
