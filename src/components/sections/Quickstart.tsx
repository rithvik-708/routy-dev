import { Container, Section, SectionHeader } from "@/components/ui/Section";
import { CodeBlock } from "@/components/ui/CodeBlock";
import { Reveal } from "@/components/ui/Reveal";
import { QuickstartRail } from "@/components/sections/QuickstartRail";
import type { Lang } from "@/lib/highlight";

interface Step {
  id: string;
  title: string;
  description: React.ReactNode;
  blocks: { code: string; lang: Lang; title?: string; typed?: boolean }[];
}

const STEPS: Step[] = [
  {
    id: "qs-clone",
    title: "Clone",
    description: "Grab the source. Docker with the Compose plugin is all you need to run it.",
    blocks: [{ code: "git clone https://github.com/rithvik-708/Routy.io.git routy\ncd routy", lang: "bash", title: "terminal", typed: true }],
  },
  {
    id: "qs-configure",
    title: "Configure",
    description: (
      <>
        Copy the example environment file, then set a gateway key, a database password and the provider keys you
        already use. Use your own values. Never commit real keys.
      </>
    ),
    blocks: [
      { code: "cp .env.example .env\nopenssl rand -hex 32   # use as ROUTY_API_KEY", lang: "bash", title: "terminal" },
      {
        code: "ROUTY_API_KEY=your-generated-key\nPOSTGRES_PASSWORD=your-db-password\nOPENAI_API_KEY=sk-your-key\nROUTY_DAILY_SPEND_CAP_USD=20   # optional safety net",
        lang: "env",
        title: ".env",
      },
    ],
  },
  {
    id: "qs-start",
    title: "Start",
    description: (
      <>
        Routy and PostgreSQL start together on <code className="font-mono text-sage-light">127.0.0.1:4000</code>, and
        migrations run on start.
      </>
    ),
    blocks: [{ code: "docker compose up -d\ncurl http://127.0.0.1:4000/health", lang: "bash", title: "terminal" }],
  },
  {
    id: "qs-connect",
    title: "Change your base URL",
    description: (
      <>
        Point your existing SDK at Routy and keep your model names: requests go where they went before, and shadow
        mode records what routing would have chosen. Send{" "}
        <code className="font-mono text-sage-light">model: &quot;auto&quot;</code> when you&apos;re ready to route.
      </>
    ),
    blocks: [
      {
        code: `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "http://127.0.0.1:4000/v1",
  apiKey: process.env.ROUTY_API_KEY,
});

const response = await client.chat.completions.create({
  model: "gpt-4o-mini", // unchanged; or "auto"
  messages: [{ role: "user", content: "Summarise this ticket" }],
});`,
        lang: "ts",
        title: "app.ts",
      },
    ],
  },
];

export function Quickstart() {
  return (
    <Section id="quickstart" tone="ink" labelledBy="qs-heading">
      <Container>
        <SectionHeader
          id="qs-heading"
          index="10"
          eyebrow="Quickstart"
          title={
            <>
              From clone to shadow mode <span className="text-sage">in minutes.</span>
            </>
          }
          description="Run Routy on your own machine or VM, change one base URL and watch what it would route, before it routes anything."
        />

        <div className="mt-14 grid grid-cols-1 gap-10 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-14">
          <div className="lg:sticky lg:top-28 lg:self-start">
            <QuickstartRail steps={STEPS.map((s) => ({ id: s.id, title: s.title }))} />
          </div>
          <ol className="min-w-0 space-y-10">
            {STEPS.map((s, i) => (
              <Reveal as="li" key={s.id} id={s.id} className="scroll-mt-28">
                <div className="flex items-baseline gap-3">
                  <span className="font-mono text-xs text-sage">
                    STEP {String(i + 1).padStart(2, "0")}
                    <span className="text-muted">/{String(STEPS.length).padStart(2, "0")}</span>
                  </span>
                  <h3 className="text-xl font-bold tracking-[-0.02em] text-paper">{s.title}</h3>
                </div>
                <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-muted">{s.description}</p>
                <div className="mt-4 space-y-3">
                  {s.blocks.map((b) => (
                    <CodeBlock key={b.code} code={b.code} lang={b.lang} title={b.title} typed={b.typed} />
                  ))}
                </div>
              </Reveal>
            ))}
          </ol>
        </div>
      </Container>
    </Section>
  );
}
