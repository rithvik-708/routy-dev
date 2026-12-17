import { ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Reveal } from "@/components/ui/Reveal";
import { Container, Section, SectionHeader } from "@/components/ui/Section";
import { AUDIT_OFFER, CONTACT_URL } from "@/lib/constants";

const AUDIT_INCLUDES = [
  "Spend breakdown by model, cache reads and writes priced separately",
  `Replay of ${AUDIT_OFFER.samples} approved requests on 2–3 cheaper models, judged against your current model`,
  "A report with every number labelled measured or projected",
  "Readout call, and one step that deletes all audit data",
  "Full refund if you ask within 7 days of the readout",
];

const ROUTE_INCLUDES = [
  "Routing only on the request types the audit cleared",
  "Your original model everywhere else, with fallback",
  "Starts in shadow mode; one env var switches routing off",
  "Monthly spend and quality report",
];

export function Pricing() {
  return (
    <Section id="pricing" labelledBy="pricing-heading">
      <Container>
        <SectionHeader
          id="pricing-heading"
          index="03"
          eyebrow="Pricing"
          title={
            <>
              A fixed-price audit. <span className="text-sage">Routing only if it pays.</span>
            </>
          }
          description="We don't promise a savings percentage. The audit measures what can move; Route is priced from what the audit projected, so you only pay for routing when there is a saving to share."
        />

        <div className="mt-14 grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Reveal
            as="article"
            className="relative flex flex-col overflow-hidden rounded-lg border border-emerald/50 bg-gradient-to-b from-teal/80 to-panel p-6 shadow-[0_0_0_1px_rgba(41,131,94,0.15),0_30px_80px_-30px_rgba(41,131,94,0.45)] sm:p-8"
          >
            <div aria-hidden className="pointer-events-none absolute inset-x-8 -top-px h-px bg-gradient-to-r from-transparent via-sage to-transparent" />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-sage">LLM Spend Audit</p>
              <span className="rounded-full bg-emerald/25 px-2.5 py-0.5 font-mono text-[10.5px] uppercase tracking-[0.12em] text-sage">
                Founding price · first {AUDIT_OFFER.foundingSlots} teams
              </span>
            </div>
            <p className="mt-6 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-heading text-5xl font-extrabold tracking-[-0.04em] text-paper">{AUDIT_OFFER.foundingPrice}</span>
              <span className="text-muted line-through">{AUDIT_OFFER.listPrice}</span>
            </p>
            <p className="mt-2 text-sm text-muted">
              For teams that kick off by {AUDIT_OFFER.foundingDeadline}. Then {AUDIT_OFFER.listPrice} (
              {AUDIT_OFFER.listPriceUsd}). Paid at kickoff, credited to your first month of Route.
            </p>
            <ul className="mt-6 space-y-2.5">
              {AUDIT_INCLUDES.map((t) => (
                <li key={t} className="flex gap-2.5 text-[15px] leading-relaxed text-paper/90">
                  <Check className="mt-1 size-4 shrink-0 text-sage" /> {t}
                </li>
              ))}
            </ul>
            <div className="mt-8">
              <Button asChild variant="primary" size="lg">
                <a href={CONTACT_URL} target="_blank" rel="noopener noreferrer">
                  Book an audit <ArrowRight className="transition-transform group-hover/btn:translate-x-0.5" />
                </a>
              </Button>
            </div>
          </Reveal>

          <Reveal as="article" delay={0.08} className="flex flex-col rounded-lg border border-line bg-panel p-6 sm:p-8">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">Route · after the audit</p>
            <p className="mt-6 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-heading text-5xl font-extrabold tracking-[-0.04em] text-paper">20%</span>
              <span className="text-muted">of the projected monthly saving</span>
            </p>
            <p className="mt-2 text-sm text-muted">
              Fixed for 3 months from the audit&apos;s projection, so there is no monthly baseline dispute. Minimum
              ₹9,999 a month.
            </p>
            <ul className="mt-6 space-y-2.5">
              {ROUTE_INCLUDES.map((t) => (
                <li key={t} className="flex gap-2.5 text-[15px] leading-relaxed text-paper/90">
                  <Check className="mt-1 size-4 shrink-0 text-sage" /> {t}
                </li>
              ))}
            </ul>
            <p className="mt-auto pt-8 text-sm leading-relaxed text-muted">
              Honest status: we haven&apos;t run this for a paying customer yet. The founding price is for the first
              teams who help us prove it.
            </p>
          </Reveal>
        </div>
      </Container>
    </Section>
  );
}
