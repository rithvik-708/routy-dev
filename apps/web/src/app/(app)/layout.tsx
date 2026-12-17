import { Bell } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Toaster } from "sonner";
import { ContractBanner } from "@/components/app/ContractBanner";
import { ProjectSwitcher } from "@/components/app/ProjectSwitcher";
import { UserMenu } from "@/components/app/UserMenu";
import { QueryProvider } from "@/components/providers/QueryProvider";
import { LogoMark } from "@/components/ui/Logo";
import { getDb } from "@/db/client";
import { isAdminEmail, requirePageAccess } from "@/server/access";
import { listOrgProjects } from "@/server/projects";

export const metadata: Metadata = { robots: { index: false } };

/** The signed-in app shell (2.5): top bar, plan-banner slot, then the page. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const access = await requirePageAccess({ role: "member" }, "/projects");
  const projects = await listOrgProjects(getDb(), access.org.id);

  return (
    <QueryProvider>
      <div className="app-theme flex min-h-dvh flex-col bg-black text-paper">
        <header className="sticky top-0 z-40 border-b border-line bg-black/80 backdrop-blur-xl">
          <div className="flex h-14 items-center gap-2 px-3 sm:px-5">
            <Link href="/projects" aria-label="Routy projects" className="mr-1 grid size-9 place-items-center">
              <LogoMark />
            </Link>
            <span className="text-line-strong" aria-hidden="true">
              /
            </span>
            <ProjectSwitcher projects={projects.map(({ slug, name }) => ({ slug, name }))} />
            <div className="ml-auto flex items-center gap-1">
              {/* Usage notifications arrive in DB-5. */}
              <button
                type="button"
                disabled
                aria-label="Notifications"
                className="grid size-9 place-items-center rounded-md text-muted disabled:opacity-60"
              >
                <Bell className="size-4" />
              </button>
              <UserMenu email={access.user.email} name={access.user.name} />
            </div>
          </div>
        </header>
        {/* Plan / trial banners (DB-9) render here, above every page. */}
        <div id="plan-banner">{isAdminEmail(access.user.email) && <ContractBanner />}</div>
        <div id="main" className="flex flex-1 flex-col">
          {children}
        </div>
        <Toaster theme="system" position="bottom-right" richColors closeButton />
      </div>
    </QueryProvider>
  );
}
