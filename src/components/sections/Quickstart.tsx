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
    description: "Grab the source. You'll need Node.js 22+ and pnpm.",
    blocks: [{ code: "git clone https://github.com/rithvik-708/Routy.io.git routy\ncd routy", lang: "bash", title: "terminal", typed: true }],
  },
  {
    id: "qs-install",
    title: "Install",
    description: "Install dependencies.",
    blocks: [{ code: "pnpm install", lang: "bash", title: "terminal" }],
  },
  {
    id: "qs-configure",
    title: "Configure",
    description: (
      <>
        Copy the example environment file, then set your gateway key, database URL and at least one
        provider credential. Use your own values. Never commit real keys.
      </>
    ),
    blocks: [
      { code: "cp .env.example .env", lang: "bash", title: "terminal" },
      {
        code: "ROUTY_API_KEY=your-generated-key\nDATABASE_URL=postgresql://postgres:routy@localhost:5432/routy\nNVIDIA_NIM_API_KEY=nvapi-your-key",
        lang: "env",
        title: ".env · required",
      },
    ],
  },
  {
    id: "qs-start",
    title: "Initialize & start",
    description: (
      <>
        Set up the database and start the gateway on <code className="font-mono text-sage-light">127.0.0.1:4000</code>.
        PostgreSQL 14+ stores telemetry and session state.
      </>
    ),
    blocks: [{ code: "pnpm db:setup-test\npnpm start", lang: "bash", title: "terminal" }],
  },
  {
    id: "qs-connect",
    title: "Connect your app",
    description: (
      <>
        Point any OpenAI SDK at Routy and set <code className="font-mono text-sage-light">model: &quot;auto&quot;</code>.
        That&apos;s the whole integration.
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
  model: "auto",
  messages: [
    {
      role: "user",
      content: "Explain this codebase"
    }
  ]
});`,
        lang: "ts",
        title: "app.ts",
      },
    ],
  },
];

export function Quickstart() {
  return (
    <Section id="quickstart" labelledBy="qs-heading">
      <Container>
        <SectionHeader
          id="qs-heading"
          index="07"
          eyebrow="Quickstart"
          title={
            <>
              From zero to intelligent routing <span className="text-sage">in minutes.</span>
            </>
          }
          description="Run Routy locally, point your existing OpenAI client at it and let it pick the model."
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
