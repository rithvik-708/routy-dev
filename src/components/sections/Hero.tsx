import { ArrowRight, ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Section";
import { HeroIntro, HeroItem } from "@/components/sections/HeroIntro";
import { RoutingGraph } from "@/components/visualizations/RoutingGraph";
import { CONTACT_URL } from "@/lib/constants";

const TRUST = ["Runs in your environment", "No prompt storage", "OpenAI & Anthropic SDKs"];

export function Hero() {
  return (
    <section id="top" aria-labelledby="hero-heading" className="relative overflow-hidden bg-black pt-28 sm:pt-32 lg:pt-36">
      {/* Background: fine grid + restrained light from top right */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 bg-grid opacity-60 [mask-image:radial-gradient(ellipse_80%_60%_at_60%_20%,black,transparent)]" />
        <div className="absolute -right-40 -top-40 h-[620px] w-[620px] rounded-full bg-[radial-gradient(circle,rgba(18,84,80,0.45),transparent_65%)]" />
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-b from-transparent to-black" />
      </div>

      <Container className="relative grid grid-cols-1 items-center gap-14 pb-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.02fr)] lg:gap-12 lg:pb-32">
        <HeroIntro>
          <HeroItem>
            <p className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border sm:rounded-full border-line bg-white/[0.02] py-1.5 pl-2 pr-3.5 font-mono text-[10.5px] uppercase tracking-[0.16em] text-muted">
              <span className="rounded-full bg-emerald/25 px-2 py-0.5 text-sage">Early beta</span>
              LLM spend audit for startups
            </p>
          </HeroItem>
          <HeroItem>
            <h1
              id="hero-heading"
              className="mt-7 text-[clamp(2.6rem,6.4vw,4.35rem)] font-extrabold leading-[1] tracking-[-0.05em] text-paper"
            >
              Cut your LLM bill.
              <br />
              <span className="bg-gradient-to-r from-sage-light via-sage to-emerald bg-clip-text text-transparent">
                Keep the quality.
              </span>
              <br />
              Prove it first.
            </h1>
          </HeroItem>
          <HeroItem>
            <p className="mt-7 max-w-xl text-pretty text-lg leading-relaxed text-muted sm:text-[19px]">
              Routy shows where your LLM spend goes and which requests a cheaper model can handle at
              the same quality, measured on your own traffic. Then it routes those requests for you.
            </p>
          </HeroItem>
          <HeroItem>
            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <Button asChild variant="primary" size="lg">
                <a href={CONTACT_URL} target="_blank" rel="noopener noreferrer">
                  Book an audit <ArrowRight className="transition-transform group-hover/btn:translate-x-0.5" />
                </a>
              </Button>
              <Button asChild variant="secondary" size="lg">
                <a href="#how-it-works">
                  How it works <ArrowUpRight className="transition-transform group-hover/btn:-translate-y-0.5 group-hover/btn:translate-x-0.5" />
                </a>
              </Button>
            </div>
          </HeroItem>
          <HeroItem>
            <ul className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2.5 font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
              {TRUST.map((t, i) => (
                <li key={t} className="flex items-center gap-5">
                  {i > 0 && <span aria-hidden className="hidden h-3 w-px bg-line-strong sm:block" />}
                  <span className="flex items-center gap-2">
                    <span aria-hidden className="size-1 rounded-full bg-sage" />
                    {t}
                  </span>
                </li>
              ))}
            </ul>
          </HeroItem>
          <HeroItem>
            <div className="mt-10 inline-flex max-w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-line bg-panel px-3.5 py-2.5 font-mono text-[12.5px]">
              <span className="whitespace-nowrap">
                <span className="text-muted">baseURL</span>{" "}
                <span className="text-sage-light">http://127.0.0.1:4000/v1</span>
              </span>
              <span aria-hidden className="hidden h-4 w-px bg-line sm:block" />
              <span className="whitespace-nowrap">
                <span className="text-muted">model</span>{" "}
                <span className="text-sage-light">unchanged</span>{" "}
                <span className="text-muted">· starts in shadow mode</span>
              </span>
            </div>
          </HeroItem>
        </HeroIntro>

        <div className="relative mx-auto w-full max-w-[560px] lg:max-w-none">
          <RoutingGraph />
        </div>
      </Container>
    </section>
  );
}
