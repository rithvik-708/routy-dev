import { str } from "../args";
import type { Ctx } from "../common";
import { CliError, EXIT, usage } from "../context";
import { readVars } from "../envfile";
import { apiError, request } from "../http";

/** Base URL and Routy key from the env file (`init` wrote them). */
export function routyEnv(ctx: Ctx): { file: string; base: string; key: string } {
  const file = ctx.envFile();
  const text = ctx.readText(file);
  if (text === null) throw new CliError("env_file_missing", `${ctx.rel(file)} doesn't exist. Run \`routy init\` first.`, EXIT.ERROR);
  const vars = readVars(text);
  const base = vars.get("OPENAI_BASE_URL");
  const key = vars.get("OPENAI_API_KEY");
  if (!base || !key || !key.startsWith("rty_")) {
    throw new CliError("not_set_up", `${ctx.rel(file)} has no Routy OPENAI_BASE_URL / OPENAI_API_KEY. Run \`routy init\` first.`, EXIT.ERROR);
  }
  return { file, base: base.replace(/\/$/, ""), key };
}

export async function listModels(ctx: Ctx, base: string, key: string) {
  const r = await request<{ data?: { id: string }[] }>(ctx.io, `${base}/models`, { token: key });
  return r;
}

function httpError(status: number, body: unknown, what: string): CliError {
  const e = apiError(body);
  const msg = e ? `${what} failed: ${status} ${e.code}: ${e.message}` : `${what} failed with status ${status}.`;
  return new CliError(e?.code ?? `http_${status}`, msg, status >= 500 ? EXIT.SERVER : EXIT.ERROR);
}

export async function testCmd(ctx: Ctx) {
  const { base, key } = routyEnv(ctx);
  let model = str(ctx.p, "model");
  if (!model) {
    const r = await listModels(ctx, base, key);
    if (r.status !== 200) throw httpError(r.status, r.body, "Listing models");
    model = (r.body.data ?? []).map((m) => m.id).find((id) => id !== "auto");
    if (!model) throw usage("This project only has custom providers. Pass --model <slug>/<model>.");
  }
  ctx.out.warn("routy: sending one tiny chat completion; your provider bills it (a few tokens).");
  const r = await request<unknown>(ctx.io, `${base}/chat/completions`, {
    token: key,
    body: { model, messages: [{ role: "user", content: "Reply with OK" }], max_tokens: 5 },
    timeoutMs: 60_000,
  });
  if (r.status < 200 || r.status >= 300) throw httpError(r.status, r.body, "The test request");
  const h = (n: string) => r.headers.get(n);
  const result = {
    status: r.status,
    model,
    x_routy_model: h("x-routy-model"),
    x_routy_environment: h("x-routy-environment"),
    x_routy_limit: h("x-routy-limit"),
    latency_ms: r.ms,
  };
  ctx.out.result(
    result,
    [
      `Status: ${r.status}`,
      `x-routy-model: ${result.x_routy_model ?? "(none)"}`,
      `x-routy-environment: ${result.x_routy_environment ?? "(none)"}`,
      `x-routy-limit: ${result.x_routy_limit ?? "(none)"}`,
      `Latency: ${r.ms} ms`,
    ].join("\n"),
  );
}
