/**
 * Env-file editing for `init` and `eject` (2.12.4 step 6). Rules:
 * - Lines for the variables Routy writes are kept, commented: `# routy: was LINE  (moved yyyy-mm-dd)`.
 * - Routy's own lines live in one block between `# routy: begin …` and `# routy: end`.
 * - No other line changes; the file's line ending (LF or CRLF) and final newline are kept.
 * - Running it twice gives the same file; `eject` gives back the original exactly.
 */

export const BLOCK_BEGIN = "# routy: begin (added by routy-cli; `routy eject` undoes it)";
export const BLOCK_END = "# routy: end";
const WAS_RE = /^# routy: was (.*) {2}\(moved \d{4}-\d{2}-\d{2}\)$/;
const ASSIGN_RE = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/;

/** The order Routy writes its variables in. */
export const ROUTY_VARS = ["OPENAI_BASE_URL", "OPENAI_API_KEY", "ANTHROPIC_BASE_URL", "ANTHROPIC_API_KEY"] as const;

interface Doc {
  lines: string[];
  eol: "\n" | "\r\n";
  finalNewline: boolean;
}

export function parseDoc(text: string): Doc {
  const eol = /\r\n/.test(text) ? "\r\n" : "\n";
  if (text === "") return { lines: [], eol, finalNewline: true };
  const finalNewline = text.endsWith("\n");
  const body = finalNewline ? text.slice(0, text.endsWith("\r\n") ? -2 : -1) : text;
  return { lines: body.split(/\r?\n/), eol, finalNewline };
}

export function renderDoc(d: Doc): string {
  if (d.lines.length === 0) return "";
  return d.lines.join(d.eol) + (d.finalNewline ? d.eol : "");
}

/** `KEY=value` → value, without quotes or a trailing ` # comment`. */
export function unquote(raw: string): string {
  const v = raw.trim();
  const q = v[0];
  if ((q === '"' || q === "'" || q === "`") && v.length > 1) {
    const end = v.indexOf(q, 1);
    if (end > 0) return v.slice(1, end);
  }
  const hash = v.search(/\s#/);
  return (hash === -1 ? v : v.slice(0, hash)).trim();
}

/** The variables an env file sets (last one wins), comments ignored. */
export function readVars(text: string): Map<string, string> {
  const vars = new Map<string, string>();
  for (const line of parseDoc(text).lines) {
    const m = ASSIGN_RE.exec(line);
    if (m) vars.set(m[1]!, unquote(m[2]!));
  }
  return vars;
}

function blockRange(lines: string[]): [number, number] | null {
  const b = lines.indexOf(BLOCK_BEGIN);
  if (b === -1) return null;
  const e = lines.indexOf(BLOCK_END, b + 1);
  return e === -1 ? null : [b, e];
}

/**
 * Writes Routy's variables. Returns the new text and the names written (all of the block's,
 * so a re-run reports the same list).
 */
export function applyRoutyVars(text: string, wanted: Partial<Record<(typeof ROUTY_VARS)[number], string>>, date: string): { text: string; written: string[] } {
  const d = parseDoc(text);
  const range = blockRange(d.lines);
  const block = new Map<string, string>();
  if (range) {
    for (const line of d.lines.slice(range[0] + 1, range[1])) {
      const m = ASSIGN_RE.exec(line);
      if (m) block.set(m[1]!, unquote(m[2]!));
    }
  }
  for (const [k, v] of Object.entries(wanted)) if (v !== undefined) block.set(k, v);

  // Comment out the user's own lines for these variables (outside the block).
  const names = new Set(block.keys());
  d.lines = d.lines.map((line, i) => {
    if (range && i >= range[0] && i <= range[1]) return line;
    const m = ASSIGN_RE.exec(line);
    return m && names.has(m[1]!) ? `# routy: was ${line}  (moved ${date})` : line;
  });

  const order = [...ROUTY_VARS.filter((v) => block.has(v)), ...[...block.keys()].filter((k) => !(ROUTY_VARS as readonly string[]).includes(k))];
  const newBlock = [BLOCK_BEGIN, ...order.map((k) => `${k}=${block.get(k)}`), BLOCK_END];
  if (range) d.lines.splice(range[0], range[1] - range[0] + 1, ...newBlock);
  else d.lines.push(...newBlock);
  return { text: renderDoc(d), written: order };
}

/** Undoes `applyRoutyVars`: drops the block and restores the commented lines. */
export function ejectRoutyVars(text: string): { text: string; changed: boolean; restored: number } {
  const d = parseDoc(text);
  const range = blockRange(d.lines);
  let restored = 0;
  const lines = d.lines
    .filter((_, i) => !range || i < range[0] || i > range[1])
    .map((line) => {
      const m = WAS_RE.exec(line);
      if (!m) return line;
      restored++;
      return m[1]!;
    });
  const changed = !!range || restored > 0;
  return { text: renderDoc({ ...d, lines }), changed, restored };
}
