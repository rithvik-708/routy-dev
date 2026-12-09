"use client";

import { motion, useScroll, useSpring } from "motion/react";
import { useRef } from "react";

export interface Stage {
  n: string;
  title: string;
  body: string;
  items: string[];
}

export function Pipeline({ stages, footer }: { stages: Stage[]; footer?: React.ReactNode }) {
  const ref = useRef<HTMLOListElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 75%", "end 55%"] });
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 30 });

  return (
    <div>
      <ol ref={ref} className="relative space-y-4">
        {/* Rail */}
        <div aria-hidden className="absolute bottom-6 left-[19px] top-6 w-px bg-line" />
        <motion.div
          aria-hidden
          className="absolute bottom-6 left-[19px] top-6 w-px origin-top bg-gradient-to-b from-sage via-emerald to-emerald shadow-[0_0_8px_rgba(139,187,145,0.8)]"
          style={{ scaleY: progress }}
        />
        {stages.map((s, i) => (
          <motion.li
            key={s.n}
            initial={{ opacity: 0, x: -12 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, margin: "0px 0px -20% 0px" }}
            transition={{ type: "spring", stiffness: 120, damping: 22, delay: i * 0.05 }}
            className="relative grid grid-cols-[40px_1fr] gap-4"
          >
            <motion.span
              className="relative z-10 grid size-10 place-items-center rounded-md border bg-black font-mono text-xs"
              initial={{ borderColor: "rgba(139,187,145,0.2)", color: "#84938D" }}
              whileInView={{ borderColor: "rgba(139,187,145,0.8)", color: "#C8DFC7" }}
              viewport={{ once: true, margin: "0px 0px -35% 0px" }}
              transition={{ duration: 0.4 }}
            >
              {s.n}
            </motion.span>
            <div className="rounded-lg border border-line bg-panel p-5 transition-colors hover:border-line-strong">
              <h3 className="text-lg font-bold tracking-[-0.02em] text-paper">{s.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{s.body}</p>
              <ul className="mt-4 flex flex-wrap gap-1.5">
                {s.items.map((it) => (
                  <li key={it} className="rounded-sm border border-line bg-white/[0.02] px-2 py-1 font-mono text-[11px] text-paper/75">
                    {it}
                  </li>
                ))}
              </ul>
            </div>
          </motion.li>
        ))}
      </ol>
      {footer}
    </div>
  );
}
