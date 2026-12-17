import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { DAY_RE, apiError, gatewayResponse, withAccess } from "@/server/api";
import { dismissalsFor } from "@/server/dismissals";
import { gateway } from "@/server/gateway";

/** C12 #3: one UTC day of usage (default today), plus this user's dismissed limit pop-ups (2.9). */
export async function GET(request: Request, ctx: RouteContext<"/api/projects/[id]/usage">) {
  const { id } = await ctx.params;
  return withAccess({ projectId: id, role: "member" }, async ({ project, user }) => {
    const day = new URL(request.url).searchParams.get("day") ?? undefined;
    if (day !== undefined && (!DAY_RE.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`)))) {
      return apiError(400, "bad_request", "day must be YYYY-MM-DD.");
    }
    const r = await gateway().usage(project!.id, day);
    if (!r.ok) return gatewayResponse(r);
    const dismissed = await dismissalsFor(getDb(), user.id, project!.id, r.data.day);
    return NextResponse.json({ ...r.data, dismissed }, { headers: { "cache-control": "private, no-store" } });
  });
}
