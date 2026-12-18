import { getDb } from "@/db/client";
import { appOrigin } from "@/lib/supabase/config";
import { emailConfig, resendMailer } from "@/server/email";
import { cronSecretMatches, runDailyMaintenance } from "@/server/maintenance";

export const dynamic = "force-dynamic";

/** Daily maintenance (2.11). Cloud Scheduler sends `x-cron-secret: {CRON_SECRET}`. */
export async function POST(request: Request) {
  if (!cronSecretMatches(request.headers.get("x-cron-secret"), process.env.CRON_SECRET)) {
    return Response.json({ error: { code: "unauthorized", message: "Bad or missing cron secret." } }, { status: 401 });
  }
  const started = Date.now();
  try {
    const email = emailConfig(process.env);
    const result = await runDailyMaintenance(getDb(), { mailer: email ? resendMailer(email) : null, appOrigin: appOrigin() });
    console.info(`cron daily: ${JSON.stringify(result)} in ${Date.now() - started} ms`);
    return Response.json({ ok: true, ...result });
  } catch (e) {
    console.error("cron daily failed:", e instanceof Error ? e.message : e);
    return Response.json({ error: { code: "internal", message: "Daily maintenance failed." } }, { status: 500 });
  }
}
