/** Where a signed-in user goes when no (valid) `next` is given. */
export const DEFAULT_AFTER_LOGIN = "/projects";

const PROBE_ORIGIN = "http://routy.invalid";

/**
 * Returns `next` if it is a same-origin path ("/projects?x=1"), else null. Rejects absolute
 * URLs, protocol-relative ("//evil.com") and backslash tricks ("/\\evil.com"), and anything
 * with control characters.
 */
export function safeNextPath(next: string | null | undefined): string | null {
  if (!next || next.length > 2048) return null;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return null;
  // Control characters and whitespace (incl. tab/newline, which URL parsing strips).
  if (/[\u0000-\u0020\u007f\\]/.test(next)) return null;
  let url: URL;
  try {
    url = new URL(next, PROBE_ORIGIN);
  } catch {
    return null;
  }
  if (url.origin !== PROBE_ORIGIN) return null;
  // Never bounce back into the auth flow.
  if (url.pathname === "/login" || url.pathname.startsWith("/auth/")) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}
