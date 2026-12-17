"use client";

import { ArrowRight, Menu, X } from "lucide-react";
import { GithubIcon } from "@/components/ui/GithubIcon";
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Logo } from "@/components/ui/Logo";
import { useSectionHref } from "@/components/layout/SectionLink";
import { SessionNavLink } from "@/components/layout/SessionNavLink";
import { useActiveSection } from "@/hooks/useActiveSection";
import { CONTACT_URL, GITHUB_URL, NAV_LINKS } from "@/lib/constants";
import { cn } from "@/lib/utils";

const SECTION_IDS = NAV_LINKS.map((l) => l.href.slice(1));

export function Navbar() {
  const { scrollY } = useScroll();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const active = useActiveSection(SECTION_IDS);
  const toHref = useSectionHref();

  useMotionValueEvent(scrollY, "change", (y) => setScrolled(y > 12));

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onResize = () => window.innerWidth >= 768 && setOpen(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-50 border-b transition-[background-color,border-color,backdrop-filter] duration-300",
        scrolled || open
          ? "border-line bg-black/70 backdrop-blur-xl backdrop-saturate-150"
          : "border-transparent bg-transparent",
      )}
    >
      <nav aria-label="Primary" className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-5 sm:px-8">
        <Logo />
        <ul className="mx-auto hidden items-center gap-1 md:flex">
          {NAV_LINKS.map((l) => {
            const isActive = active === l.href.slice(1);
            return (
              <li key={l.href}>
                <a
                  href={toHref(l.href)}
                  aria-current={isActive ? "true" : undefined}
                  className={cn(
                    "relative block rounded-md px-3.5 py-2 text-sm font-medium transition-colors",
                    isActive ? "text-paper" : "text-muted hover:text-paper",
                  )}
                >
                  {isActive && (
                    <motion.span
                      layoutId="nav-indicator"
                      className="absolute inset-x-3 -bottom-[13px] h-px bg-sage shadow-[0_0_12px_rgba(139,187,145,0.9)]"
                      transition={{ type: "spring", stiffness: 380, damping: 34 }}
                    />
                  )}
                  {l.label}
                </a>
              </li>
            );
          })}
        </ul>
        <div className="ml-auto flex items-center gap-2 md:ml-0">
          <SessionNavLink />
          <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
            <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
              <GithubIcon /> GitHub
            </a>
          </Button>
          <Button asChild variant="primary" size="sm" className="hidden sm:inline-flex">
            <a href={CONTACT_URL}>
              Book an audit <ArrowRight className="transition-transform group-hover/btn:translate-x-0.5" />
            </a>
          </Button>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? "Close menu" : "Open menu"}
            className="grid size-10 place-items-center rounded-md text-paper hover:bg-white/5 md:hidden"
          >
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={open ? "x" : "m"}
                initial={{ opacity: 0, rotate: -45 }}
                animate={{ opacity: 1, rotate: 0 }}
                exit={{ opacity: 0, rotate: 45 }}
                transition={{ duration: 0.18 }}
              >
                {open ? <X className="size-5" /> : <Menu className="size-5" />}
              </motion.span>
            </AnimatePresence>
          </button>
        </div>
      </nav>

      <AnimatePresence>
        {open && (
          <motion.div
            id="mobile-nav"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 34 }}
            className="overflow-hidden border-t border-line md:hidden"
          >
            <motion.ul
              className="flex flex-col px-5 py-4"
              initial="hidden"
              animate="show"
              variants={{ show: { transition: { staggerChildren: 0.04 } } }}
            >
              {NAV_LINKS.map((l, i) => (
                <motion.li
                  key={l.href}
                  variants={{ hidden: { opacity: 0, x: -8 }, show: { opacity: 1, x: 0 } }}
                >
                  <a
                    href={toHref(l.href)}
                    onClick={() => setOpen(false)}
                    className="flex items-center justify-between border-b border-line py-3.5 font-heading text-lg font-semibold text-paper"
                  >
                    {l.label}
                    <span className="font-mono text-xs text-muted">0{i + 1}</span>
                  </a>
                </motion.li>
              ))}
              <motion.li
                variants={{ hidden: { opacity: 0, x: -8 }, show: { opacity: 1, x: 0 } }}
                className="mt-4 grid grid-cols-2 gap-2"
              >
                <Button asChild variant="secondary">
                  <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
                    <GithubIcon /> GitHub
                  </a>
                </Button>
                <Button asChild variant="primary">
                  <a href={CONTACT_URL} onClick={() => setOpen(false)}>
                    Book an audit
                  </a>
                </Button>
              </motion.li>
            </motion.ul>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
