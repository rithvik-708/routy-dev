import { getDb } from "@/db/client";
import { origins } from "@/lib/origins";
import { cliError, cliJson, clientIp, readJson } from "@/server/cli-api";
import { startDevice } from "@/server/cli-auth";
import { limits } from "@/server/rate-limit";

/** POST /api/cli/device/start `{client_name}` (2.12.2). 10 per minute per IP. */
export async function POST(request: Request) {
  const ip = clientIp(request);
  if (!limits.deviceStart.hit(ip ?? "unknown")) return cliError(429, "rate_limited", "Too many login attempts. Wait a minute and try again.");
  const body = (await readJson(request)) ?? {};
  return cliJson(await startDevice(getDb(), { clientName: String(body.client_name ?? ""), ip, appOrigin: origins().appOrigin }));
}
