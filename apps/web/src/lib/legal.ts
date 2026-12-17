import { LEGAL_DETAILS, LEGAL_PAGES, type LegalDetail, type LegalPage } from "../../content/legal";

/** `{{NAME}}`: a legal detail the Emperor fills in `content/legal.ts` (spec 2.13). */
const TOKEN = /\{\{([A-Z_]+)\}\}/g;

/** The env var that makes `next build` fail while a legal detail is unfilled. */
export const REQUIRE_LEGAL_ENV = "ROUTY_REQUIRE_LEGAL";

export function isLegalDetail(name: string): name is LegalDetail {
  return Object.hasOwn(LEGAL_DETAILS, name);
}

/** A value still holding a `{{…}}` placeholder (or empty) is unfilled. */
export function isUnfilled(value: string): boolean {
  return value.trim() === "" || /\{\{[^}]*\}\}/.test(value);
}

/** Names of the legal details still unfilled, in declaration order. */
export function unfilledLegalDetails(details: Readonly<Record<string, string>> = LEGAL_DETAILS): string[] {
  return Object.entries(details)
    .filter(([, value]) => isUnfilled(value))
    .map(([name]) => name);
}

export function legalComplete(): boolean {
  return unfilledLegalDetails().length === 0;
}

/** Every string a page renders, for checks. */
export function pageStrings(page: LegalPage): string[] {
  return [
    page.title,
    page.heading,
    page.description,
    ...page.sections.flatMap((s) => [s.heading, ...s.blocks.flatMap((b) => (typeof b === "string" ? [b] : b.list))]),
  ];
}

/** `{{NAME}}` tokens used in page text that are not one of the five legal details. */
export function unknownTokens(pages: readonly LegalPage[] = Object.values(LEGAL_PAGES)): string[] {
  const unknown = new Set<string>();
  for (const page of pages)
    for (const text of pageStrings(page))
      for (const m of text.matchAll(TOKEN)) if (!isLegalDetail(m[1])) unknown.add(m[1]);
  return [...unknown];
}

export type LegalPart = { kind: "text"; text: string } | { kind: "detail"; name: LegalDetail; value: string | null };

/** Splits page text into plain text and legal details (value null while unfilled). */
export function splitLegalText(text: string, details: Readonly<Record<string, string>> = LEGAL_DETAILS): LegalPart[] {
  const parts: LegalPart[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const name = m[1];
    if (!isLegalDetail(name)) continue;
    if (m.index > last) parts.push({ kind: "text", text: text.slice(last, m.index) });
    const value = details[name];
    parts.push({ kind: "detail", name, value: isUnfilled(value) ? null : value });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ kind: "text", text: text.slice(last) });
  return parts;
}

/**
 * The production deploy gate (spec 2.13): with `ROUTY_REQUIRE_LEGAL=1` (set in the deploy
 * Dockerfile), `next build` throws while any legal detail is unfilled or page text names an
 * unknown detail. Plain builds (CI, previews, local e2e) only warn, so they stay green
 * until the Emperor fills the details.
 */
export function checkLegalForBuild(
  env: Readonly<Record<string, string | undefined>>,
  details: Readonly<Record<string, string>> = LEGAL_DETAILS,
  warn: (message: string) => void = console.warn,
): void {
  const unfilled = unfilledLegalDetails(details);
  const unknown = unknownTokens();
  const problems = [
    ...(unfilled.length ? [`unfilled legal details: ${unfilled.join(", ")}`] : []),
    ...(unknown.length ? [`unknown placeholders in page text: ${unknown.join(", ")}`] : []),
  ];
  if (problems.length === 0) return;
  const message = `content/legal.ts: ${problems.join("; ")}.`;
  if (env[REQUIRE_LEGAL_ENV] === "1") {
    throw new Error(`${message} Fill them in apps/web/content/legal.ts before a production deploy (${REQUIRE_LEGAL_ENV}=1).`);
  }
  warn(`⚠ ${message} The legal pages show "TO FILL" markers; a deploy build with ${REQUIRE_LEGAL_ENV}=1 fails.`);
}
