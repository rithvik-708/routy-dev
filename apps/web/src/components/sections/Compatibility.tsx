import { Check } from "lucide-react";
import { CodeBlock } from "@/components/ui/CodeBlock";
import { Reveal } from "@/components/ui/Reveal";
import { Container, Section, SectionHeader } from "@/components/ui/Section";
import { ArchitectureDiagram } from "@/components/visualizations/ArchitectureDiagram";

const CAPABILITIES = [
  "OpenAI Chat Completions",
  "OpenAI Responses",
  "Anthropic Messages",
  "Prompt caching (Anthropic cache_control)",
  "SSE streaming",
  "Non-streaming responses",
  "Tool / function calling",
  "JSON response formats",
  "Multimodal text + image content",
  "Request IDs",
  "Health & readiness endpoints",
];

const DIFF = `// OpenAI SDK
const openai = new OpenAI({
  baseURL: "http://127.0.0.1:4000/v1", // was: https://api.openai.com/v1
  apiKey: process.env.ROUTY_API_KEY,
});

// Anthropic SDK
const anthropic = new Anthropic({
  baseURL: "http://127.0.0.1:4000", // was: https://api.anthropic.com
  apiKey: process.env.ROUTY_API_KEY,
});

// Keep your model names (shadow mode), or send model: "auto"`;

export function Compatibility() {
  return (
    <Section id="compatibility" labelledBy="compat-heading">
      <Container>
        <SectionHeader
          id="compat-heading"
          index="11"
          eyebrow="SDK compatibility"
          title={
            <>
              Keep your existing SDK. <span className="text-sage">Change one endpoint.</span>
            </>
          }
          description="Routy speaks OpenAI Chat Completions, OpenAI Responses and Anthropic Messages, so the official SDKs, frameworks and tools like Claude Code and Codex CLI work with only the base URL and key changed."
        />
        <div className="mt-14 grid grid-cols-1 gap-8 lg:grid-cols-2 lg:gap-12">
          <Reveal>
            <ArchitectureDiagram />
          </Reveal>
          <div className="flex min-w-0 flex-col gap-6">
            <Reveal delay={0.06}>
              <CodeBlock code={DIFF} lang="ts" title="before → after" />
            </Reveal>
            <Reveal delay={0.12}>
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">Supported capabilities</p>
              <ul className="mt-4 grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
                {CAPABILITIES.map((c) => (
                  <li key={c} className="flex items-center gap-2.5 text-[15px] text-paper/90">
                    <span className="grid size-5 shrink-0 place-items-center rounded-sm border border-emerald/50 bg-emerald/15">
                      <Check className="size-3 text-sage" strokeWidth={3} />
                    </span>
                    {c}
                  </li>
                ))}
              </ul>
            </Reveal>
          </div>
        </div>
      </Container>
    </Section>
  );
}
