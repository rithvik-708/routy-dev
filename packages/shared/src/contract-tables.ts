import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * Test helper: reads tables out of docs/CLOUD_CONTRACT.md (Part C verbatim), so tests
 * check the code against the contract text itself rather than a second copy of it.
 */
const CONTRACT_PATH = fileURLToPath(new URL("../../../docs/CLOUD_CONTRACT.md", import.meta.url));

export function contractSection(heading: string): string {
  const text = readFileSync(CONTRACT_PATH, "utf8");
  const start = text.indexOf(`\n## ${heading}`);
  if (start < 0) throw new Error(`contract section not found: ${heading}`);
  const end = text.indexOf("\n## ", start + 1);
  return text.slice(start, end < 0 ? undefined : end);
}

/** Rows of the first markdown table in `section`, header and separator dropped. */
export function tableRows(section: string): string[][] {
  const lines = section.split("\n").filter((l) => l.startsWith("|"));
  return lines.slice(2).map((l) =>
    l
      .slice(1, -1)
      // `\|` inside cells is an escaped pipe, not a column break.
      .split(/(?<!\\)\|/)
      .map((c) => c.trim()),
  );
}

/** Text inside the first pair of backticks in a cell, or null. */
export function code(cell: string): string | null {
  return /`([^`]+)`/.exec(cell)?.[1] ?? null;
}
