/** Shared runtime for every command: I/O, environment and exit codes (2.12.1). Injected so tests run in-process. */

export const EXIT = { OK: 0, ERROR: 1, USAGE: 2, AUTH: 3, DENIED: 4, NETWORK: 5, SERVER: 6, WAITING: 7 } as const;
export type ExitCode = (typeof EXIT)[keyof typeof EXIT];

export class CliError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly exitCode: ExitCode = EXIT.ERROR,
  ) {
    super(message);
  }
}

export const usage = (message: string) => new CliError("usage", message, EXIT.USAGE);

export interface Io {
  argv: string[];
  env: Record<string, string | undefined>;
  cwd: string;
  platform: NodeJS.Platform;
  homedir: string;
  hostname: string;
  stdout: (s: string) => void;
  stderr: (s: string) => void;
  stdinIsTTY: boolean;
  stdoutIsTTY: boolean;
  fetch: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  now: () => Date;
  /** Opens a URL in the browser; returns false if it couldn't. */
  openBrowser: (url: string) => boolean;
  /** Asks a question on the terminal and returns the answer (only called when stdin is a TTY). */
  ask: (question: string) => Promise<string>;
  /** Runs a program without a shell; never throws. code -1 = couldn't start it. */
  run: (cmd: string, args: string[], cwd: string) => { code: number; stdout: string };
}

/** Yes/no on a TTY; Enter takes the default. */
export async function confirm(io: Io, question: string, defaultYes: boolean): Promise<boolean> {
  const a = (await io.ask(`${question} ${defaultYes ? "[Y/n]" : "[y/N]"} `)).trim().toLowerCase();
  if (!a) return defaultYes;
  return a === "y" || a === "yes";
}

/** Output: human text by default; with --json, progress goes to stderr and stdout gets one JSON object. */
export class Out {
  constructor(
    private readonly io: Io,
    readonly json: boolean,
  ) {}
  /** Progress and instructions. */
  info(text: string) {
    (this.json ? this.io.stderr : this.io.stdout)(`${text}\n`);
  }
  warn(text: string) {
    this.io.stderr(`${text}\n`);
  }
  /** The command's result: JSON on stdout with --json, else the human text. */
  result(data: unknown, human?: string) {
    if (this.json) this.io.stdout(`${JSON.stringify(data)}\n`);
    else if (human) this.io.stdout(`${human}\n`);
  }
  error(e: CliError) {
    if (this.json) this.io.stdout(`${JSON.stringify({ error: { code: e.code, message: e.message }, exit_code: e.exitCode })}\n`);
    else this.io.stderr(`routy: ${e.message}\n`);
  }
}

/** Never more than this many seconds of waiting (2.12.1): 120 on a terminal, 30 for agents and scripts. */
export function waitSeconds(flag: string | undefined, json: boolean, io: Io): number {
  if (flag !== undefined) {
    const n = Number(flag);
    if (!Number.isInteger(n) || n < 0 || n > 3600) throw usage("--wait takes a number of seconds (0–3600).");
    return n;
  }
  return json || !io.stdoutIsTTY ? 30 : 120;
}

/** "1.2.3" ≥ "1.2.0"? Pre-release suffixes are ignored. */
export function versionAtLeast(version: string, min: string): boolean {
  const parse = (v: string) => v.split("-")[0]!.split(".").map((n) => Number(n) || 0);
  const a = parse(version);
  const b = parse(min);
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return true;
}
