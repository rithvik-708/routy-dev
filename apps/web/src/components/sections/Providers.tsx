import { Cpu, MessageSquare, Network, Server } from "lucide-react";
import { Reveal } from "@/components/ui/Reveal";
import { Container, Section, SectionHeader } from "@/components/ui/Section";

const PROVIDERS = [
  {
    icon: Cpu,
    adapter: "nvidia-nim",
    name: "NVIDIA NIM",
    body: "First-class adapter for NVIDIA NIM microservices. Use the hosted API catalog or point Routy at your own deployment.",
    targets: ["Hosted NVIDIA NIM", "Self-hosted NIM"],
  },
  {
    icon: Network,
    adapter: "openai",
    name: "OpenAI-compatible",
    body: "A generic adapter for any endpoint that speaks the OpenAI chat completions API.",
    targets: ["OpenAI", "OpenRouter", "DeepInfra", "Together", "vLLM"],
  },
  {
    icon: MessageSquare,
    adapter: "anthropic",
    name: "Anthropic (native)",
    body: "Calls the Anthropic Messages API directly. cache_control and documents are kept end to end, so prompt caching keeps working and cache reads and writes are recorded with Anthropic's own token counts.",
    targets: ["Anthropic API", "Prompt caching kept"],
  },
];

const MODELS = [
  { name: "Poolside Laguna XS 2.1", via: "NVIDIA NIM", tier: "small" },
  { name: "Nemotron 3.5 Lightning 30B A3B", via: "NVIDIA NIM", tier: "small" },
  { name: "MiniMax M3.1 Flash", via: "NVIDIA NIM", tier: "medium" },
  { name: "Nemotron 3 Ultra 550B A55B", via: "NVIDIA NIM", tier: "large" },
  { name: "GPT-4o-mini", via: "OpenAI", tier: "small" },
  { name: "Llama 3.3 70B Instruct Turbo", via: "DeepInfra", tier: "medium" },
];

export function Providers() {
  return (
    <Section id="providers" labelledBy="providers-heading">
      <Container>
        <SectionHeader
          id="providers-heading"
          index="09"
          eyebrow="Providers & models"
          title={
            <>
              Bring your models. <span className="text-sage">Keep your interface.</span>
            </>
          }
          description="Routy sits between your code and the providers you already use, several at once, each with its own key variable. Prices come from a shipped price sheet with a source link for every entry, and Routy never invents a price."
        />
        <div className="mt-14 grid grid-cols-1 gap-5 md:grid-cols-3">
          {PROVIDERS.map((p, i) => (
            <Reveal
              key={p.name}
              as="article"
              delay={i * 0.08}
              className="group relative overflow-hidden rounded-lg border border-line bg-panel p-6 transition-[border-color,transform] duration-300 hover:-translate-y-0.5 hover:border-sage/40 sm:p-7"
            >
              <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-px h-px bg-gradient-to-r from-transparent via-sage/0 to-transparent transition-colors duration-500 group-hover:via-sage/70" />
              <div className="flex items-start justify-between gap-4">
                <span className="grid size-11 place-items-center rounded-md border border-line bg-black text-sage transition-colors group-hover:border-sage/40">
                  <p.icon className="size-5" />
                </span>
                <span className="rounded-sm border border-line px-2 py-1 font-mono text-[10.5px] text-muted">adapter: {p.adapter}</span>
              </div>
              <h3 className="mt-6 text-2xl font-bold tracking-[-0.025em] text-paper">{p.name}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-muted">{p.body}</p>
              <ul className="mt-5 flex flex-wrap gap-2">
                {p.targets.map((t) => (
                  <li key={t} className="flex items-center gap-2 rounded-sm border border-line bg-white/[0.02] px-2.5 py-1.5 text-sm text-paper/85">
                    <Server className="size-3.5 text-muted" /> {t}
                  </li>
                ))}
              </ul>
            </Reveal>
          ))}
        </div>

        <Reveal className="mt-5 overflow-hidden rounded-lg border border-line bg-panel">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">Example configured models</p>
            <p className="font-mono text-[11px] text-muted/80">availability depends on your config & credentials</p>
          </div>
          <ul className="divide-y divide-line">
            {MODELS.map((m) => (
              <li key={m.name} className="group grid grid-cols-[1fr_auto] items-center gap-3 px-5 py-3.5 transition-colors hover:bg-white/[0.02] sm:grid-cols-[1fr_160px_100px]">
                <span className="flex min-w-0 items-center gap-3">
                  <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-forest transition-colors group-hover:bg-sage" />
                  <span className="truncate font-heading font-semibold text-paper">{m.name}</span>
                </span>
                <span className="hidden font-mono text-xs text-muted sm:block">via {m.via}</span>
                <span className="justify-self-end rounded-sm border border-line px-2 py-0.5 font-mono text-[10.5px] uppercase tracking-[0.1em] text-muted">
                  {m.tier}
                </span>
              </li>
            ))}
          </ul>
        </Reveal>
        <p className="mt-4 text-sm text-muted">
          Model availability depends on your provider configuration and API credentials. Tiers shown are
          examples of how models can be grouped.
        </p>
      </Container>
    </Section>
  );
}
