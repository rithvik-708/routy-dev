import { spawn, spawnSync } from "node:child_process";
import { homedir, hostname } from "node:os";
import { createInterface } from "node:readline";
import type { Io } from "./context";
import { main } from "./main";

function openBrowser(url: string): boolean {
  const [cmd, args] =
    process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["rundll32", ["url.dll,FileProtocolHandler", url]] : ["xdg-open", [url]];
  try {
    const child = spawn(cmd, args, { stdio: "ignore", detached: true });
    child.on("error", () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}

const io: Io = {
  argv: process.argv.slice(2),
  env: process.env,
  cwd: process.cwd(),
  platform: process.platform,
  homedir: homedir(),
  hostname: hostname(),
  stdout: (s) => process.stdout.write(s),
  stderr: (s) => process.stderr.write(s),
  stdinIsTTY: !!process.stdin.isTTY,
  stdoutIsTTY: !!process.stdout.isTTY,
  fetch: globalThis.fetch,
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  now: () => new Date(),
  openBrowser,
  ask: (question) =>
    new Promise((resolve) => {
      const rl = createInterface({ input: process.stdin, output: process.stderr });
      rl.question(question, (a) => {
        rl.close();
        resolve(a);
      });
    }),
  run: (cmd, args, cwd) => {
    const r = spawnSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 15_000 });
    return { code: r.error ? -1 : (r.status ?? -1), stdout: r.stdout ?? "" };
  },
};

main(io).then((code) => {
  process.exitCode = code;
});
