import { Eye, Gauge, Lock, Power } from "lucide-react";
import { Reveal } from "@/components/ui/Reveal";
import { Container, Section, SectionHeader } from "@/components/ui/Section";

const CONTROLS = [
  {
    icon: Eye,
    k: "Shadow mode first",
    v: "Keep sending your current model names. Routy records what it would have chosen, and the saving that choice would have made from measured usage, without changing any request.",
    code: "model unchanged",
  },
  {
    icon: Power,
    k: "One-variable kill switch",
    v: "Every request goes to the model it names: no routing, shadow, fallback or sessions. Restart to apply.",
    code: "ROUTY_PASSTHROUGH=true",
  },
  {
    icon: Gauge,
    k: "Daily spend cap",
    v: "A ceiling on estimated spend per UTC day. Over it, requests get a 429 with Retry-After until midnight UTC.",
    code: "ROUTY_DAILY_SPEND_CAP_USD=50",
  },
  {
    icon: Lock,
    k: "Production lock-down",
    v: "In production, clients cannot override strategy, shadow, affinity or fallback, and admin endpoints need a separate key.",
    code: "NODE_ENV=production",
  },
];

export function Safety() {
  return (
    <Section id="safety" tone="ink" labelledBy="safety-heading">
      <Container>
        <SectionHeader
          id="safety-heading"
          index="04"
          eyebrow="Safe in your request path"
          title={
            <>
              Change one base URL. <span className="text-sage">Undo it with one variable.</span>
            </>
          }
          description="Routy runs on your infrastructure with your provider keys. Your app keeps working unchanged, and every control below is an environment variable your team owns."
        />
        <div className="mt-14 grid grid-cols-1 gap-5 sm:grid-cols-2">
          {CONTROLS.map((c, i) => (
            <Reveal
              key={c.k}
              as="article"
              delay={i * 0.06}
              className="flex flex-col rounded-lg border border-line bg-panel p-6 transition-colors hover:border-line-strong"
            >
              <div className="flex items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-md border border-line bg-black text-sage">
                  <c.icon className="size-[18px]" />
                </span>
                <h3 className="text-lg font-bold tracking-[-0.02em] text-paper">{c.k}</h3>
              </div>
              <p className="mt-4 text-[15px] leading-relaxed text-muted">{c.v}</p>
              <code className="mt-auto inline-block self-start pt-4 font-mono text-[12.5px] text-sage-light">{c.code}</code>
            </Reveal>
          ))}
        </div>
      </Container>
    </Section>
  );
}
