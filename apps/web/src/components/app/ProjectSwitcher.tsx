"use client";

import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { cn } from "@/lib/utils";
import { LIMIT_CHIP, useProjectUsage } from "./usage";

/** The limit-state chip next to the current project's name (2.9). */
function LimitChip({ projectId }: { projectId: string }) {
  const { data } = useProjectUsage(projectId);
  if (!data || data.limit === null || data.state === "ok") return null;
  const chip = LIMIT_CHIP[data.state];
  return (
    <span className={cn("hidden shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium sm:inline", chip.tone)} data-limit-state={data.state}>
      {chip.label}
    </span>
  );
}

export function ProjectSwitcher({ projects }: { projects: { id: string; slug: string; name: string }[] }) {
  const { slug } = useParams<{ slug?: string }>();
  const current = projects.find((p) => p.slug === slug);
  return (
    <Dropdown.Root>
      <Dropdown.Trigger className="flex h-9 max-w-[45vw] items-center gap-2 rounded-md px-2.5 text-sm font-medium text-paper hover:bg-sage/10">
        <span className="truncate">{current?.name ?? "Projects"}</span>
        <ChevronsUpDown className="size-4 shrink-0 text-muted" aria-hidden="true" />
      </Dropdown.Trigger>
      {current && <LimitChip projectId={current.id} />}
      <Dropdown.Portal>
        <Dropdown.Content
          align="start"
          sideOffset={8}
          className="app-theme z-50 min-w-60 rounded-md border border-line-strong bg-panel p-1 shadow-xl"
        >
          <Dropdown.Item asChild className="flex cursor-pointer rounded px-2.5 py-2 text-sm text-muted outline-none data-[highlighted]:bg-sage/10">
            <Link href="/projects">All projects</Link>
          </Dropdown.Item>
          {projects.length > 0 && <Dropdown.Separator className="my-1 h-px bg-line" />}
          {projects.map((p) => (
            <Dropdown.Item
              key={p.slug}
              asChild
              className="flex cursor-pointer items-center justify-between gap-3 rounded px-2.5 py-2 text-sm text-paper outline-none data-[highlighted]:bg-sage/10"
            >
              <Link href={`/p/${p.slug}`}>
                <span className="truncate">{p.name}</span>
                {p.slug === slug && <Check className="size-4 text-sage" aria-label="Current project" />}
              </Link>
            </Dropdown.Item>
          ))}
          <Dropdown.Separator className="my-1 h-px bg-line" />
          <Dropdown.Item asChild className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-2 text-sm text-paper outline-none data-[highlighted]:bg-sage/10">
            <Link href="/onboarding">
              <Plus className="size-4 text-muted" aria-hidden="true" /> New project
            </Link>
          </Dropdown.Item>
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
