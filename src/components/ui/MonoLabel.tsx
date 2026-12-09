import { cn } from "@/lib/utils";

export function MonoLabel({
  children,
  className,
  dot = false,
}: {
  children: React.ReactNode;
  className?: string;
  dot?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-muted",
        className,
      )}
    >
      {dot && <span aria-hidden className="size-1.5 rounded-full bg-sage shadow-[0_0_10px_rgba(139,187,145,0.9)]" />}
      {children}
    </span>
  );
}

export function IllustrativeTag({ className, children = "Illustrative" }: { className?: string; children?: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-sm border border-amber/30 bg-amber/[0.06] px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.14em] text-amber/90",
        className,
      )}
    >
      {children}
    </span>
  );
}
