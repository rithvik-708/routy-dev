import { cn } from "@/lib/utils";

/** Routy mark: one whole split in two, the second half stepping down to the cheaper lane. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 256 256" className={cn("size-7 text-sage", className)} aria-hidden>
      <path fill="currentColor" d="M112 32 A80 80 0 0 0 112 192 Z M144 64 A80 80 0 0 1 144 224 Z" />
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
