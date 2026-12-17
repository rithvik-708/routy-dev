import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, cpSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { listFiles, maskKey, scanRepo, scanSource } from "../src/scan";

const FIX = join(__dirname, "fixtures", "scan");
const scan = (name: string, fix = false) => scanSource(name, readFileSync(join(FIX, name), "utf8"), fix);
const verdicts = (name: string) => scan(name).findings.map((f) => [f.line, f.verdict]);
const noGit = { run: () => ({ code: 128, stdout: "" }) };

describe("code scan rows (2.12.6)", () => {
  it("row 1: clients that read the env are OK, comments ignored", () => {
    expect(verdicts("ok_env.py")).toEqual([
      [5, "ok"],
      [6, "ok"],
      [7, "ok"],
    ]);
    expect(verdicts("ok_env.ts")).toEqual([
      [5, "ok"],
      [6, "ok"],
    ]);
    expect(scan("ok_env.py").anthropic).toBe(true);
  });

  it("row 2: a literal base URL → read OPENAI_BASE_URL / ANTHROPIC_BASE_URL", () => {
    const [f] = scan("literal_base.py").findings;
    expect(f).toMatchObject({ line: 5, verdict: "change", auto_fixed: false });
    expect(f!.suggestion).toContain('base_url=os.environ.get("OPENAI_BASE_URL")');
    const [t] = scan("literal_base.ts").findings;
    expect(t).toMatchObject({ line: 3, verdict: "change" });
    expect(t!.suggestion).toContain("process.env.ANTHROPIC_BASE_URL");
  });

  it("row 2 with --fix: rewrites only the literal, nothing else", () => {
    const py = scan("literal_base.py", true);
    expect(py.findings[0]!.auto_fixed).toBe(true);
    const before = readFileSync(join(FIX, "literal_base.py"), "utf8");
    expect(py.fixed).toBe(before.replace('"https://api.openai.com/v1"', 'os.environ.get("OPENAI_BASE_URL")'));
    const ts = scan("literal_base.ts", true);
    expect(ts.fixed).toContain("new Anthropic({ baseURL: process.env.ANTHROPIC_BASE_URL })");
    // Python without `import os`: not fixed (it would break the file).
    const noImport = scan("literal_base_noimport.py", true);
    expect(noImport.fixed).toBeUndefined();
    expect(noImport.findings[0]).toMatchObject({ verdict: "change", auto_fixed: false });
    expect(noImport.findings[0]!.suggestion).toContain("import os");
  });

  it("row 3: a literal key is a warning, masked, never fixed", () => {
    const py = scan("literal_key.py", true);
    expect(py.findings).toHaveLength(1);
    expect(py.findings[0]).toMatchObject({ line: 3, verdict: "warn", auto_fixed: false });
    expect(py.findings[0]!.finding).toContain('"sk-proj-…WXYZ"');
    expect(JSON.stringify(py.findings)).not.toContain("abcdefghij");
    expect(py.fixed).toBeUndefined();
    const ts = scan("literal_key.ts");
    expect(ts.findings[0]!.finding).toContain('"sk-…9876"');
    expect(JSON.stringify(ts.findings)).not.toContain("abcdefghijklmnop");
  });

  it("row 4: a key from another variable → suggest OPENAI_API_KEY", () => {
    const [f] = scan("other_var.py").findings;
    expect(f).toMatchObject({ line: 4, verdict: "change" });
    expect(f!.suggestion).toBe("Use OPENAI_API_KEY instead, or set MY_OPENAI_KEY to your Routy key.");
  });

  it("row 5: Azure OpenAI is unsupported", () => {
    expect(scan("azure.py").findings).toEqual([
      expect.objectContaining({ line: 3, verdict: "unsupported", suggestion: "Azure OpenAI isn't supported by Routy yet. No change." }),
    ]);
  });

  it("row 6: LangChain needs the base URL, with the kwarg for the version used", () => {
    const n = scan("langchain_new.py").findings;
    expect(n.map((f) => f.verdict)).toEqual(["change", "change"]);
    expect(n[0]!.suggestion).toContain('base_url=os.environ.get("OPENAI_BASE_URL")');
    expect(n[1]!.suggestion).toContain('base_url=os.environ.get("ANTHROPIC_BASE_URL")');
    expect(scan("langchain_old.py").findings[0]!.suggestion).toContain('openai_api_base=os.environ.get("OPENAI_BASE_URL")');
    expect(scan("langchain.ts").findings[0]!.suggestion).toContain("configuration: { baseURL: process.env.OPENAI_BASE_URL }");
  });

  it("row 7: Vercel AI SDK createOpenAI / default provider import", () => {
    const f = scan("vercel_ai.ts").findings;
    expect(f.map((x) => [x.line, x.verdict])).toEqual([
      [2, "change"],
      [4, "change"],
      [5, "ok"],
    ]);
    expect(f[0]!.suggestion).toContain("createAnthropic({ baseURL: process.env.ANTHROPIC_BASE_URL");
    expect(f[1]!.suggestion).toBe("Use createOpenAI({ baseURL: process.env.OPENAI_BASE_URL, apiKey: process.env.OPENAI_API_KEY }).");
  });

  it("row 8: litellm.completion needs api_base", () => {
    expect(verdicts("litellm_call.py")).toEqual([
      [4, "change"],
      [5, "ok"],
    ]);
    expect(scan("litellm_call.py").findings[0]!.suggestion).toContain('api_base=os.environ.get("OPENAI_BASE_URL")');
  });

  it("masks keys", () => {
    expect(maskKey("sk-ant-api03-xxxxxxxx1234")).toBe('"sk-ant-…1234"');
    expect(maskKey("whatever5678")).toBe('"…5678"');
  });
});

