import { MonoLabel } from "@/components/ui/MonoLabel";
import { Reveal } from "@/components/ui/Reveal";
import { cn } from "@/lib/utils";

export function Container({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("mx-auto w-full max-w-7xl px-5 sm:px-8", className)} {...props} />;
}

export function Section({
  id,
  className,
  children,
  tone = "black",
  labelledBy,
}: {
  id?: string;
  className?: string;
  children: React.ReactNode;
  tone?: "black" | "ink";
  labelledBy?: string;
}) {
  return (
    <section
      id={id}
      aria-labelledby={labelledBy}
      className={cn(
        "relative border-t border-line py-24 sm:py-32",
        tone === "ink" ? "bg-ink" : "bg-black",
        className,
      )}
    >
      {children}
    </section>
  );
}

export function SectionHeader({
  index,
  eyebrow,
  title,
  description,
  id,
  align = "left",
  className,
}: {
  index?: string;
  eyebrow: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  id: string;
  align?: "left" | "center";
  className?: string;
}) {
  return (
    <Reveal className={cn("max-w-3xl", align === "center" && "mx-auto text-center", className)}>
      <MonoLabel className={cn(align === "center" && "justify-center")}>
        {index && <span className="text-sage">{index}</span>}
        {index && <span aria-hidden className="h-px w-6 bg-line-strong" />}
        {eyebrow}
      </MonoLabel>
      <h2
        id={id}
        className="mt-5 text-[clamp(2rem,4.4vw,3.4rem)] font-bold leading-[1.04] tracking-[-0.035em] text-paper"
      >
        {title}
      </h2>
      {description && (
        <p className="mt-5 max-w-2xl text-pretty text-[17px] leading-relaxed text-muted [.text-center_&]:mx-auto">
          {description}
        </p>
      )}
    </Reveal>
  );
}

export function Panel({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "relative rounded-lg border border-line bg-panel shadow-[0_0_0_1px_rgba(0,0,0,0.6),0_30px_80px_-40px_rgba(0,0,0,0.9)]",
        className,
      )}
      {...props}
    />
  );
}

export function PanelHeader({
  title,
  right,
  className,
}: {
  title: React.ReactNode;
  right?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center justify-between gap-3 border-b border-line px-4 py-2.5", className)}>
      <div className="flex min-w-0 items-center gap-3">
        <span aria-hidden className="flex gap-1.5">
          <span className="size-2 rounded-full bg-white/10" />
          <span className="size-2 rounded-full bg-white/10" />
          <span className="size-2 rounded-full bg-white/10" />
        </span>
        <span className="truncate font-mono text-[11px] uppercase tracking-[0.14em] text-muted">{title}</span>
      </div>
      {right}
    </div>
  );
}
