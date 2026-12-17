import type { Metadata } from "next";
import { ProviderModels } from "@/components/app/ProviderModels";
import { ProvidersPanel } from "@/components/app/ProvidersPanel";
import { getDb } from "@/db/client";
import { requirePageAccess } from "@/server/access";
import { listCredentials } from "@/server/credentials-service";

export const metadata: Metadata = { title: "Providers" };

/** Provider keys (2.5.4). Everyone in the org sees the table; owners and admins change it. */
export default async function ProvidersPage({ params }: PageProps<"/p/[slug]/providers">) {
  const { slug } = await params;
  const access = await requirePageAccess({ projectSlug: slug, role: "member" }, `/p/${slug}/providers`);
  const project = access.project!;
  const rows = await listCredentials(getDb(), project.id);
  const active = rows.filter((r) => r.status === "active");

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-10 px-5 py-8 sm:px-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Providers</h1>
        <p className="mt-1 text-sm text-muted">Routy calls your provider with your own key. We encrypt it and never show it again.</p>
      </div>
      <ProvidersPanel projectId={project.id} rows={rows} canEdit={access.role !== "member"} />
      <ProviderModels
        providers={[...new Set(active.filter((r) => r.provider !== "custom").map((r) => r.provider))]}
        customSlugs={[...new Set(active.filter((r) => r.provider === "custom").map((r) => r.slug))]}
      />
    </div>
  );
}
