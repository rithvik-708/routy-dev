import { dailyLimitFor } from "@routy/shared";
import type { Metadata } from "next";
import { DeleteProjectButton, RenameProjectForm } from "@/components/app/ProjectSettings";
import { getDb } from "@/db/client";
import { formatCount } from "@/lib/format";
import { PLAN_LABEL } from "@/lib/routing";
import { requirePageAccess } from "@/server/access";
import { effectivePlan } from "@/server/projects-service";

export const metadata: Metadata = { title: "Settings" };

/** Project settings (2.5.8): rename, the daily limit (read-only) and, for owners, delete. */
export default async function SettingsPage({ params }: PageProps<"/p/[slug]/settings">) {
  const { slug } = await params;
  const access = await requirePageAccess({ projectSlug: slug, role: "member" }, `/p/${slug}/settings`);
  const project = access.project!;
  const plan = await effectivePlan(getDb(), access.org.id);
  const limit = dailyLimitFor(plan, project.dailyRequestLimit);

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-10 px-5 py-8 sm:px-8">
      <h1 className="text-2xl font-bold tracking-tight">Settings</h1>

      <section aria-labelledby="general" className="grid gap-4">
        <h2 id="general" className="text-base font-semibold">
          General
        </h2>
        <RenameProjectForm key={project.name} projectId={project.id} name={project.name} canEdit={access.role !== "member"} />
        <p className="text-sm text-muted">
          Slug: <code className="font-mono text-paper">{project.slug}</code> (can&apos;t be changed)
        </p>
      </section>

      <section aria-labelledby="limit" className="grid gap-2">
        <h2 id="limit" className="text-base font-semibold">
          Daily request limit
        </h2>
        <p>{limit === null ? "No daily limit" : `${formatCount(limit)}/day on ${PLAN_LABEL[plan]}`}</p>
      </section>

      {access.role === "owner" && (
        <section aria-labelledby="danger" className="grid gap-3 rounded-lg border border-danger/40 p-5">
          <h2 id="danger" className="text-base font-semibold text-danger">
            Delete project
          </h2>
          <p className="text-sm text-muted">Revokes all its keys, disables its provider keys and deletes its usage history.</p>
          <DeleteProjectButton projectId={project.id} slug={project.slug} />
        </section>
      )}
    </div>
  );
}
