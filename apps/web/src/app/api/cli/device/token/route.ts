import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { readJson } from "@/server/cli-api";
import { pollDevice } from "@/server/cli-auth";

/** POST /api/cli/device/token `{device_code}` (2.12.2): RFC 8628-style errors. */
export async function POST(request: Request) {
  const body = (await readJson(request)) ?? {};
  const r = await pollDevice(getDb(), body.device_code);
  const headers = { "cache-control": "no-store" };
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400, headers });
  return NextResponse.json(
    { access_token: r.access_token, token_type: r.token_type, expires_in: r.expires_in, user: r.user },
    { headers },
  );
}
