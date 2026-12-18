import Link from "next/link";
import type { PlanBanner as Banner } from "@/lib/plan-banner";
import { cn } from "@/lib/utils";

/** The plan banner (2.10.5) at the top of every app page. */
export function PlanBanner({ banner }: { banner: Banner | null }) {
  if (!banner) return null;
  const linkClass = "font-semibold underline underline-offset-4";
  return (
    <div
      role="status"
      data-plan-banner={banner.kind}
      className={cn(
        "flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b px-4 py-2 text-center text-sm",
        banner.tone === "red" ? "border-danger/40 bg-danger/15 text-danger" : "border-amber/40 bg-amber/10 text-amber",
      )}
    >
      <span>{banner.text}</span>
      {banner.cta &&
        (banner.cta.external ? (
          <a href={banner.cta.href} target="_blank" rel="noopener noreferrer" className={linkClass}>
            {banner.cta.label}
          </a>
        ) : (
          <Link href={banner.cta.href} className={linkClass}>
            {banner.cta.label}
          </Link>
        ))}
    </div>
  );
}
