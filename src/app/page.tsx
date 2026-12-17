import { Audit } from "@/components/sections/Audit";
import { Benchmarks } from "@/components/sections/Benchmarks";
import { Compatibility } from "@/components/sections/Compatibility";
import { FAQ } from "@/components/sections/FAQ";
import { FinalCTA } from "@/components/sections/FinalCTA";
import { Hero } from "@/components/sections/Hero";
import { Pricing } from "@/components/sections/Pricing";
import { Problem } from "@/components/sections/Problem";
import { Providers } from "@/components/sections/Providers";
import { Quickstart } from "@/components/sections/Quickstart";
import { RoutingEngine } from "@/components/sections/RoutingEngine";
import { Safety } from "@/components/sections/Safety";
import { SessionAffinity } from "@/components/sections/SessionAffinity";
import { Telemetry } from "@/components/sections/Telemetry";

export default function HomePage() {
  return (
    <>
      <Hero />
      <Problem />
      <Audit />
      <Pricing />
      <Safety />
      <Telemetry />
      <RoutingEngine />
      <SessionAffinity />
      <Benchmarks />
      <Providers />
      <Quickstart />
      <Compatibility />
      <FAQ />
      <FinalCTA />
    </>
  );
}
