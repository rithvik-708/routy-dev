"use client";

import { useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { TOKEN_CLASS, type Token } from "@/lib/highlight";

/**
 * Types shell lines one character at a time when scrolled into view, then
 * shows the syntax-highlighted version. Full text is rendered on the server.
 */
export function TypedLines({ lines, plain }: { lines: Token[][]; plain: string[] }) {
  const ref = useRef<HTMLElement>(null);
  const inView = useInView(ref, { once: true, margin: "-15% 0px" });
  const reduce = useReducedMotion();
  const total = plain.reduce((s, l) => s + l.length, 0);
  const [typed, setTyped] = useState<number | null>(null);

  useEffect(() => {
    if (!inView || reduce) return;
    let i = 0;
    const t = setInterval(() => {
      i += 1;
      setTyped(i);
      if (i >= total) clearInterval(t);
    }, 28);
    return () => clearInterval(t);
  }, [inView, reduce, total]);

  const done = typed === null || typed >= total;
  // Characters visible on each line, filling lines in order.
  const budget = typed ?? total;
  const starts = plain.map((_, i) => plain.slice(0, i).reduce((s, l) => s + l.length, 0));
  const visible = plain.map((line, i) => Math.max(0, Math.min(line.length, budget - starts[i])));
  const cursorLine = done ? plain.length - 1 : visible.findIndex((v, i) => v < plain[i].length);

  return (
    <code ref={ref}>
      {plain.map((line, i) => (
        <span key={i} className="block min-w-max">
          <span aria-hidden className="mr-3 select-none text-emerald">$</span>
          {done ? (
            lines[i].map((t, j) => (
              <span key={j} className={TOKEN_CLASS[t.type]}>
                {t.value}
              </span>
            ))
          ) : (
            <span className="text-paper/90">{line.slice(0, visible[i])}</span>
          )}
          {i === cursorLine && (
            <span aria-hidden className={`ml-0.5 inline-block h-[1.1em] w-[0.5em] translate-y-[0.2em] bg-sage/80 ${done ? "animate-blink" : ""}`} />
          )}
        </span>
      ))}
    </code>
  );
}
