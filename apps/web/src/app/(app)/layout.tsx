import type { Metadata } from "next";
import Link from "next/link";
import { Toaster } from "sonner";
import { ContractBanner } from "@/components/app/ContractBanner";
import { PlanBanner } from "@/components/app/PlanBanner";
import { ProjectSwitcher } from "@/components/app/ProjectSwitcher";
import { UserMenu } from "@/components/app/UserMenu";
import { NotificationBell, UsageAlerts, UsageBanner } from "@/components/app/UsageNotifications";
import { QueryProvider } from "@/components/providers/QueryProvider";
import { LogoMark } from "@/components/ui/Logo";
import { getDb } from "@/db/client";
import { planBanner } from "@/lib/plan-banner";
import { isAdminEmail, requirePageAccess } from "@/server/access";
import { getBillingState } from "@/server/billing-service";
import { listOrgProjects } from "@/server/projects";

export const metadata: Metadata = { robots: { index: false } };

/** The signed-in app shell (2.5): top bar, plan-banner slot, then the page. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const access = await requirePageAccess({ role: "member" }, "/projects");
  const [projects, billing] = await Promise.all([listOrgProjects(getDb(), access.org.id), getBillingState(getDb(), access.org.id)]);
  const banner = planBanner({ ...billing.org, subscription: billing.subscription }, new Date());
  const notified = projects.map(({ id, slug, name }) => ({ id, slug, name }));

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
            <ProjectSwitcher projects={notified} />
            <div className="ml-auto flex items-center gap-1">
              <NotificationBell projects={notified} userId={access.user.id} />
              <UserMenu email={access.user.email} name={access.user.name} />
            </div>
          </div>
        </header>
        {/* Plan / trial banners (2.10.5) and usage banners (2.9) render here, above every page. */}
        <div id="plan-banner">
          {isAdminEmail(access.user.email) && <ContractBanner />}
          <PlanBanner banner={banner} />
          <UsageBanner projects={notified} userId={access.user.id} />
        </div>
        <UsageAlerts projects={notified} userId={access.user.id} />
        <div id="main" className="flex flex-1 flex-col">
          {children}
        </div>
        <Toaster theme="system" position="bottom-right" richColors closeButton />
      </div>
    </QueryProvider>
  );
}
