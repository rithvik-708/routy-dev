import { usage } from "./context";

/** Flags that take a value; everything else is a boolean switch. */
const VALUE_FLAGS = new Set([
  "app-url",
  "api-url",
  "wait",
  "project",
  "new-project",
  "env",
  "env-file",
  "provider-key-env",
  "model",
  "from-env",
  "scope",
  "name",
  "write-env",
]);
const BOOL_FLAGS = new Set(["json", "help", "version", "yes", "no-wait", "no-browser", "new-key", "no-scan", "fix"]);

export interface Parsed {
  positionals: string[];
  flags: Record<string, string | true>;
}

export function parseArgs(argv: string[]): Parsed {
  const positionals: string[] = [];
  const flags: Record<string, string | true> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "--") {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (a === "-h") {
      flags.help = true;
      continue;
    }
    if (a === "-v") {
      flags.version = true;
      continue;
    }
    if (!a.startsWith("--")) {
      positionals.push(a);
      continue;
    }
    const eq = a.indexOf("=");
    const name = a.slice(2, eq === -1 ? undefined : eq);
    if (VALUE_FLAGS.has(name)) {
      const value = eq === -1 ? argv[++i] : a.slice(eq + 1);
      if (value === undefined || (eq === -1 && value.startsWith("--"))) throw usage(`--${name} needs a value.`);
      flags[name] = value;
    } else if (BOOL_FLAGS.has(name)) {
      if (eq !== -1) throw usage(`--${name} doesn't take a value.`);
      flags[name] = true;
    } else {
      throw usage(`Unknown option --${name}. See routy --help.`);
    }
  }
  return { positionals, flags };
}

export const str = (p: Parsed, name: string): string | undefined => {
  const v = p.flags[name];
  return typeof v === "string" ? v : undefined;
};
export const bool = (p: Parsed, name: string): boolean => p.flags[name] === true;
