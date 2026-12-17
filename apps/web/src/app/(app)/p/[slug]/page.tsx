import type { Metadata } from "next";
import { Suspense } from "react";
import { OverviewPanel } from "@/components/app/OverviewPanel";
import { getDb } from "@/db/client";
import { parseUsdInr } from "@/lib/format";
import { requirePageAccess } from "@/server/access";
import { effectivePlan, projectEnvironments } from "@/server/projects-service";

export const metadata: Metadata = { title: "Overview" };

/** Overview (2.5.3). The data comes from the gateway in the browser; the page never waits on it. */
export default async function OverviewPage({ params }: PageProps<"/p/[slug]">) {
  const { slug } = await params;
  const access = await requirePageAccess({ projectSlug: slug, role: "member" }, `/p/${slug}`);
  const project = access.project!;
  const db = getDb();
  const [plan, envs] = await Promise.all([effectivePlan(db, access.org.id), projectEnvironments(db, project.id)]);

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6 px-5 py-8 sm:px-8">
      <h1 className="text-2xl font-bold tracking-tight">Overview</h1>
      <Suspense>
        <OverviewPanel
          projectId={project.id}
          slug={project.slug}
          plan={plan}
          usdInr={parseUsdInr(process.env.ROUTY_USD_INR)}
          environmentIds={Object.fromEntries(envs.map((e) => [e.name, e.id]))}
        />
      </Suspense>
    </div>
  );
}
