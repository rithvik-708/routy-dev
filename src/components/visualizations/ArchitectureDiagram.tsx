import { cn } from "@/lib/utils";

const PROVIDERS = ["NVIDIA NIM", "OpenAI", "OpenRouter", "vLLM"];

function Node({ label, sub, accent = false }: { label: string; sub: string; accent?: boolean }) {
  return (
    <div
      className={cn(
        "relative z-10 mx-auto w-full max-w-[300px] rounded-md border px-4 py-3 text-center",
        accent ? "border-emerald/70 bg-teal/70 shadow-[0_0_30px_-8px_rgba(41,131,94,0.6)]" : "border-line-strong bg-black",
      )}
    >
      <p className="font-heading text-[15px] font-bold text-paper">{label}</p>
      <p className="mt-0.5 font-mono text-[10.5px] uppercase tracking-[0.12em] text-muted">{sub}</p>
    </div>
  );
}

function Connector({ label }: { label?: string }) {
  return (
    <div className="relative mx-auto flex h-12 w-full max-w-[300px] items-center justify-center" aria-hidden>
      <svg className="absolute inset-y-0 left-1/2 h-full w-2 -translate-x-1/2" viewBox="0 0 2 48" preserveAspectRatio="none">
        <line x1="1" y1="0" x2="1" y2="48" stroke="rgba(139,187,145,0.18)" strokeWidth="2" />
        <line x1="1" y1="0" x2="1" y2="48" stroke="#8BBB91" strokeWidth="2" className="flow-dash" />
      </svg>
      {label && (
        <span className="relative ml-24 rounded-sm bg-black px-1.5 font-mono text-[10px] text-muted">{label}</span>
      )}
    </div>
  );
}

/** Static, CSS-animated architecture illustration (server component). */
export function ArchitectureDiagram() {
  return (
    <figure className="rounded-lg border border-line bg-panel p-5 sm:p-8" aria-label="Architecture: OpenAI SDK or coding agent, to the Routy gateway, to the routing engine, to multiple providers.">
      <Node label="OpenAI SDK / Coding Agent" sub="your existing client" />
      <Connector label="/v1/chat/completions" />
      <Node label="Routy Gateway" sub="auth · sessions · telemetry" accent />
      <Connector />
      <Node label="Routing Engine" sub="evaluate → rank → route" />
      <div className="relative mx-auto h-12 w-full max-w-[420px]" aria-hidden>
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 400 48" preserveAspectRatio="none">
          {[50, 150, 250, 350].map((x) => (
            <g key={x}>
              <path d={`M200 0 C200 26, ${x} 22, ${x} 48`} fill="none" stroke="rgba(139,187,145,0.18)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
              <path d={`M200 0 C200 26, ${x} 22, ${x} 48`} fill="none" stroke="#29835E" strokeWidth="1.5" className="flow-dash" vectorEffect="non-scaling-stroke" />
            </g>
          ))}
        </svg>
      </div>
      <ul className="mx-auto grid max-w-[420px] grid-cols-2 gap-2 sm:grid-cols-4">
        {PROVIDERS.map((p) => (
          <li key={p} className="rounded-md border border-line bg-black px-2 py-2.5 text-center font-mono text-[11px] text-paper/85">
            {p}
          </li>
        ))}
      </ul>
      <figcaption className="mt-5 text-center font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted">
        Multiple providers · one interface
      </figcaption>
    </figure>
  );
}
