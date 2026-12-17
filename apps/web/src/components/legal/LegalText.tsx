import { splitLegalText } from "@/lib/legal";

/**
 * Renders legal page text, filling `{{NAME}}` details from content/legal.ts. An unfilled
 * detail shows a visible "TO FILL" marker (spec 2.13) instead of raw braces.
 */
export function LegalText({ text }: { text: string }) {
  return (
    <>
      {splitLegalText(text).map((part, i) => {
        if (part.kind === "text") return <span key={i}>{part.text}</span>;
        if (part.value === null)
          return (
            <mark
              key={i}
              data-to-fill={part.name}
              className="rounded-sm border border-amber/40 bg-amber/10 px-1 font-mono text-[0.85em] text-amber"
            >
              TO FILL: {part.name}
            </mark>
          );
        if (part.name === "SUPPORT_EMAIL")
          return (
            <a key={i} href={`mailto:${part.value}`} className="text-sage underline underline-offset-2">
              {part.value}
            </a>
          );
        return <span key={i}>{part.value}</span>;
      })}
    </>
  );
}
