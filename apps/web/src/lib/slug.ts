/** Project slugs (2.5.1). Shared by the server and the onboarding form. */

export const PROJECT_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** "My App!" → "my-app": lowercase [a-z0-9-], at most 40, starting with a letter or digit (2.5.1). */
export function slugify(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  return slug || "project";
}
