import { ENVIRONMENTS } from "@routy/shared";
import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ProjectUsageLine } from "@/components/app/ProjectUsageLine";
import { Button } from "@/components/ui/Button";
import { getDb } from "@/db/client";
import { parseUsdInr } from "@/lib/format";
import { requirePageAccess } from "@/server/access";
import { listOrgProjects } from "@/server/projects";

export const metadata: Metadata = { title: "Projects" };

const MODE_LABEL = { shadow: "Shadow", auto: "Routing", passthrough: "Passthrough" } as const;

export default async function ProjectsPage() {
  const access = await requirePageAccess({ role: "member" }, "/projects");
  const projects = await listOrgProjects(getDb(), access.org.id);
  if (projects.length === 0) redirect("/onboarding");
  const usdInr = parseUsdInr(process.env.ROUTY_USD_INR);

  return (
    <div className="mx-auto w-full max-w-5xl px-5 py-10 sm:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Projects</h1>
          <p className="mt-1 text-sm text-muted">{access.org.name}</p>
        </div>
        {/* The plan's project limit is checked on the onboarding page (DB-3). */}
        <Button asChild variant="primary" size="sm">
          <Link href="/onboarding">
            <Plus /> New project
          </Link>
        </Button>
      </div>
      <ul className="mt-8 grid gap-4 sm:grid-cols-2">
        {projects.map((p) => (
          <li key={p.id}>
            <Link
              href={`/p/${p.slug}`}
              className="block rounded-lg border border-line bg-panel p-5 transition-colors hover:border-sage/40"
            >
              <div className="font-heading text-lg font-semibold">{p.name}</div>
              <div className="font-mono text-xs text-muted">{p.slug}</div>
              <div className="mt-4">
                <ProjectUsageLine projectId={p.id} usdInr={usdInr} />
              </div>
              <dl className="mt-4 grid grid-cols-3 gap-2 text-xs">
                {ENVIRONMENTS.map((env) => (
                  <div key={env}>
                    <dt className="capitalize text-muted">{env}</dt>
                    <dd className="mt-0.5 text-paper">{p.modes[env] ? MODE_LABEL[p.modes[env]] : "–"}</dd>
                  </div>
                ))}
              </dl>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
