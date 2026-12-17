import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db/client";
import { DISMISS_KINDS } from "@/lib/notifications";
import { apiError, rejectCrossSite, withAccess } from "@/server/api";
import { dismiss, isDismissibleDay } from "@/server/dismissals";

const bodySchema = z.object({ kind: z.enum(DISMISS_KINDS), day: z.string() });

/** Dismiss a limit pop-up for the rest of the UTC day (2.9): upsert into notification_dismissals. */
export async function POST(request: Request, ctx: RouteContext<"/api/projects/[id]/notifications/dismiss">) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const { id } = await ctx.params;
  return withAccess({ projectId: id, role: "member" }, async ({ project, user }) => {
    const parsed = bodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return apiError(400, "bad_request", "Send {kind, day}.");
    if (!isDismissibleDay(parsed.data.day)) return apiError(400, "bad_request", "day must be today (UTC), as YYYY-MM-DD.");
    await dismiss(getDb(), user.id, project!.id, parsed.data.kind, parsed.data.day);
    return NextResponse.json({ ok: true }, { headers: { "cache-control": "private, no-store" } });
  });
}
