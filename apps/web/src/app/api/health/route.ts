/** Cloud Run health check (2.4). No database call. Not /healthz: Cloud Run reserves paths ending in z. */
export function GET() {
  return Response.json({ status: "ok" });
}
