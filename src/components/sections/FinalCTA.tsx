import { ArrowRight } from "lucide-react";
import { GithubIcon } from "@/components/ui/GithubIcon";
import { Button } from "@/components/ui/Button";
import { Reveal } from "@/components/ui/Reveal";
import { Container } from "@/components/ui/Section";
import { AUDIT_OFFER, CONTACT_URL, GITHUB_URL } from "@/lib/constants";

/** Background: slow-flowing routes fanning out from a single node. */
function RoutesBackdrop() {
  const ends = [-420, -280, -140, 0, 140, 280, 420];
  return (
    <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" viewBox="-600 0 1200 520" preserveAspectRatio="xMidYMid slice">
      <defs>
        <radialGradient id="cta-fade" cx="50%" cy="0%" r="80%">
          <stop offset="0" stopColor="#8BBB91" stopOpacity="0.5" />
          <stop offset="1" stopColor="#8BBB91" stopOpacity="0" />
        </radialGradient>
      </defs>
      {ends.map((x) => (
        <g key={x}>
          <path d={`M0 -10 C0 200, ${x} 260, ${x} 540`} fill="none" stroke="url(#cta-fade)" strokeWidth="1" />
          <path
            d={`M0 -10 C0 200, ${x} 260, ${x} 540`}
            fill="none"
            stroke={x === 140 ? "#8BBB91" : "#125450"}
            strokeWidth={x === 140 ? 1.6 : 1}
            strokeOpacity={x === 140 ? 0.8 : 0.6}
            className="flow-dash"
          />
        </g>
      ))}
    </svg>
  );
}

export function FinalCTA() {
  return (
    <section aria-labelledby="cta-heading" className="relative overflow-hidden border-t border-line bg-black py-28 sm:py-36">
      <div className="absolute inset-0 opacity-70 [mask-image:radial-gradient(ellipse_60%_70%_at_50%_30%,black,transparent)]">
        <RoutesBackdrop />
      </div>
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-0 h-80 w-[700px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse,rgba(41,131,94,0.28),transparent_65%)]" />
      <Container className="relative text-center">
        <Reveal>
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-sage">Early beta · Founding price until {AUDIT_OFFER.foundingDeadline}</p>
          <h2 id="cta-heading" className="mx-auto mt-6 max-w-3xl text-[clamp(2.25rem,5.6vw,4.25rem)] font-extrabold leading-[1.02] tracking-[-0.045em] text-paper">
            Find out what your LLM bill should be.
          </h2>
          <p className="mx-auto mt-6 max-w-xl text-lg text-muted">
            A fixed-price audit on your own traffic. Routing only where it holds up.
          </p>
          <div className="mt-10 flex flex-col justify-center gap-3 sm:flex-row">
            <Button asChild variant="primary" size="lg">
              <a href={CONTACT_URL} target="_blank" rel="noopener noreferrer">
                Book an audit <ArrowRight className="transition-transform group-hover/btn:translate-x-0.5" />
              </a>
            </Button>
            <Button asChild variant="secondary" size="lg">
              <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
                <GithubIcon /> Explore on GitHub
              </a>
            </Button>
          </div>
        </Reveal>
      </Container>
    </section>
  );
}
