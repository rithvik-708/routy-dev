import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, sep } from "node:path";
import type { Io } from "./context";

/** Code scan (2.12.6): read-only unless `fix`. */

const EXTENSIONS = new Set([".py", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"]);
const SKIP_DIRS = new Set(["node_modules", ".venv", "venv", "dist", "build", ".next", "__pycache__", ".git"]);
const MAX_BYTES = 1024 * 1024;

export type Verdict = "ok" | "change" | "warn" | "unsupported";

export interface Finding {
  file: string;
  line: number;
  verdict: Verdict;
  finding: string;
  suggestion: string;
  auto_fixed: boolean;
}

export interface ScanResult {
  findings: Finding[];
  /** An Anthropic SDK is used somewhere (init then also writes the ANTHROPIC_* variables). */
  anthropicSdk: boolean;
  filesScanned: number;
}

/** Files to scan: git's list (which respects .gitignore) when this is a repo, else a plain walk. */
export function listFiles(io: Pick<Io, "run">, root: string): string[] {
  const git = io.run("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], root);
  let rel: string[];
  if (git.code === 0) {
    rel = git.stdout.split("\0").filter(Boolean);
  } else {
    rel = [];
    const walk = (dir: string) => {
      let entries;
      try {
        entries = readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        if (e.isDirectory()) {
          if (!SKIP_DIRS.has(e.name)) walk(join(dir, e.name));
        } else if (e.isFile()) rel.push(relative(root, join(dir, e.name)));
      }
    };
    walk(root);
  }
  return rel
    .map((f) => f.split("/").join(sep))
    .filter((f) => EXTENSIONS.has(extname(f)) && !f.split(sep).some((part) => SKIP_DIRS.has(part)))
    .filter((f) => {
      try {
        const s = statSync(join(root, f));
        return s.isFile() && s.size <= MAX_BYTES;
      } catch {
        return false;
      }
    })
    .sort();
}

/** `"sk-…last4"`: never the key itself. */
export function maskKey(literal: string): string {
  const prefix = /^(sk-ant-|sk-or-|sk-proj-|sk-|nvapi-|gsk_|rty_[a-z]+_|AIza)/.exec(literal)?.[1] ?? "";
  return `"${prefix}…${literal.slice(-4)}"`;
}

const CALL_RE =
  /(?<![A-Za-z0-9_$])(new\s+)?(AsyncAzureOpenAI|AzureOpenAI|AsyncOpenAI|OpenAI|AsyncAnthropic|Anthropic|ChatOpenAI|ChatAnthropic|createOpenAI|createAnthropic|litellm\.a?completion)\s*\(/g;

/** The text between a call's parentheses (strings and nesting respected), capped at 4,000 characters. */
function callArgs(src: string, open: number): string {
  let depth = 0;
  let quote: string | null = null;
  for (let i = open; i < src.length && i < open + 4000; i++) {
    const c = src[i]!;
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") quote = c;
    else if (c === "(" || c === "{" || c === "[") depth++;
    else if (c === ")" || c === "}" || c === "]") {
      depth--;
      if (depth === 0) return src.slice(open + 1, i);
    }
  }
  return src.slice(open + 1, open + 4000);
}

type Value = { kind: "literal"; text: string; start: number; end: number } | { kind: "env"; name: string } | { kind: "other" };

/** Reads the value after `name=` (Python) or `name:` (JS) in a call's arguments. */
function argValue(args: string, names: string[]): (Value & { at: number }) | null {
  for (const name of names) {
    const re = new RegExp(`(?<![A-Za-z0-9_])${name}\\s*[=:]\\s*`, "g");
    const m = re.exec(args);
    if (!m || args[m.index + m[0].length] === "=") continue; // `x == y` is a comparison
    const at = m.index;
    const rest = args.slice(m.index + m[0].length);
    const lit = /^(["'`])((?:(?!\1)[^\\\n$]|\\.)*)\1(?=\s*(?:[,)}\]\n#]|\/\/|$))/.exec(rest);
    if (lit) return { kind: "literal", text: lit[2]!, start: m.index + m[0].length, end: m.index + m[0].length + lit[0].length, at };
    const env =
      /^(?:os\.environ\s*\[\s*["']([A-Za-z0-9_]+)["']\s*\]|(?:os\.environ\.get|os\.getenv|getenv|environ\.get)\(\s*["']([A-Za-z0-9_]+)["']|process\.env\.([A-Za-z0-9_]+)|process\.env\[\s*["'`]([A-Za-z0-9_]+)["'`]\s*\]|import\.meta\.env\.([A-Za-z0-9_]+)|Deno\.env\.get\(\s*["']([A-Za-z0-9_]+)["'])/.exec(rest);
    if (env) return { kind: "env", name: env.slice(1).find(Boolean)!, at };
    return { kind: "other", at };
  }
  return null;
}

const lineOf = (src: string, index: number) => src.slice(0, index).split("\n").length;

interface FileScan {
  findings: Finding[];
  anthropic: boolean;
  /** Text after `--fix`, if anything changed. */
  fixed?: string;
}

/** Scans one file's text. `file` is only used for reporting. */
export function scanSource(file: string, src: string, fix = false): FileScan {
  const py = file.endsWith(".py");
  const findings: Finding[] = [];
  const fixes: { start: number; end: number; text: string }[] = [];
  let anthropic = false;
  const add = (index: number, verdict: Verdict, finding: string, suggestion: string, auto_fixed = false) =>
    findings.push({ file, line: lineOf(src, index), verdict, finding, suggestion, auto_fixed });
  const isComment = (index: number) => {
    const lineStart = src.lastIndexOf("\n", index - 1) + 1;
    const before = src.slice(lineStart, index).trimStart();
    return before.startsWith("#") || before.startsWith("//") || before.startsWith("*");
  };

  for (const m of src.matchAll(CALL_RE)) {
    if (isComment(m.index)) continue;
    const name = m[2]!;
    const open = m.index + m[0].length - 1;
    const args = callArgs(src, open);
    const argsAt = open + 1;
    const isAnthropic = /Anthropic/.test(name);
    if (isAnthropic) anthropic = true;
    const baseVar = isAnthropic ? "ANTHROPIC_BASE_URL" : "OPENAI_BASE_URL";
    const keyVar = isAnthropic ? "ANTHROPIC_API_KEY" : "OPENAI_API_KEY";
    const envRead = (v: string) => (py ? `os.environ.get("${v}")` : `process.env.${v}`);

    if (/AzureOpenAI$/.test(name)) {
      add(m.index, "unsupported", `${name}(…)`, "Azure OpenAI isn't supported by Routy yet. No change.");
      continue;
    }
    if (name.startsWith("litellm.")) {
      const base = argValue(args, ["api_base", "base_url"]);
      if (base?.kind === "env" && base.name === "OPENAI_BASE_URL") add(m.index, "ok", `${name}(…) reads OPENAI_BASE_URL`, "No change.");
      else add(m.index, "change", `${name}(…) without api_base from the env`, `Add api_base=os.environ.get("OPENAI_BASE_URL") (and api_key=os.environ.get("OPENAI_API_KEY")).`);
      continue;
    }

    const base = argValue(args, py ? ["base_url", "openai_api_base", "anthropic_api_url"] : ["baseURL", "baseUrl", "anthropicApiUrl"]);
    const key = argValue(args, py ? ["api_key", "openai_api_key", "anthropic_api_key"] : ["apiKey", "openAIApiKey", "anthropicApiKey"]);

    // A key written in the code: warn, never fix, never print it.
    if (key?.kind === "literal") {
      add(argsAt + key.at, "warn", `a key is written in code (${maskKey(key.text)})`, `Read it from the environment instead: ${keyVar === "OPENAI_API_KEY" ? (py ? 'api_key=os.environ.get("OPENAI_API_KEY")' : "apiKey: process.env.OPENAI_API_KEY") : py ? 'api_key=os.environ.get("ANTHROPIC_API_KEY")' : "apiKey: process.env.ANTHROPIC_API_KEY"}, and remove the key from the code.`);
    } else if (key?.kind === "env" && key.name !== keyVar && key.name !== "OPENAI_API_KEY" && key.name !== "ANTHROPIC_API_KEY") {
      add(argsAt + key.at, "change", `the API key comes from ${key.name}`, `Use ${keyVar} instead, or set ${key.name} to your Routy key.`);
    }

    if (base?.kind === "literal") {
      const fixable = fix && (!py || /^\s*import os\b|^\s*from os import/m.test(src));
      const replacement = py ? `os.environ.get("${baseVar}")` : `process.env.${baseVar}`;
      if (fixable) fixes.push({ start: argsAt + base.start, end: argsAt + base.end, text: replacement });
      add(argsAt + base.at, "change", `the base URL is written in code ("${base.text}")`, `Read it from ${baseVar}: ${py ? `base_url=${replacement}` : `baseURL: ${replacement}`}${py && !fixable && fix ? " (add `import os` first)" : ""}.`, fixable);
      continue;
    }
    if (base?.kind === "env") {
      if (base.name === baseVar || base.name === "OPENAI_BASE_URL") {
        if (key?.kind !== "literal") add(m.index, "ok", `${name}(…) reads ${base.name}`, "No change.");
      } else add(argsAt + base.at, "change", `the base URL comes from ${base.name}`, `Use ${baseVar} instead, or set ${base.name} to Routy's URL.`);
      continue;
    }

    // No base URL argument.
    if (name === "ChatOpenAI") {
      const kwarg = py ? (/from\s+langchain(?:_community)?\.chat_models\s+import/.test(src) ? "openai_api_base" : "base_url") : "configuration";
      const s = py ? `${kwarg}=${envRead("OPENAI_BASE_URL")}` : "configuration: { baseURL: process.env.OPENAI_BASE_URL }";
      add(m.index, "change", "LangChain ChatOpenAI(…) without a base URL", `Add ${s}.`);
    } else if (name === "ChatAnthropic") {
      add(m.index, "change", "LangChain ChatAnthropic(…) without a base URL", `Add ${py ? `base_url=${envRead("ANTHROPIC_BASE_URL")}` : "anthropicApiUrl: process.env.ANTHROPIC_BASE_URL"}.`);
    } else if (name === "createOpenAI" || name === "createAnthropic") {
      const v = name === "createOpenAI" ? "OPENAI" : "ANTHROPIC";
      add(m.index, "change", `${name}(…) without a base URL`, `Use ${name}({ baseURL: process.env.${v}_BASE_URL, apiKey: process.env.${v}_API_KEY }).`);
    } else if (key?.kind !== "literal") {
      add(m.index, "ok", `${m[1] ? "new " : ""}${name}(…) reads the env vars`, "No change.");
    }
  }

  // The Vercel AI SDK's default providers: `import { openai } from "@ai-sdk/openai"`.
  for (const m of src.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']@ai-sdk\/(openai|anthropic)["']/g)) {
    const names = m[1]!.split(",").map((s) => s.trim().split(/\s+as\s+/)[0]);
    if (names.includes(m[2]!)) {
      if (m[2] === "anthropic") anthropic = true;
      const v = m[2] === "openai" ? "OPENAI" : "ANTHROPIC";
      const fn = m[2] === "openai" ? "createOpenAI" : "createAnthropic";
      add(m.index, "change", `the default \`${m[2]}\` provider from @ai-sdk/${m[2]}`, `Use const ${m[2]} = ${fn}({ baseURL: process.env.${v}_BASE_URL, apiKey: process.env.${v}_API_KEY }).`);
    }
  }

  findings.sort((a, b) => a.line - b.line);
  let fixed: string | undefined;
  if (fixes.length) {
    fixed = src;
    for (const f of fixes.sort((a, b) => b.start - a.start)) fixed = fixed.slice(0, f.start) + f.text + fixed.slice(f.end);
  }
  return { findings, anthropic, fixed };
}

/** Scans the repo from `root`. With `fix`, writes the base-URL fixes through `write`. */
export function scanRepo(io: Pick<Io, "run">, root: string, fix: boolean, write: (path: string, text: string) => void): ScanResult {
  const files = listFiles(io, root);
  const findings: Finding[] = [];
  let anthropicSdk = false;
  for (const f of files) {
    let src: string;
    try {
      src = readFileSync(join(root, f), "utf8");
    } catch {
      continue;
    }
    if (!/OpenAI|Anthropic|createOpenAI|createAnthropic|litellm|@ai-sdk/.test(src)) continue;
    const r = scanSource(f.split(sep).join("/"), src, fix);
    findings.push(...r.findings);
    anthropicSdk ||= r.anthropic;
    if (r.fixed !== undefined) write(join(root, f), r.fixed);
  }
  return { findings, anthropicSdk, filesScanned: files.length };
}
