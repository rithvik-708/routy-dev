import { Check, Database, EyeOff, HardDrive, X } from "lucide-react";
import { Reveal } from "@/components/ui/Reveal";
import { Container, Section, SectionHeader } from "@/components/ui/Section";
import { DataFlow, TelemetryInspector } from "@/components/visualizations/TelemetryInspector";

const PRINCIPLES = [
  { icon: HardDrive, k: "Local-first", v: "Runs on your machine or your infrastructure. Your traffic goes straight from Routy to the providers you configure." },
  { icon: EyeOff, k: "No content storage", v: "Prompts, completions and tool outputs are never written to the database. Request-content logging is off by default." },
  { icon: Database, k: "Performance telemetry", v: "Each request records metadata only: model, provider, status, latency, TTFT, provider-reported tokens and estimated cost." },
];

const STORED = ["Routing decisions", "Latency & TTFT", "Token counts (provider-reported)", "Cost estimates", "Session state"];
const NOT_STORED = ["Prompts", "Completions", "Tool outputs"];

export function Telemetry() {
  return (
    <Section id="privacy" tone="ink" labelledBy="privacy-heading">
      <Container>
        <SectionHeader
          id="privacy-heading"
          index="04"
          eyebrow="Privacy & explainability"
          title={
            <>
              Your prompts stay yours. <span className="text-sage">Your decisions stay inspectable.</span>
            </>
          }
        />
        <div className="mt-14 grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-14">
          <div>
            <ul className="space-y-6">
              {PRINCIPLES.map((p, i) => (
                <Reveal as="li" key={p.k} delay={i * 0.06} className="flex gap-4">
                  <span className="grid size-10 shrink-0 place-items-center rounded-md border border-line bg-panel text-sage">
                    <p.icon className="size-[18px]" />
                  </span>
                  <div>
                    <h3 className="text-base font-bold text-paper">{p.k}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-muted">{p.v}</p>
                  </div>
                </Reveal>
              ))}
            </ul>

            <Reveal className="mt-8 grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-emerald/40 bg-emerald/[0.06] p-4">
                <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-sage">Stored</p>
                <ul className="mt-3 space-y-1.5">
                  {STORED.map((s) => (
                    <li key={s} className="flex items-center gap-2 text-sm text-paper/90">
                      <Check className="size-3.5 shrink-0 text-sage" /> {s}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-lg border border-danger/30 bg-danger/[0.05] p-4">
                <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-danger">Not stored</p>
                <ul className="mt-3 space-y-1.5">
                  {NOT_STORED.map((s) => (
                    <li key={s} className="flex items-center gap-2 text-sm text-paper/90">
                      <X className="size-3.5 shrink-0 text-danger" /> {s}
                    </li>
                  ))}
                </ul>
              </div>
            </Reveal>
            <Reveal className="mt-6 rounded-lg border border-line bg-panel p-4">
              <DataFlow />
            </Reveal>
          </div>

          <Reveal className="lg:sticky lg:top-24 lg:self-start">
            <TelemetryInspector />
            <p className="mt-3 text-xs leading-relaxed text-muted/80">
              Product architecture illustration with sample records, not live production telemetry.
              Cost estimates come from configured list prices, not provider invoices.
            </p>
          </Reveal>
        </div>
      </Container>
    </Section>
  );
}
