import { ArrowRight, Check } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { FOUNDING_NOTE, PLAN_CARDS } from "@/lib/plans-copy";
import { cn } from "@/lib/utils";

/** The three plans (C8, 2.10.1). Shared by /pricing and any landing pricing section (2.4a). */
export function PlanCards() {
  return (
    <div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {PLAN_CARDS.map((plan) => (
          <article
            key={plan.id}
            aria-labelledby={`plan-${plan.id}`}
            data-plan={plan.id}
            className={cn(
              "flex flex-col rounded-lg border p-6 sm:p-8",
              plan.highlight ? "border-emerald/50 bg-gradient-to-b from-teal/80 to-panel" : "border-line bg-panel",
            )}
          >
            <h2 id={`plan-${plan.id}`} className="font-mono text-[11px] uppercase tracking-[0.16em] text-sage">
              {plan.name}
            </h2>
            <p className="mt-6 flex items-baseline gap-2">
              <span className="font-heading text-5xl font-extrabold tracking-[-0.04em] text-paper">{plan.price}</span>
              {plan.period && <span className="text-muted">{plan.period}</span>}
            </p>
            <ul className="mt-6 space-y-2.5">
              {plan.features.map((f) => (
                <li key={f} className="flex gap-2.5 text-[15px] leading-relaxed text-paper/90">
                  <Check aria-hidden className="mt-1 size-4 shrink-0 text-sage" /> {f}
                </li>
              ))}
            </ul>
            <div className="mt-auto pt-8">
              <Button asChild variant={plan.highlight ? "primary" : "secondary"} size="lg">
                <Link href={plan.cta.href} prefetch={false}>
                  {plan.cta.label} <ArrowRight className="transition-transform group-hover/btn:translate-x-0.5" />
                </Link>
              </Button>
            </div>
          </article>
        ))}
      </div>
      <p className="mt-6 text-sm text-muted">{FOUNDING_NOTE}</p>
    </div>
  );
}
