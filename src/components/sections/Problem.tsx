import { Check } from "lucide-react";
import { Reveal } from "@/components/ui/Reveal";
import { Container, Section, SectionHeader } from "@/components/ui/Section";
import { SessionSteps, TradeoffBars } from "@/components/visualizations/ProblemVisuals";
import { cn } from "@/lib/utils";

function Card({
  label,
  title,
  body,
  children,
  emphasis = false,
  delay = 0,
}: {
  label: string;
  title: string;
  body: React.ReactNode;
  children: React.ReactNode;
  emphasis?: boolean;
  delay?: number;
}) {
  return (
    <Reveal
      as="article"
      delay={delay}
      className={cn(
        "group relative flex flex-col gap-6 rounded-lg border p-6 transition-colors duration-300 sm:p-7",
        emphasis
          ? "border-emerald/50 bg-gradient-to-b from-teal/80 to-panel shadow-[0_0_0_1px_rgba(41,131,94,0.15),0_30px_80px_-30px_rgba(41,131,94,0.45)]"
          : "border-line bg-panel hover:border-line-strong",
      )}
    >
      {emphasis && (
        <div aria-hidden className="pointer-events-none absolute inset-x-8 -top-px h-px bg-gradient-to-r from-transparent via-sage to-transparent" />
      )}
      <div>
        <p className={cn("font-mono text-[11px] uppercase tracking-[0.16em]", emphasis ? "text-sage" : "text-muted")}>{label}</p>
        <h3 className="mt-3 text-[22px] font-bold leading-tight tracking-[-0.025em] text-paper">{title}</h3>
        <div className="mt-3 text-[15px] leading-relaxed text-muted">{body}</div>
      </div>
      <div className="mt-auto">{children}</div>
    </Reveal>
  );
}

export function Problem() {
  return (
    <Section id="why" labelledBy="why-heading">
      <Container>
        <SectionHeader
          id="why-heading"
          index="01"
          eyebrow="The problem"
          title="Your LLM bill grows with every user."
          description="Most AI features send every request to one frontier model: the hard ones and the trivial ones. The bill is in dollars and grows with usage, but nobody knows which requests actually need that model."
        />
        <div className="mt-14 grid grid-cols-1 gap-5 lg:grid-cols-3">
          <Card
            label="One model for everything"
            title="Every easy request pays the top price."
            body="Hard-coding a single model forces a permanent trade-off. Pick a large model and every simple classification or extraction pays for it. Pick a small one and the hard requests fail."
          >
            <TradeoffBars />
          </Card>
          <Card
            delay={0.08}
            label="Switching blind"
            title="Guessing breaks quality."
            body="Swapping in a cheaper model without measuring is a bet on your users' experience. Routing each request in isolation also hands one conversation to a different model on every turn, and throws away the prompt cache."
          >
            <SessionSteps variant="naive" />
          </Card>
          <Card
            delay={0.16}
            emphasis
            label="Routy"
            title="Measure first. Route only what held up."
            body={
              <ul className="mt-1 space-y-2">
                {[
                  ["Measured", "cheaper models are tested on your own requests before anything moves."],
                  ["Session-aware", "a conversation stays on one model, so caches and behaviour hold."],
                  ["Explainable", "every decision and switch carries a recorded reason."],
                ].map(([k, v]) => (
                  <li key={k} className="flex gap-2.5">
                    <Check className="mt-1 size-4 shrink-0 text-sage" />
                    <span>
                      <span className="font-medium text-paper">{k}:</span> {v}
                    </span>
                  </li>
                ))}
              </ul>
            }
          >
            <SessionSteps variant="routy" />
          </Card>
        </div>
      </Container>
    </Section>
  );
}
