/**
 * CSRF rule for state-changing route handlers (2.6): only `application/json` bodies, and the
 * `Origin` header must be exactly APP_ORIGIN. Server actions use Next's own origin check.
 * Returns null when the request is allowed, else the reason.
 */
export function mutationRejection(headers: Headers, appOrigin: string): string | null {
  const type = headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (type !== "application/json") return "Send the body as application/json.";
  const origin = headers.get("origin");
  if (!origin || origin !== appOrigin) return "Cross-origin requests are not allowed.";
  return null;
}
