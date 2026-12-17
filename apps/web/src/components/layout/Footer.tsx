import Link from "next/link";
import { SectionLink } from "@/components/layout/SectionLink";
import { GithubIcon } from "@/components/ui/GithubIcon";
import { LogoMark } from "@/components/ui/Logo";
import { Container } from "@/components/ui/Section";
import { GITHUB_URL, NAV_LINKS } from "@/lib/constants";

const MORE = [
  { href: "#safety", label: "Safety controls" },
  { href: "#privacy", label: "Privacy" },
  { href: "#benchmarks", label: "Benchmarks" },
  { href: "#compatibility", label: "SDK compatibility" },
  { href: "#providers", label: "Providers" },
  { href: "#faq", label: "FAQ" },
];

/** Spec 2.13: every public page links to /pricing and the five legal and contact pages. */
const LEGAL = [
  { href: "/pricing", label: "Pricing" },
  { href: "/legal/terms", label: "Terms" },
  { href: "/legal/privacy", label: "Privacy" },
  { href: "/legal/refunds", label: "Refunds & cancellation" },
  { href: "/legal/delivery", label: "Delivery" },
  { href: "/contact", label: "Contact" },
];

export function Footer() {
  return (
    <footer className="border-t border-line bg-black">
      <Container className="grid grid-cols-1 gap-12 py-16 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="max-w-sm">
          <div className="flex items-center gap-2.5">
            <LogoMark />
            <span className="font-heading text-[19px] font-bold tracking-[-0.04em]">routy</span>
          </div>
          <p className="mt-4 text-sm leading-relaxed text-muted">
            Routy shows where your LLM spend goes, measures which requests a cheaper model can handle on
            your own traffic, and routes them. Runs in your environment, with your keys.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2 rounded-sm border border-amber/30 bg-amber/[0.06] px-2 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-amber/90">
              <span className="size-1.5 rounded-full bg-amber" /> Early beta
            </span>
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-sm text-muted transition-colors hover:text-paper"
            >
              <GithubIcon className="size-4" /> rithvik-708/Routy.io
            </a>
          </div>
        </div>
        <nav aria-label="Footer: product">
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">Product</p>
          <ul className="mt-4 space-y-2.5">
            {NAV_LINKS.map((l) => (
              <li key={l.href}>
                <SectionLink href={l.href} className="text-sm text-paper/80 transition-colors hover:text-sage">
                  {l.label}
                </SectionLink>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label="Footer: resources">
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">Resources</p>
          <ul className="mt-4 space-y-2.5">
            {MORE.map((l) => (
              <li key={l.href}>
                <SectionLink href={l.href} className="text-sm text-paper/80 transition-colors hover:text-sage">
                  {l.label}
                </SectionLink>
              </li>
            ))}
            <li>
              <a href={`${GITHUB_URL}/issues`} target="_blank" rel="noopener noreferrer" className="text-sm text-paper/80 transition-colors hover:text-sage">
                Report an issue ↗
              </a>
            </li>
          </ul>
        </nav>
        <nav aria-label="Footer: company">
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">Company</p>
          <ul className="mt-4 space-y-2.5">
            {LEGAL.map((l) => (
              <li key={l.href}>
                <Link href={l.href} prefetch={false} className="text-sm text-paper/80 transition-colors hover:text-sage">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </Container>
      <Container className="flex flex-col gap-3 border-t border-line py-6 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
        <p>© {new Date().getFullYear()} Routy. Software provided as is.</p>
        <p className="font-mono uppercase tracking-[0.14em]">Early beta · Feedback welcome</p>
      </Container>
    </footer>
  );
}
