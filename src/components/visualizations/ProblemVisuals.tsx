"use client";

import { AlertTriangle, Anchor } from "lucide-react";
import { motion, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** Card 1: a single hard-coded model always loses on at least one axis. */
const ONE_MODEL = [
  { name: "Small model", values: { Quality: 42, Cost: 92, Speed: 90 } },
  { name: "Large model", values: { Quality: 91, Cost: 24, Speed: 34 } },
] as const;

export function TradeoffBars() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: "-15% 0px" });
  const reduce = useReducedMotion();
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!inView || reduce) return;
    const t = setInterval(() => setI((v) => (v + 1) % ONE_MODEL.length), 2800);
    return () => clearInterval(t);
  }, [inView, reduce]);
  const m = ONE_MODEL[i];

  return (
    <div ref={ref} className="rounded-md border border-line bg-black/40 p-4">
      <div className="mb-3 flex items-center justify-between font-mono text-[10.5px] uppercase tracking-[0.14em]">
        <span className="text-muted">model:</span>
        <div className="flex gap-1" role="radiogroup" aria-label="Hard-coded model">
          {ONE_MODEL.map((o, k) => (
            <button
              key={o.name}
              type="button"
              role="radio"
              aria-checked={k === i}
              onClick={() => setI(k)}
              className={cn(
                "rounded-sm px-2 py-1 transition-colors",
                k === i ? "bg-white/[0.07] text-paper" : "text-muted hover:text-paper",
              )}
            >
              {o.name.split(" ")[0]}
            </button>
          ))}
        </div>
      </div>
      <dl className="space-y-2.5">
        {(Object.keys(m.values) as (keyof typeof m.values)[]).map((k) => {
          const v = m.values[k];
          const weak = v < 50;
          return (
            <div key={k} className="grid grid-cols-[64px_1fr_32px] items-center gap-3">
              <dt className="font-mono text-[11px] text-muted">{k}</dt>
              <dd className="h-1.5 overflow-hidden rounded-full bg-white/[0.05]">
                <motion.div
                  className={cn("h-full rounded-full", weak ? "bg-danger/70" : "bg-sage/70")}
                  initial={{ width: 0 }}
                  animate={{ width: inView ? `${v}%` : 0 }}
                  transition={{ type: "spring", stiffness: 90, damping: 20 }}
                />
              </dd>
              <span className={cn("text-right font-mono text-[11px]", weak ? "text-danger" : "text-paper/80")}>{v}</span>
            </div>
          );
        })}
      </dl>
      <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.14em] text-muted/70">Illustrative profile</p>
    </div>
  );
}

const STEPS = ["Explore", "Edit", "Test", "Fix"];

export function SessionSteps({ variant }: { variant: "naive" | "routy" }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: "-15% 0px" });
  const models = variant === "naive" ? ["A", "C", "B", "A"] : ["A", "A", "A", "A"];

  return (
    <div ref={ref} className="rounded-md border border-line bg-black/40 p-4">
      <ol className="grid grid-cols-4 gap-1.5" aria-label={`${variant === "naive" ? "Per-request routing" : "Routy"} model per step`}>
        {STEPS.map((step, k) => {
          const switched = variant === "naive" && k > 0 && models[k] !== models[k - 1];
          return (
            <motion.li
              key={step}
              initial={{ opacity: 0, y: 8 }}
              animate={inView ? { opacity: 1, y: 0 } : {}}
              transition={{ delay: 0.15 + k * 0.18, type: "spring", stiffness: 160, damping: 20 }}
              className="relative flex flex-col items-center gap-2"
            >
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted">{step}</span>
              <span
                className={cn(
                  "grid h-9 w-full place-items-center rounded-sm border font-mono text-xs",
                  variant === "routy"
                    ? "border-emerald/60 bg-emerald/15 text-sage-light"
                    : switched
                      ? "border-danger/50 bg-danger/10 text-danger"
                      : "border-line-strong bg-white/[0.03] text-paper/80",
                )}
              >
                {models[k]}
              </span>
              <span className="flex h-4 items-center" aria-hidden={!switched}>
                {switched && (
                  <span className="flex items-center gap-1 font-mono text-[9px] uppercase text-danger">
                    <AlertTriangle className="size-3" />
                    <span className="sr-only">model switched</span>switch
                  </span>
                )}
                {variant === "routy" && k === 0 && (
                  <span className="flex items-center gap-1 font-mono text-[9px] uppercase text-sage">
                    <Anchor className="size-3" /> anchor
                  </span>
                )}
              </span>
            </motion.li>
          );
        })}
      </ol>
      <div className="mt-2 font-mono text-[10.5px] text-muted">
        {variant === "naive" ? (
          <span>
            <span className="text-danger">3 switches</span> in 4 turns · context continuity lost
          </span>
        ) : (
          <span>
            <span className="text-sage">0 unplanned switches</span> · switches only with a recorded reason
          </span>
        )}
      </div>
    </div>
  );
}
