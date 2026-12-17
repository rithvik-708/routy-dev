import type { Metadata } from "next";
import { Suspense } from "react";
import { RequestsPanel } from "@/components/app/RequestsPanel";
import { getDb } from "@/db/client";
import { parseUsdInr } from "@/lib/format";
import { requirePageAccess } from "@/server/access";
import { projectEnvironments } from "@/server/projects-service";

export const metadata: Metadata = { title: "Requests" };

export default async function RequestsPage({ params }: PageProps<"/p/[slug]/requests">) {
  const { slug } = await params;
  const access = await requirePageAccess({ projectSlug: slug, role: "member" }, `/p/${slug}/requests`);
  const project = access.project!;
  const envs = await projectEnvironments(getDb(), project.id);

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6 px-5 py-8 sm:px-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Requests</h1>
        <p className="mt-1 text-sm text-muted">Routy never stores prompts or answers. This is metadata only.</p>
        <p className="text-sm text-muted">Free keeps 7 days, Pro 90.</p>
      </div>
      <Suspense>
        <RequestsPanel
          projectId={project.id}
          usdInr={parseUsdInr(process.env.ROUTY_USD_INR)}
          environmentIds={Object.fromEntries(envs.map((e) => [e.name, e.id]))}
        />
      </Suspense>
    </div>
  );
}
