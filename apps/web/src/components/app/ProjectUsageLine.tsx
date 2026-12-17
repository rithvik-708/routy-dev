"use client";

import { formatCount, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { LIMIT_CHIP, useProjectUsage } from "./usage";

export const USAGE_UNAVAILABLE = "Usage data is temporarily unavailable.";

/** Today's requests and spend, with the limit chip, for a /projects card (C12 #3). */
export function ProjectUsageLine({ projectId, usdInr }: { projectId: string; usdInr: number | null }) {
  const { data, isError, isPending } = useProjectUsage(projectId);
  if (isPending) return <div className="h-5 w-40 animate-pulse rounded bg-line" aria-hidden="true" />;
  if (isError || !data) return <p className="text-xs text-muted">{USAGE_UNAVAILABLE}</p>;
  const chip = data.limit !== null && data.state !== "ok" ? LIMIT_CHIP[data.state] : null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span>
        <span className="font-semibold">{formatCount(data.requests)}</span>
        <span className="text-muted">{data.limit !== null ? ` / ${formatCount(data.limit)}` : ""} requests today</span>
      </span>
      <span>
        <span className="font-semibold">{formatMoney(data.cost_usd, usdInr)}</span> <span className="text-muted">spend</span>
      </span>
      {chip && (
        <span className={cn("rounded-full border px-2 py-0.5 text-xs font-medium", chip.tone)} data-limit-state={data.state}>
          {chip.label}
        </span>
      )}
    </div>
  );
}
