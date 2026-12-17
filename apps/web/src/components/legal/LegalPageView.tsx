import type { Metadata } from "next";
import type { LegalPage } from "../../../content/legal";
import { LegalText } from "@/components/legal/LegalText";
import { Container } from "@/components/ui/Section";
import { MonoLabel } from "@/components/ui/MonoLabel";
import { legalComplete } from "@/lib/legal";

/** Static metadata; kept out of search engines while a legal detail is unfilled. */
export function legalMetadata(page: LegalPage): Metadata {
  return {
    title: page.title,
    description: page.description,
    alternates: { canonical: page.path },
    ...(legalComplete() ? {} : { robots: { index: false, follow: true } }),
  };
}

export function LegalPageView({ page, eyebrow = "Legal" }: { page: LegalPage; eyebrow?: string }) {
  return (
    <Container className="max-w-3xl pb-24 pt-32 sm:pt-40">
      <MonoLabel>{eyebrow}</MonoLabel>
      <h1 className="mt-5 text-[clamp(2rem,4.4vw,3rem)] font-bold leading-[1.05] tracking-[-0.035em] text-paper">
        {page.heading}
      </h1>
      {!legalComplete() && (
        <p role="note" className="mt-6 rounded-md border border-amber/30 bg-amber/[0.06] px-4 py-3 text-sm text-amber">
          Draft: details marked TO FILL are still being completed.
        </p>
      )}
      <div className="mt-10 space-y-10">
        {page.sections.map((section) => (
          <section key={section.heading}>
            <h2 className="font-heading text-xl font-semibold tracking-[-0.02em] text-paper">{section.heading}</h2>
            <div className="mt-3 space-y-3 text-[15px] leading-relaxed text-paper/85">
              {section.blocks.map((block, i) =>
                typeof block === "string" ? (
                  <p key={i}>
                    <LegalText text={block} />
                  </p>
                ) : (
                  <ul key={i} className="list-disc space-y-1.5 pl-5 marker:text-sage">
                    {block.list.map((item) => (
                      <li key={item}>
                        <LegalText text={item} />
                      </li>
                    ))}
                  </ul>
                ),
              )}
            </div>
          </section>
        ))}
      </div>
    </Container>
  );
}
