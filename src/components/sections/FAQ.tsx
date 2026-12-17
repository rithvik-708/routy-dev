import { FaqAccordion } from "@/components/sections/FaqAccordion";
import { Container, Section, SectionHeader } from "@/components/ui/Section";
import { FAQ as ITEMS } from "@/lib/constants";

export function FAQ() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: ITEMS.map((i) => ({
      "@type": "Question",
      name: i.q,
      acceptedAnswer: { "@type": "Answer", text: i.a },
    })),
  };
  return (
    <Section id="faq" tone="ink" labelledBy="faq-heading">
      <Container className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
        <SectionHeader
          id="faq-heading"
          index="12"
          eyebrow="FAQ"
          title="Questions, answered plainly."
          description="Still curious? Book a call or open an issue on GitHub. The project is early, and feedback directly shapes it."
          className="lg:sticky lg:top-28 lg:self-start"
        />
        <FaqAccordion items={ITEMS} />
      </Container>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
    </Section>
  );
}
