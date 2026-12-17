import { bool, parseArgs } from "./args";
import { Ctx } from "./common";
import { loginCmd, logoutCmd, whoamiCmd } from "./commands/account";
import { ejectCmd } from "./commands/eject";
import { initCmd } from "./commands/init";
import { keysCmd } from "./commands/keys";
import { openCmd, providersCmd, statusCmd } from "./commands/project";
import { testCmd } from "./commands/test";
import { CliError, EXIT, Out, type Io } from "./context";
import { VERSION } from "./http";

const COMMON = `Options for every command:
  --json            One JSON object on stdout (progress on stderr)
  --wait <s>        Wait at most this long for you (default 120 on a terminal, 30 otherwise); then exit 7
  --app-url <url>   Use another Routy dashboard (also ROUTY_APP_URL)
  --api-url <url>   Use another Routy API origin (also ROUTY_API_URL)
  --help, --version`;

const HELP: Record<string, string> = {
  "": `routy ${VERSION}: set up Routy in your repository.

Usage: routy <command> [options]

Commands:
  init        Log in, pick a project, write the env vars, scan the code, test
  login       Approve this computer in your browser (--no-wait: print the link and exit 7)
  logout      Log out and revoke this computer's token
  whoami      Show who you're logged in as
  test        Send one tiny request through Routy with the env file's key
  status      Show an environment's mode and today's usage
  providers   list | add <provider> --from-env <VAR> [--scope <env>]
  keys        list | create --env <env> [--name <n>] [--write-env <file>] | revoke <id-or-prefix>
  eject       Undo init's env-file changes
  open        Open the project in the dashboard

Exit codes: 0 ok, 1 error, 2 bad usage, 3 not logged in, 4 denied or expired,
5 network, 6 server, 7 waiting on you (do what it says, then run the same command again).

${COMMON}`,
  init: `Usage: routy init [--project <slug> | --new-project <name>] [--env development|staging|production]
                  [--env-file <path>] [--provider-key-env <VAR>] [--new-key] [--yes]
                  [--no-scan] [--fix] [--no-browser] [--wait <s>] [--json]

Logs in, picks the project, makes sure it has a provider key (read from the env file only),
creates or reuses a Routy key, writes OPENAI_BASE_URL and OPENAI_API_KEY to the env file
(.env.local if it exists, else .env), scans your code for SDK clients, and tests the key.
Never prints a key: --json reports only key_prefix.

  --fix   Change literal base URLs in code to read the env var (nothing else is changed)

${COMMON}`,
  login: `Usage: routy login [--no-wait] [--wait <s>] [--no-browser]\n\nPrints a link and a code; approve it in your browser.\n  --no-wait   Print the link, save the pending login and exit 7; run again after approving\n\n${COMMON}`,
  logout: `Usage: routy logout\n\nRevokes this computer's token and deletes it.\n\n${COMMON}`,
  whoami: `Usage: routy whoami\n\n${COMMON}`,
  test: `Usage: routy test [--model <id>] [--env-file <path>]\n\nSends one tiny chat completion ("Reply with OK", 5 tokens) with the env file's Routy key\nand prints x-routy-model, x-routy-environment, x-routy-limit and the latency.\nThis is one real (tiny) provider call.\n\n${COMMON}`,
  status: `Usage: routy status [--project <slug>] [--env <env>]\n\n${COMMON}`,
  providers: `Usage: routy providers list [--project <slug>]\n       routy providers add <provider> --from-env <VAR> [--scope all|<env>] [--env-file <path>] [--yes]\n\nProviders: openai, anthropic, google, groq, deepinfra, together, openrouter, nvidia-nim.\nThe key is read from the env file, never typed. --yes saves it even if the provider can't be reached.\n\n${COMMON}`,
  keys: `Usage: routy keys list [--project <slug>]\n       routy keys create --env <env> [--name <n>] [--write-env <file>]\n       routy keys revoke <id-or-prefix> [--yes]\n\ncreate prints the key only on a terminal; otherwise pass --write-env.\n\n${COMMON}`,
  eject: `Usage: routy eject [--env-file <path>] [--yes]\n\nRemoves Routy's lines from the env file and restores the ones init commented out.\n\n${COMMON}`,
  open: `Usage: routy open [--project <slug>] [--no-browser]\n\n${COMMON}`,
};

const COMMANDS: Record<string, (ctx: Ctx) => Promise<void>> = {
  init: initCmd,
  login: loginCmd,
  logout: logoutCmd,
  whoami: whoamiCmd,
  test: testCmd,
  status: statusCmd,
  providers: providersCmd,
  keys: keysCmd,
  eject: ejectCmd,
  open: openCmd,
};

/** Runs one command and returns its exit code (2.12.1). */
export async function main(io: Io): Promise<number> {
  const json = io.argv.includes("--json");
  const out = new Out(io, json);
  try {
    const p = parseArgs(io.argv);
    const cmd = p.positionals[0] ?? "";
    if (bool(p, "version")) {
      out.result({ version: VERSION }, VERSION);
      return EXIT.OK;
    }
    if (bool(p, "help") || cmd === "" || cmd === "help") {
      const topic = cmd === "help" ? (p.positionals[1] ?? "") : cmd;
      const text = HELP[topic];
      if (text === undefined) throw new CliError("usage", `Unknown command "${topic}". See routy --help.`, EXIT.USAGE);
      out.result({ help: text }, text);
      return EXIT.OK;
    }
    const run = COMMANDS[cmd];
    if (!run) throw new CliError("usage", `Unknown command "${cmd}". See routy --help.`, EXIT.USAGE);
    await run(new Ctx(io, out, p));
    return EXIT.OK;
  } catch (e) {
    const err = e instanceof CliError ? e : new CliError("internal_error", `Unexpected error: ${e instanceof Error ? e.message : String(e)}`, EXIT.ERROR);
    out.error(err);
    return err.exitCode;
  }
}
