import { ShieldCheck } from "lucide-react";
import { Reveal } from "@/components/ui/Reveal";
import { Container, Section, SectionHeader } from "@/components/ui/Section";
import { ModelComparison } from "@/components/visualizations/ModelComparison";
import { Pipeline, type Stage } from "@/components/visualizations/Pipeline";

const STAGES: Stage[] = [
  {
    n: "01",
    title: "Understand the request",
    body: "Extract features from the request shape without storing its content, then classify the task and estimate its complexity.",
    items: ["Feature extraction", "Message shape", "Context length", "Tool definitions", "Task classification", "Complexity estimate"],
  },
  {
    n: "02",
    title: "Filter candidates",
    body: "Drop models that can't serve this request: unavailable, unhealthy, over budget or outside the request's constraints.",
    items: ["Model availability", "Health checks", "Request constraints", "Provider exclusions", "Cost & latency limits"],
  },
  {
    n: "03",
    title: "Score remaining models",
    body: "Rank the survivors on real signals instead of guesses.",
    items: ["Rolling latency stats", "Configured pricing", "Benchmark-derived quality priors"],
  },
  {
    n: "04",
    title: "Choose and explain",
    body: "Apply the strategy, pick a model and record why. The same inputs and config always produce the same decision.",
    items: ["Balanced", "Cheapest", "Quality-first", "Fixed"],
  },
];

export function RoutingEngine() {
  return (
    <Section id="how-it-works" tone="ink" labelledBy="engine-heading">
      <Container>
        <SectionHeader
          id="engine-heading"
          index="02"
          eyebrow="How the routing engine works"
          title={
            <>
              A routing engine <span className="text-sage">with a reason.</span>
            </>
          }
          description='Every request sent with model: "auto" goes through the same four deterministic stages. No black box, no randomness, and a recorded explanation for every decision.'
        />
        <div className="mt-16 grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-14">
          <Pipeline
            stages={STAGES}
            footer={
              <Reveal className="ml-14 mt-5 flex gap-3 rounded-lg border border-emerald/30 bg-emerald/[0.06] p-4">
                <ShieldCheck className="mt-0.5 size-5 shrink-0 text-sage" />
                <p className="text-sm leading-relaxed text-muted">
                  <span className="font-medium text-paper">Pre-response fallback.</span> If the chosen upstream
                  fails before the response starts, Routy retries with the next healthy candidate and
                  records why. Unhealthy models cool down before they&apos;re tried again. A model you name
                  explicitly is never replaced unless you opt in with fallback models.
                </p>
              </Reveal>
            }
          />
          <div className="lg:sticky lg:top-24 lg:self-start">
            <Reveal>
              <ModelComparison />
            </Reveal>
          </div>
        </div>
      </Container>
    </Section>
  );
}
