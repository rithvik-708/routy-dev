export type Lang = "bash" | "ts" | "env" | "json" | "http";

export type TokenType =
  | "plain"
  | "keyword"
  | "string"
  | "number"
  | "comment"
  | "fn"
  | "prop"
  | "punct"
  | "command"
  | "flag"
  | "key";

export interface Token {
  type: TokenType;
  value: string;
}

const TS_KEYWORDS = new Set([
  "import", "from", "const", "let", "await", "new", "export", "default", "return",
  "async", "function", "true", "false", "null", "process",
]);

const BASH_COMMANDS = new Set(["git", "cd", "pnpm", "cp", "npm", "docker", "curl"]);

/** Splits a line into tokens with a minimal, predictable lexer per language. */
function lexLine(line: string, lang: Lang): Token[] {
  const out: Token[] = [];
  const push = (type: TokenType, value: string) => {
    if (!value) return;
    const last = out[out.length - 1];
    if (last && last.type === type) last.value += value;
    else out.push({ type, value });
  };

  if (lang === "env") {
    if (line.trim().startsWith("#")) return [{ type: "comment", value: line }];
    const eq = line.indexOf("=");
    if (eq === -1) return [{ type: "plain", value: line }];
    return [
      { type: "key", value: line.slice(0, eq) },
      { type: "punct", value: "=" },
      { type: "string", value: line.slice(eq + 1) },
    ];
  }

  if (lang === "http") {
    const colon = line.indexOf(":");
    if (colon === -1) return [{ type: "plain", value: line }];
    return [
      { type: "key", value: line.slice(0, colon) },
      { type: "punct", value: ":" },
      { type: "string", value: line.slice(colon + 1) },
    ];
  }

  if (lang === "bash" && line.trim().startsWith("#")) return [{ type: "comment", value: line }];
  if (lang === "ts" && line.trim().startsWith("//")) return [{ type: "comment", value: line }];

  const re = /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_$][\w$.-]*)|(\s+)|(.)/g;
  let m: RegExpExecArray | null;
  let wordIndex = 0;
  while ((m = re.exec(line))) {
    const [tok, str, num, word, ws] = m;
    if (str) {
      push("string", tok);
    } else if (num) {
      push("number", tok);
    } else if (word) {
      const next = line.slice(re.lastIndex).trimStart();
      if (lang === "bash") {
        if (wordIndex === 0 && BASH_COMMANDS.has(word)) push("command", word);
        else if (word.startsWith("-")) push("flag", word);
        else push("plain", word);
        wordIndex++;
      } else if (lang === "json") {
        push("plain", word === "true" || word === "false" || word === "null" ? word : word);
      } else if (TS_KEYWORDS.has(word)) {
        push("keyword", word);
      } else if (next.startsWith("(")) {
        push("fn", word);
      } else if (next.startsWith(":") && !next.startsWith("::")) {
        push("prop", word);
      } else {
        push("plain", word);
      }
    } else if (ws) {
      push("plain", ws);
    } else {
      push("punct", tok);
    }
  }

  // JSON: keys are strings followed by a colon.
  if (lang === "json") {
    for (let i = 0; i < out.length; i++) {
      if (out[i].type === "string" && out[i + 1]?.value.trimStart().startsWith(":")) out[i].type = "key";
    }
  }
  return out;
}

export function highlight(code: string, lang: Lang): Token[][] {
  return code.split("\n").map((line) => lexLine(line, lang));
}

export const TOKEN_CLASS: Record<TokenType, string> = {
  plain: "text-paper/90",
  keyword: "text-sage",
  string: "text-sage-light",
  number: "text-amber",
  comment: "text-muted/80 italic",
  fn: "text-[#9fd3c7]",
  prop: "text-[#a9c4bb]",
  punct: "text-muted",
  command: "text-sage",
  flag: "text-[#9fd3c7]",
  key: "text-[#9fd3c7]",
};
