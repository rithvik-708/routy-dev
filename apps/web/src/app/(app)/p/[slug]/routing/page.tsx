import { isEnvironmentName } from "@routy/shared";
import type { Metadata } from "next";
import { RoutingForm } from "@/components/app/RoutingForm";
import { getDb } from "@/db/client";
import { routingAvailability } from "@/lib/routing";
import { requirePageAccess } from "@/server/access";
import { gateway } from "@/server/gateway";
import { effectivePlan } from "@/server/projects-service";
import { listEnvironmentSettings } from "@/server/settings-service";

export const metadata: Metadata = { title: "Routing" };

/** Routing (2.5.6), per environment: the switcher's `?env=` picks it (default production). */
export default async function RoutingPage({ params, searchParams }: PageProps<"/p/[slug]/routing">) {
  const { slug } = await params;
  const { env } = await searchParams;
  const access = await requirePageAccess({ projectSlug: slug, role: "member" }, `/p/${slug}/routing`);
  const project = access.project!;
  const db = getDb();
  const name = typeof env === "string" && isEnvironmentName(env) ? env : "production";
  const [plan, envs, caps] = await Promise.all([effectivePlan(db, access.org.id), listEnvironmentSettings(db, project.id), gateway().capabilities()]);
  const environment = envs.find((e) => e.name === name);

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-6 px-5 py-8 sm:px-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Routing</h1>
        <p className="mt-1 text-sm text-muted">
          Settings for <span className="font-medium capitalize text-paper">{name}</span>. Use the switcher above for another environment.
        </p>
      </div>
      {environment ? (
        <RoutingForm
          key={`${environment.id}:${environment.updatedAt}`}
          projectId={project.id}
          environment={environment}
          plan={plan}
          routing={routingAvailability(plan, caps.ok ? caps.data.modes : null)}
          canEdit={access.role !== "member"}
        />
      ) : (
        <p className="text-muted">This project has no {name} environment.</p>
      )}
    </div>
  );
}
