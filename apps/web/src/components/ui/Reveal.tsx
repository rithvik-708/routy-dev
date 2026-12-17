"use client";

import { motion, type HTMLMotionProps } from "motion/react";

/** Fades and lifts children into view once. Uses transform/opacity only. */
export function Reveal({
  children,
  delay = 0,
  y = 16,
  className,
  as = "div",
  ...rest
}: {
  children: React.ReactNode;
  delay?: number;
  y?: number;
  className?: string;
  as?: "div" | "li" | "article";
} & Omit<HTMLMotionProps<"div">, "children">) {
  const Comp = as === "li" ? motion.li : as === "article" ? motion.article : motion.div;
  return (
    <Comp
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -12% 0px" }}
      transition={{ type: "spring", stiffness: 110, damping: 22, delay }}
      className={className}
      {...(rest as object)}
    >
      {children}
    </Comp>
  );
}
