import type { Metadata } from "next";
import { PlanCards } from "@/components/pricing/PlanCards";
import { Container } from "@/components/ui/Section";
import { MonoLabel } from "@/components/ui/MonoLabel";

export const dynamic = "force-static";
export const metadata: Metadata = {
  title: "Pricing",
  description: "Routy plans: Free ₹0, Pro ₹14,999 a month, Enterprise custom.",
  alternates: { canonical: "/pricing" },
};

export default function PricingPage() {
  return (
    <Container className="pb-24 pt-32 sm:pt-40">
      <MonoLabel>Pricing</MonoLabel>
      <h1 className="mt-5 text-[clamp(2rem,4.4vw,3.4rem)] font-bold leading-[1.04] tracking-[-0.035em] text-paper">
        Plans
      </h1>
      <p className="mt-5 max-w-2xl text-[17px] leading-relaxed text-muted">
        Prices in Indian rupees, billed monthly. Every new account starts with 14 days of Pro, no card.
      </p>
      <div className="mt-12">
        <PlanCards />
      </div>
    </Container>
  );
}
