import { cn } from "@/lib/utils";

/** Routy mark: one input node fanning out to three routes, one selected. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-7", className)} aria-hidden fill="none">
      <rect x="0.5" y="0.5" width="31" height="31" rx="7.5" fill="#030707" stroke="rgba(139,187,145,0.35)" />
      <path d="M16 7.5v6.5M16 14 9 23.5M16 14v9.5M16 14l7 9.5" stroke="#125450" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M16 7.5v6.5l7 9.5" stroke="#8BBB91" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="16" cy="7.5" r="2.2" fill="#F5F7F5" />
      <circle cx="16" cy="14" r="2.4" fill="#29835E" stroke="#8BBB91" strokeWidth="0.8" />
      <circle cx="9" cy="23.5" r="1.8" fill="#125450" />
      <circle cx="16" cy="23.5" r="1.8" fill="#125450" />
      <circle cx="23" cy="23.5" r="2.3" fill="#8BBB91" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <a href="#top" className={cn("group flex items-center gap-2.5 rounded-md", className)} aria-label="Routy, back to top">
      <LogoMark className="transition-transform duration-300 group-hover:scale-105" />
      <span className="font-heading text-[19px] font-bold tracking-[-0.04em] text-paper">routy</span>
    </a>
  );
}
