import { CopyButton } from "@/components/ui/CopyButton";
import { TypedLines } from "@/components/ui/TypedLines";
import { highlight, TOKEN_CLASS, type Lang } from "@/lib/highlight";
import { cn } from "@/lib/utils";

const LANG_LABEL: Record<Lang, string> = {
  bash: "bash",
  ts: "typescript",
  env: ".env",
  json: "json",
  http: "http",
};

/** Server-rendered, syntax-highlighted code with a client copy button. */
export function CodeBlock({
  code,
  lang,
  title,
  className,
  prompt = lang === "bash",
  showCopy = true,
  typed = false,
}: {
  code: string;
  lang: Lang;
  title?: string;
  className?: string;
  prompt?: boolean;
  showCopy?: boolean;
  /** Typewriter effect for shell commands. */
  typed?: boolean;
}) {
  const lines = highlight(code, lang);
  return (
    <div className={cn("overflow-hidden rounded-lg border border-line bg-panel", className)}>
      <div className="flex items-center justify-between gap-3 border-b border-line bg-white/[0.015] px-3.5 py-2">
        <span className="truncate font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
          {title ?? LANG_LABEL[lang]}
        </span>
        {showCopy && <CopyButton value={code} />}
      </div>
      <pre className="overflow-x-auto px-4 py-3.5 font-mono text-[13px] leading-[1.75] sm:text-[13.5px]">
        {typed ? (
          <TypedLines lines={lines} plain={code.split("\n")} />
        ) : (
        <code>
          {lines.map((tokens, i) => (
            <span key={i} className="block min-w-max">
              {prompt && tokens.length > 0 && !tokens[0].value.trim().startsWith("#") && (
                <span aria-hidden className="mr-3 select-none text-emerald">$</span>
              )}
              {tokens.length === 0 ? " " : tokens.map((t, j) => (
                <span key={j} className={TOKEN_CLASS[t.type]}>
                  {t.value}
                </span>
              ))}
            </span>
          ))}
        </code>
        )}
      </pre>
    </div>
  );
}
