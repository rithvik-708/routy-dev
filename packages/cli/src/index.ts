// Stub. DB-6 implements login, init, test, status, providers, keys, eject and open.
declare const __VERSION__: string | undefined;

const version = typeof __VERSION__ === "string" ? __VERSION__ : "0.0.0";
const help = `routy ${version}

Usage: routy <command> [options]

Commands arrive in a later release.

Options:
  --version  Print the version
  --help     Show this help`;

const args = process.argv.slice(2);
if (args.includes("--version")) {
  console.log(version);
} else if (args.length === 0 || args.includes("--help")) {
  console.log(help);
} else {
  console.error(`routy: unknown command "${args[0]}"\n\n${help}`);
  process.exitCode = 2;
}
