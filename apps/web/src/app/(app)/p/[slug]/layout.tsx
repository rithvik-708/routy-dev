import { Suspense } from "react";
import { EnvSwitcher } from "@/components/app/EnvSwitcher";
import { ProjectNav } from "@/components/app/ProjectNav";
import { requirePageAccess } from "@/server/access";

export default async function ProjectLayout({ children, params }: LayoutProps<"/p/[slug]">) {
  const { slug } = await params;
  const { project } = await requirePageAccess({ projectSlug: slug, role: "member" }, `/p/${slug}`);

  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <aside className="border-b border-line px-3 py-3 md:w-56 md:shrink-0 md:border-b-0 md:border-r md:px-3 md:py-6">
        <Suspense>
          <ProjectNav slug={slug} />
        </Suspense>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3 sm:px-8">
          <span className="truncate text-sm text-muted">{project!.name}</span>
          <Suspense>
            <EnvSwitcher projectId={project!.id} slug={slug} />
          </Suspense>
        </div>
        {children}
      </div>
    </div>
  );
}
