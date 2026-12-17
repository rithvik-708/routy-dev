import { isEnvironmentName } from "@routy/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { ProvidersPanel } from "@/components/app/ProvidersPanel";
import { Button } from "@/components/ui/Button";
import { getDb } from "@/db/client";
import { parseUsdInr } from "@/lib/format";
import { origins } from "@/lib/origins";
import { cn } from "@/lib/utils";
import { requirePageAccess } from "@/server/access";
import { listCredentials } from "@/server/credentials-service";
import { planLimitMessage, projectAllowance, projectEnvironments } from "@/server/projects-service";
import { CreateProjectForm } from "./CreateProjectForm";
import { FirstRequest } from "./FirstRequest";
import { KeyStep } from "./KeyStep";

export const metadata: Metadata = { title: "New project" };

const STEPS = ["Name your project", "Add a provider key", "Get your Routy key", "Send your first request"] as const;

function Progress({ step }: { step: number }) {
  return (
    <ol className="flex flex-wrap gap-x-6 gap-y-2 text-sm" aria-label="Progress">
      {STEPS.map((label, i) => {
        const n = i + 1;
        return (
          <li key={label} aria-current={n === step ? "step" : undefined} className={cn("flex items-center gap-2", n === step ? "text-paper" : "text-muted")}>
            <span
              className={cn(
                "grid size-6 place-items-center rounded-full border font-mono text-xs",
                n < step ? "border-sage bg-sage text-black" : n === step ? "border-sage text-sage" : "border-line-strong",
              )}
            >
              {n < step ? "✓" : n}
            </span>
            <span className="hidden sm:inline">{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Shell({ step, children }: { step: number; children: React.ReactNode }) {
  return (
    <div className="mx-auto grid w-full max-w-5xl gap-8 px-5 py-10 sm:px-8">
      <Progress step={step} />
      <div className="grid gap-6">
        <h1 className="text-2xl font-bold tracking-tight">
          {step}. {STEPS[step - 1]}
        </h1>
        {children}
      </div>
    </div>
  );
}

/** Onboarding (2.5.1): `?project={slug}&step=2..4`; no project = step 1 (also "New project"). */
export default async function OnboardingPage({ searchParams }: PageProps<"/onboarding">) {
  const sp = await searchParams;
  const slug = typeof sp.project === "string" ? sp.project : null;
  const db = getDb();

  if (!slug) {
    const access = await requirePageAccess({ role: "member" }, "/onboarding");
    const { limit, used } = await projectAllowance(db, access.org.id);
    return (
      <Shell step={1}>
        {limit !== null && used >= limit ? (
          <div className="grid max-w-md gap-4">
            <p>{planLimitMessage(limit)}</p>
            <div>
              <Button asChild variant="primary" size="sm">
                <Link href="/billing">Upgrade to Pro</Link>
              </Button>
            </div>
          </div>
        ) : (
          <CreateProjectForm />
        )}
      </Shell>
    );
  }

  const nextPath = `/onboarding?project=${encodeURIComponent(slug)}`;
  const access = await requirePageAccess({ projectSlug: slug, role: "member" }, nextPath);
  const project = access.project!;
  const step = sp.step === "3" ? 3 : sp.step === "4" ? 4 : 2;
  const stepHref = (n: number) => `${nextPath}&step=${n}`;
  const credentials = await listCredentials(db, project.id);
  const providers = credentials.filter((c) => c.status === "active").map(({ provider, slug }) => ({ provider, slug }));

  if (step === 2) {
    const canEdit = access.role !== "member";
    return (
      <Shell step={2}>
        <p className="max-w-2xl text-muted">Routy calls your provider with your own key. We encrypt it and never show it again.</p>
        {credentials.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-sage/40 bg-sage/5 p-4 text-sm">
            <span>
              {project.name} already has {credentials.length === 1 ? "a provider key" : `${credentials.length} provider keys`}:{" "}
              {credentials.map((c) => c.displayName).join(", ")}.
            </span>
            <Button asChild variant="primary" size="sm" className="ml-auto">
              <Link href={stepHref(3)}>Continue</Link>
            </Button>
          </div>
        )}
        <ProvidersPanel projectId={project.id} rows={credentials} canEdit={canEdit} afterSaveHref={stepHref(3)} showTable={false} />
        <Link href={stepHref(3)} className="text-sm text-muted underline-offset-4 hover:text-paper hover:underline">
          I&apos;ll do this later
        </Link>
      </Shell>
    );
  }

  if (step === 3) {
    return (
      <Shell step={3}>
        <KeyStep projectId={project.id} slug={project.slug} providers={providers} origins={origins()} />
      </Shell>
    );
  }

  const env = typeof sp.env === "string" && isEnvironmentName(sp.env) ? sp.env : "development";
  const envs = await projectEnvironments(db, project.id);
  const environmentId = envs.find((e) => e.name === env)?.id;
  return (
    <Shell step={4}>
      {environmentId ? (
        <FirstRequest
          projectId={project.id}
          slug={project.slug}
          environment={env}
          environmentId={environmentId}
          providers={providers}
          origins={origins()}
          usdInr={parseUsdInr(process.env.ROUTY_USD_INR)}
        />
      ) : (
        <p className="text-muted">This project has no {env} environment.</p>
      )}
    </Shell>
  );
}