describe("walking the repo", () => {
  it("skips dependency and build folders, other extensions and big files; --fix writes", () => {
    const root = mkdtempSync(join(tmpdir(), "routy-scan-"));
    cpSync(FIX, join(root, "src"), { recursive: true });
    for (const d of ["node_modules/openai", ".venv", "dist", ".next", "__pycache__", "build", "venv"]) {
      mkdirSync(join(root, d), { recursive: true });
      writeFileSync(join(root, d, "x.py"), 'OpenAI(base_url="https://a.b")\n');
    }
    writeFileSync(join(root, "src", "notes.md"), 'OpenAI(base_url="https://a.b")\n');
    writeFileSync(join(root, "src", "big.py"), `OpenAI(base_url="https://a.b")\n${"#".repeat(1024 * 1024)}`);
    const files = listFiles(noGit, root);
    expect(files.every((f) => f.startsWith("src"))).toBe(true);
    expect(files).not.toContain(join("src", "big.py"));
    expect(files).not.toContain(join("src", "notes.md"));

    const written: string[] = [];
    const r = scanRepo(noGit, root, true, (p, t) => {
      written.push(p);
      writeFileSync(p, t);
    });
    expect(r.anthropicSdk).toBe(true);
    expect(written.map((p) => p.slice(root.length + 1)).sort()).toEqual([join("src", "literal_base.py"), join("src", "literal_base.ts")]);
    expect(readFileSync(join(root, "src", "literal_base.ts"), "utf8")).toContain("process.env.ANTHROPIC_BASE_URL");
  });

  it("uses git's file list (respects .gitignore) when it is a repo", () => {
    const root = mkdtempSync(join(tmpdir(), "routy-scan-"));
    writeFileSync(join(root, "a.py"), "OpenAI()\n");
    writeFileSync(join(root, "ignored.py"), "OpenAI()\n");
    const git = { run: () => ({ code: 0, stdout: "a.py\0README.md\0" }) };
    expect(listFiles(git, root)).toEqual(["a.py"]);
  });
});
