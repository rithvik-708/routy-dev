"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "", label: "Overview" },
  { href: "/requests", label: "Requests" },
  { href: "/providers", label: "Providers" },
  { href: "/keys", label: "API keys" },
  { href: "/routing", label: "Routing" },
  { href: "/settings", label: "Settings" },
] as const;

/** Left nav inside a project (2.5); a scrolling row on narrow screens. Keeps `?env=`. */
export function ProjectNav({ slug }: { slug: string }) {
  const pathname = usePathname();
  const env = useSearchParams().get("env");
  const base = `/p/${slug}`;
  return (
    <nav aria-label="Project" className="overflow-x-auto">
      <ul className="flex gap-1 md:flex-col">
        {ITEMS.map((item) => {
          const href = `${base}${item.href}`;
          const active = item.href === "" ? pathname === base : pathname.startsWith(href);
          return (
            <li key={item.label}>
              <Link
                href={env ? `${href}?env=${env}` : href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "block whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  active ? "bg-sage/10 text-paper" : "text-muted hover:bg-sage/5 hover:text-paper",
                )}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
