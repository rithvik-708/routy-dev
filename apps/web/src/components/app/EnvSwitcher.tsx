"use client";

import { ENVIRONMENTS } from "@routy/shared";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { cn } from "@/lib/utils";

export type EnvChoice = (typeof ENVIRONMENTS)[number] | "all";

const storageKey = (projectId: string) => `routy:env:${projectId}`;

/** Pages that also offer "All" (2.5). */
function allowsAll(pathname: string, slug: string): boolean {
  const rest = pathname.slice(`/p/${slug}`.length);
  return rest === "" || rest === "/" || rest.startsWith("/requests");
}

export function resolveEnv(raw: string | null, withAll: boolean): EnvChoice | null {
  if (raw === "all") return withAll ? "all" : null;
  return (ENVIRONMENTS as readonly string[]).includes(raw ?? "") ? (raw as EnvChoice) : null;
}

/**
 * Environment switcher (2.5): the choice lives in `?env=` and is remembered per project in
 * localStorage. With no `?env=`, the remembered choice is restored into the URL.
 */
export function EnvSwitcher({ projectId, slug }: { projectId: string; slug: string }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const withAll = allowsAll(pathname, slug);
  const fromUrl = resolveEnv(params.get("env"), withAll);
  const fallback: EnvChoice = withAll ? "all" : "production";
  const current = fromUrl ?? fallback;
  const options: EnvChoice[] = withAll ? ["all", ...ENVIRONMENTS] : [...ENVIRONMENTS];

  const select = (env: EnvChoice, replace = false) => {
    const next = new URLSearchParams(params);
    next.set("env", env);
    const url = `${pathname}?${next.toString()}`;
    if (replace) router.replace(url, { scroll: false });
    else router.push(url, { scroll: false });
  };

  useEffect(() => {
    if (fromUrl) {
      localStorage.setItem(storageKey(projectId), fromUrl);
      return;
    }
    const saved = resolveEnv(localStorage.getItem(storageKey(projectId)), withAll);
    if (saved && saved !== fallback) select(saved, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run when the URL's env or page changes
  }, [fromUrl, pathname, projectId]);

  return (
    <div role="radiogroup" aria-label="Environment" className="flex flex-wrap gap-1 rounded-md border border-line p-1">
      {options.map((env) => (
        <button
          key={env}
          type="button"
          role="radio"
          aria-checked={current === env}
          onClick={() => select(env)}
          className={cn(
            "rounded px-2.5 py-1 text-xs font-medium capitalize transition-colors",
            current === env ? "bg-sage text-black" : "text-muted hover:text-paper",
          )}
        >
          {env === "all" ? "All" : env}
        </button>
      ))}
    </div>
  );
}
