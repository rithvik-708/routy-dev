import { describe, expect, it } from "vitest";
import { applyRoutyVars, BLOCK_BEGIN, BLOCK_END, ejectRoutyVars, readVars, unquote } from "../src/envfile";

const D = "2026-12-17";
const KEY = "rty_dev_0123456789abcdefghijABCDEFGHIJ01";
const vars = { OPENAI_BASE_URL: "http://127.0.0.1:4000/v1", OPENAI_API_KEY: KEY };

describe("env-file editing (2.12.4 step 6)", () => {
  const original = "# my app\nDATABASE_URL=postgres://x\nOPENAI_API_KEY=sk-placeholder\n\nexport OPENAI_BASE_URL='https://api.openai.com/v1' # old\nOTHER=1\n";

  it("comments the old lines with a marker, adds Routy's block, touches nothing else", () => {
    const { text, written } = applyRoutyVars(original, vars, D);
    expect(written).toEqual(["OPENAI_BASE_URL", "OPENAI_API_KEY"]);
    expect(text).toBe(
      [
        "# my app",
        "DATABASE_URL=postgres://x",
        `# routy: was OPENAI_API_KEY=sk-placeholder  (moved ${D})`,
        "",
        `# routy: was export OPENAI_BASE_URL='https://api.openai.com/v1' # old  (moved ${D})`,
        "OTHER=1",
        BLOCK_BEGIN,
        "OPENAI_BASE_URL=http://127.0.0.1:4000/v1",
        `OPENAI_API_KEY=${KEY}`,
        BLOCK_END,
        "",
      ].join("\n"),
    );
    expect(readVars(text).get("OPENAI_API_KEY")).toBe(KEY);
  });

  it("is idempotent", () => {
    const once = applyRoutyVars(original, vars, D).text;
    expect(applyRoutyVars(once, vars, "2027-01-01").text).toBe(once);
  });

  it("updates the block in place (new key, Anthropic vars) without commenting it", () => {
    const once = applyRoutyVars(original, vars, D).text;
    const KEY2 = KEY.replace("01", "99");
    const twice = applyRoutyVars(once, { ...vars, OPENAI_API_KEY: KEY2, ANTHROPIC_BASE_URL: "http://127.0.0.1:4000", ANTHROPIC_API_KEY: KEY2 }, D);
    expect(twice.written).toEqual(["OPENAI_BASE_URL", "OPENAI_API_KEY", "ANTHROPIC_BASE_URL", "ANTHROPIC_API_KEY"]);
    expect(twice.text).not.toContain(KEY);
    expect(twice.text.match(/# routy: was/g)).toHaveLength(2);
    expect(ejectRoutyVars(twice.text).text).toBe(original);
  });

  it("preserves CRLF and a missing final newline; eject restores exactly", () => {
    for (const src of [original.replaceAll("\n", "\r\n"), "A=1\r\nOPENAI_API_KEY=sk-x", "OPENAI_API_KEY=sk-x", ""]) {
      const { text } = applyRoutyVars(src, vars, D);
      if (src.includes("\r\n")) expect(text.replaceAll("\r\n", "")).not.toContain("\n");
      expect(ejectRoutyVars(text).text).toBe(src);
    }
  });

  it("eject on a file Routy never touched changes nothing", () => {
    expect(ejectRoutyVars(original)).toEqual({ text: original, changed: false, restored: 0 });
  });

  it("reads values like dotenv", () => {
    expect(unquote(` "a b" # c`)).toBe("a b");
    expect(unquote(`'x'`)).toBe("x");
    expect(unquote(`plain # comment`)).toBe("plain");
    expect(readVars("# A=1\nexport B = 2\nB=3\n")).toEqual(new Map([["B", "3"]]));
  });
});
