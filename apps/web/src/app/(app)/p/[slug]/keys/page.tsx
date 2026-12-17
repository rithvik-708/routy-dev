import { isEnvironmentName } from "@routy/shared";
import type { Metadata } from "next";
import { KeysPanel } from "@/components/app/KeysPanel";
import { getDb } from "@/db/client";
import { origins } from "@/lib/origins";
import { requirePageAccess } from "@/server/access";
import { listApiKeys } from "@/server/api-keys-service";
import { listCredentials } from "@/server/credentials-service";

export const metadata: Metadata = { title: "API keys" };

/** Routy keys (2.5.5). The environment switcher's `?env=` preselects the create form. */
export default async function KeysPage({ params, searchParams }: PageProps<"/p/[slug]/keys">) {
  const { slug } = await params;
  const { env } = await searchParams;
  const access = await requirePageAccess({ projectSlug: slug, role: "member" }, `/p/${slug}/keys`);
  const project = access.project!;
  const db = getDb();
  const [keys, credentials] = await Promise.all([listApiKeys(db, project.id), listCredentials(db, project.id)]);
  const providers = credentials.filter((c) => c.status === "active").map(({ provider, slug }) => ({ provider, slug }));
  const defaultEnv = typeof env === "string" && isEnvironmentName(env) ? env : "development";

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-8 px-5 py-8 sm:px-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">API keys</h1>
        <p className="mt-1 text-sm text-muted">Your app sends a Routy key instead of a provider key. Each key belongs to one environment.</p>
      </div>
      <KeysPanel key={defaultEnv} projectId={project.id} keys={keys} defaultEnv={defaultEnv} providers={providers} origins={origins()} />
    </div>
  );
}
