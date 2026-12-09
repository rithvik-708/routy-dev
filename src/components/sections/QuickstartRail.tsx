"use client";

import { motion } from "motion/react";
import { useActiveSection } from "@/hooks/useActiveSection";
import { cn } from "@/lib/utils";

export function QuickstartRail({ steps }: { steps: { id: string; title: string }[] }) {
  const ids = steps.map((s) => s.id);
  const active = useActiveSection(ids) ?? ids[0];
  const activeIdx = ids.indexOf(active);

  return (
    <nav aria-label="Quickstart steps" className="hidden lg:block">
      <ol className="relative space-y-1">
        <div aria-hidden className="absolute bottom-4 left-[15px] top-4 w-px bg-line" />
        <motion.div
          aria-hidden
          className="absolute left-[15px] top-4 w-px origin-top bg-sage"
          initial={false}
          animate={{ height: `calc(${(activeIdx / Math.max(1, ids.length - 1)) * 100}% - ${(activeIdx / Math.max(1, ids.length - 1)) * 32}px)` }}
          transition={{ type: "spring", stiffness: 160, damping: 26 }}
        />
        {steps.map((s, i) => {
          const state = i < activeIdx ? "done" : i === activeIdx ? "active" : "todo";
          return (
            <li key={s.id}>
              <a
                href={`#${s.id}`}
                aria-current={state === "active" ? "step" : undefined}
                className="group relative flex items-center gap-4 rounded-md py-2 pr-2"
              >
                <span
                  className={cn(
                    "relative z-10 grid size-8 place-items-center rounded-full border bg-black font-mono text-xs transition-colors duration-300",
                    state === "active" && "border-sage text-sage-light shadow-[0_0_14px_rgba(139,187,145,0.5)]",
                    state === "done" && "border-emerald/70 bg-emerald/20 text-sage",
                    state === "todo" && "border-line-strong text-muted group-hover:text-paper",
                  )}
                >
                  {i + 1}
                </span>
                <span className={cn("text-sm transition-colors", state === "active" ? "font-medium text-paper" : "text-muted group-hover:text-paper")}>
                  {s.title}
                </span>
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
