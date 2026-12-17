import { FlaskConical } from "lucide-react";
import { Reveal } from "@/components/ui/Reveal";
import { Container, Panel, Section, SectionHeader } from "@/components/ui/Section";
import { BenchmarkChart, CountUp } from "@/components/visualizations/BenchmarkChart";
import {
  BENCHMARK_ATTEMPTS,
  BENCHMARK_RUNS,
  BENCHMARK_SESSIONS,
  BENCHMARK_STRATEGIES,
  BENCHMARK_TASKS,
  HEADLINE_RESULT,
} from "@/lib/benchmark-data";
import { GITHUB_URL } from "@/lib/constants";

export function Benchmarks() {
  return (
    <Section id="benchmarks" tone="ink" labelledBy="bench-heading">
      <Container>
        <SectionHeader
          id="bench-heading"
          index="08"
          eyebrow="Benchmarks"
          title="Routing, measured against fixed models."
          description={`${BENCHMARK_SESSIONS}-session v2 holdout benchmark on multi-turn coding-agent tasks. Early beta results, shown as evidence that the router works, not as a promise for your traffic: that is what the audit measures.`}
        />

        <div className="mt-14 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,0.75fr)_minmax(0,1.6fr)]">
          <Reveal className="flex flex-col gap-5">
            <Panel className="relative overflow-hidden p-6 sm:p-8">
              <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-[radial-gradient(circle,rgba(41,131,94,0.35),transparent_65%)]" />
              <p className="relative font-heading text-[clamp(3.5rem,8vw,5.5rem)] font-extrabold leading-none tracking-[-0.05em] text-paper">
                <CountUp value={HEADLINE_RESULT.passRate} />
              </p>
              <p className="relative mt-4 font-mono text-[11px] uppercase tracking-[0.16em] text-sage">
                Auto: Balanced pass rate
              </p>
              <p className="relative mt-5 border-t border-line pt-5 text-sm text-muted">
                <span className="font-mono text-lg text-paper">
                  {HEADLINE_RESULT.passed} / {BENCHMARK_ATTEMPTS}
                </span>{" "}
                successful attempts
              </p>
              <p className="relative mt-3 text-sm leading-relaxed text-muted">
                Highest pass rate among the strategies shown, 4.2 points above the best fixed model
                (MiniMax M3.1 Flash, 75.0%).
              </p>
            </Panel>

            <div className="rounded-lg border border-amber/25 bg-amber/[0.04] p-5">
              <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-amber">
                <FlaskConical className="size-4" /> Methodology & limits
              </div>
              <ul className="mt-3 space-y-2 text-sm leading-relaxed text-muted">
                <li>
                  Small early-beta holdout:{" "}
                  <span className="font-mono text-paper/90">
                    {BENCHMARK_TASKS} unseen tasks × {BENCHMARK_RUNS} runs × {BENCHMARK_STRATEGIES} strategies
                  </span>{" "}
                  = {BENCHMARK_SESSIONS} sessions, {BENCHMARK_ATTEMPTS} attempts per strategy.
                </li>
                <li>
                  With this sample size, differences of a few points are within noise. These results are
                  not statistically significant and are not a general performance claim.
                </li>
                <li>Seven of the nine evaluated strategies are shown.</li>
                <li>
                  We&apos;re actively looking for real-world coding-agent sessions to validate against.{" "}
                  <a href={`${GITHUB_URL}/issues`} target="_blank" rel="noopener noreferrer" className="text-sage underline-offset-4 hover:underline">
                    Share yours on GitHub ↗
                  </a>
                </li>
              </ul>
            </div>
          </Reveal>

          <Reveal delay={0.08}>
            <Panel className="h-full p-5 sm:p-8">
              <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-lg font-bold text-paper">Pass rate by strategy</h3>
                <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
                  v2 holdout · {BENCHMARK_ATTEMPTS} attempts each
                </span>
              </div>
              <BenchmarkChart />
              <p className="mt-2 text-xs leading-relaxed text-muted/80">
                Pass rate = passing attempts ÷ 24 per strategy. Session strategies combine an
                affinity mode with the balanced strategy. Note that both session-affinity variants scored
                below Auto: Balanced in this run.
              </p>
            </Panel>
          </Reveal>
        </div>
      </Container>
    </Section>
  );
}
