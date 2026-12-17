import { rmSync } from "node:fs";
import { bool } from "../args";
import type { Ctx } from "../common";
import { CliError, confirm, EXIT, usage } from "../context";
import { ejectRoutyVars } from "../envfile";

/** Restores the env file's `# routy: was …` lines and removes Routy's block (2.12.4). */
export async function ejectCmd(ctx: Ctx) {
  const file = ctx.envFile();
  const text = ctx.readText(file);
  if (text === null) throw new CliError("env_file_missing", `${ctx.rel(file)} doesn't exist.`, EXIT.ERROR);
  const r = ejectRoutyVars(text);
  if (!r.changed) {
    ctx.out.result({ env_file: ctx.rel(file), changed: false, lines_restored: 0 }, `Nothing to undo in ${ctx.rel(file)}.`);
    return;
  }
  if (!bool(ctx.p, "yes")) {
    if (!ctx.interactive) throw usage("Pass --yes to eject without asking.");
    if (!(await confirm(ctx.io, `Remove Routy's lines from ${ctx.rel(file)} and restore the ${r.restored} line(s) it replaced?`, true))) {
      throw new CliError("cancelled", "Cancelled.", EXIT.ERROR);
    }
  }
  // A file that held only Routy's block was created by `init`: remove it.
  if (r.text === "") rmSync(file);
  else ctx.writeText(file, r.text);
  ctx.out.result(
    { env_file: ctx.rel(file), changed: true, lines_restored: r.restored, file_removed: r.text === "" },
    `Removed Routy's lines from ${ctx.rel(file)}${r.restored ? ` and restored ${r.restored} line(s)` : ""}. Your Routy keys still work until you revoke them (routy keys revoke).`,
  );
}
