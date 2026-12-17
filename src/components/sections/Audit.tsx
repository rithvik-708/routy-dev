import { Check, FileSpreadsheet, FileText, FlaskConical, Route } from "lucide-react";
import { Reveal } from "@/components/ui/Reveal";
import { Container, Panel, Section, SectionHeader } from "@/components/ui/Section";
import { AUDIT_OFFER } from "@/lib/constants";

const MEASURE = [
  {
    icon: FileSpreadsheet,
    k: "Where the spend goes",
    v: "You download your provider's usage export. Routy breaks spend down by model, with prompt-cache reads and writes priced separately.",
    cmd: "pnpm audit:import",
  },
  {
    icon: FlaskConical,
    k: "Do cheaper models hold up?",
    v: `You approve ${AUDIT_OFFER.samples} sample requests. Routy replays them on 2–3 cheaper models, on your machine with your keys, and a judge model scores each answer against your current model's.`,
    cmd: "pnpm audit:replay",
  },
  {
    icon: FileText,
    k: "The report",
    v: "Every number is labelled measured (from your export) or projected (what a model move would cost). It holds model names and numbers only, never prompt or answer text.",
    cmd: "pnpm audit:report",
  },
];

const ASKS = [
  "One usage export (OpenAI or Anthropic admin key you can revoke afterwards)",
  `An agreed sample of ${AUDIT_OFFER.samples} requests`,
  `${AUDIT_OFFER.engineerTime[0].toUpperCase()}${AUDIT_OFFER.engineerTime.slice(1)} of an engineer's time to run the replay`,
];

export function Audit() {
  return (
    <Section id="how-it-works" tone="ink" labelledBy="audit-heading">
      <Container>
        <SectionHeader
          id="audit-heading"
          index="02"
          eyebrow="How it works · Measure → Route"
          title={
            <>
              Measure on your traffic. <span className="text-sage">Route only where it holds up.</span>
            </>
          }
          description="The audit needs no install in your request path. Everything runs in your environment, with your provider keys, and one step deletes all audit data afterwards."
        />

        <div className="mt-14 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <Reveal>
            <Panel className="h-full p-6 sm:p-8">
              <div className="flex items-baseline justify-between gap-3">
                <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-sage">Step 1 · Measure</p>
                <p className="font-mono text-[11px] text-muted">no install in your request path</p>
              </div>
              <ol className="mt-6 space-y-6">
                {MEASURE.map((m, i) => (
                  <li key={m.k} className="flex gap-4">
                    <span className="grid size-10 shrink-0 place-items-center rounded-md border border-line bg-black text-sage">
                      <m.icon className="size-[18px]" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-paper">
                        <span className="mr-2 font-mono text-xs text-muted">{String.fromCharCode(97 + i)}.</span>
                        {m.k}
                      </h3>
                      <p className="mt-1 text-sm leading-relaxed text-muted">{m.v}</p>
                      <code className="mt-2 inline-block rounded-sm border border-line bg-black px-2 py-0.5 font-mono text-[12px] text-sage-light">
                        {m.cmd}
                      </code>
                    </div>
                  </li>
                ))}
              </ol>
            </Panel>
          </Reveal>

          <div className="flex flex-col gap-5">
            <Reveal delay={0.08}>
              <div className="relative overflow-hidden rounded-lg border border-emerald/50 bg-gradient-to-b from-teal/80 to-panel p-6 sm:p-8">
                <div aria-hidden className="pointer-events-none absolute inset-x-8 -top-px h-px bg-gradient-to-r from-transparent via-sage to-transparent" />
                <div className="flex items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-md border border-emerald/50 bg-black text-sage">
                    <Route className="size-[18px]" />
                  </span>
                  <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-sage">Step 2 · Route</p>
                </div>
                <h3 className="mt-5 text-[22px] font-bold leading-tight tracking-[-0.025em] text-paper">
                  Point your base URL at Routy.
                </h3>
                <p className="mt-3 text-[15px] leading-relaxed text-muted">
                  It sends each request to the cheapest model that held up for that kind of request, and keeps your
                  original model everywhere else. It starts in shadow mode, which records its choices without changing
                  any request.
                </p>
              </div>
            </Reveal>
            <Reveal delay={0.14}>
              <div className="rounded-lg border border-line bg-panel p-6">
                <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">What it asks of your team</p>
                <ul className="mt-4 space-y-2.5">
                  {ASKS.map((a) => (
                    <li key={a} className="flex gap-2.5 text-sm leading-relaxed text-paper/90">
                      <Check className="mt-0.5 size-4 shrink-0 text-sage" /> {a}
                    </li>
                  ))}
                </ul>
              </div>
            </Reveal>
          </div>
        </div>
      </Container>
    </Section>
  );
}
