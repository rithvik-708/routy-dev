import { Reveal } from "@/components/ui/Reveal";
import { Container, Section, SectionHeader } from "@/components/ui/Section";
import { SessionFlow } from "@/components/visualizations/SessionFlow";

const POINTS = [
  {
    k: "Anchored by default",
    v: "The first routed turn anchors the session. Later turns reuse that model, so the agent keeps the same reasoning style, tool-calling behavior and context handling.",
  },
  {
    k: "Switches carry a reason",
    v: "When a switch does happen, whether from health, fallback, hard constraints or, in adaptive mode, a stated escalation, the reason is recorded and inspectable.",
  },
  {
    k: "Works with your agent",
    v: "Send a session ID through routing.session_id, the X-Routy-Session-ID header or an allowlisted client header. Session state is persisted in PostgreSQL.",
  },
];

export function SessionAffinity() {
  return (
    <Section id="sessions" labelledBy="session-heading">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-dots opacity-40 [mask-image:radial-gradient(ellipse_70%_50%_at_50%_40%,black,transparent)]" />
      <Container className="relative">
        <SectionHeader
          id="session-heading"
          index="03"
          eyebrow="Session-aware routing"
          title={
            <>
              Your agent keeps its context. <span className="text-sage">So does your model.</span>
            </>
          }
          description="Routy was designed for multi-turn coding-agent workflows: explore, edit, test, debug, fix. Changing models halfway through that loop is how agents lose the thread, so Routy doesn't, unless there's a reason."
        />
        <div className="mt-14">
          <Reveal>
            <SessionFlow />
          </Reveal>
        </div>
        <div className="mt-10 grid grid-cols-1 gap-8 md:grid-cols-3">
          {POINTS.map((p, i) => (
            <Reveal key={p.k} delay={i * 0.06} className="border-l border-line-strong pl-5">
              <h3 className="text-base font-bold text-paper">{p.k}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{p.v}</p>
            </Reveal>
          ))}
        </div>
      </Container>
    </Section>
  );
}
