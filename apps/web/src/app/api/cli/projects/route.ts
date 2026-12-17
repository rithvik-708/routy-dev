import { getDb } from "@/db/client";
import { cliError, cliJson, readJson, withCli } from "@/server/cli-api";
import { listCredentials } from "@/server/credentials-service";
import { listOrgProjects } from "@/server/projects";
import { createProject, projectEnvironments } from "@/server/projects-service";

/** GET /api/cli/projects (2.12.3): projects with environments and providers (no key material but last4). */
export async function GET(request: Request) {
  return withCli(request, { role: "member" }, async ({ org }) => {
    const db = getDb();
    const projects = await listOrgProjects(db, org.id);
    const out = await Promise.all(
      projects.map(async (p) => {
        const [envs, creds] = await Promise.all([projectEnvironments(db, p.id), listCredentials(db, p.id)]);
        return {
          id: p.id,
          slug: p.slug,
          name: p.name,
          environments: envs.map((e) => ({ id: e.id, name: e.name, mode: e.mode })),
          providers: creds.map((c) => ({ slug: c.slug, provider: c.provider, scope: c.environment ?? "all", last4: c.last4, status: c.status })),
        };
      }),
    );
    return cliJson({ projects: out });
  });
}

/** POST /api/cli/projects `{name}`: same plan check as the dashboard; over it → plan_project_limit. */
export async function POST(request: Request) {
  return withCli(request, { role: "admin" }, async ({ org, principal }) => {
    const body = await readJson(request);
    if (typeof body?.name !== "string") return cliError(400, "bad_request", "Send {name}.");
    const db = getDb();
    const p = await createProject(db, { orgId: org.id, userId: principal.userId, name: body.name, actor: "cli" });
    const envs = await projectEnvironments(db, p.id);
    return cliJson(
      { id: p.id, slug: p.slug, name: body.name.trim(), environments: envs.map((e) => ({ id: e.id, name: e.name, mode: e.mode })), providers: [] },
      201,
    );
  });
}
