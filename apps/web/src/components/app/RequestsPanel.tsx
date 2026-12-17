"use client";

import type { RequestsPage } from "@routy/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { inputClass, labelClass } from "@/components/ui/fields";
import { formatCount, formatDayTime, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getJson } from "./usage";

const PAGE = 50;

interface Filters {
  model: string;
  status: "" | "success" | "error";
  tag: string;
}

const tokens = (n: number | null) => (n === null ? "—" : formatCount(n));

/** Requests (2.5.7): C12 #5, newest first, "Load more" by cursor. Metadata only. */
export function RequestsPanel({ projectId, usdInr, environmentIds }: { projectId: string; usdInr: number | null; environmentIds: Record<string, string> }) {
  const env = useSearchParams().get("env");
  const environmentId = env && env !== "all" ? environmentIds[env] : undefined;
  const [draft, setDraft] = useState<Filters>({ model: "", status: "", tag: "" });
  const [filters, setFilters] = useState<Filters>(draft);

  const q = useInfiniteQuery({
    queryKey: ["requests", projectId, environmentId ?? "all", filters],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const p = new URLSearchParams({ limit: String(PAGE) });
      if (environmentId) p.set("environment_id", environmentId);
      if (filters.model.trim()) p.set("model", filters.model.trim());
      if (filters.status) p.set("status", filters.status);
      if (filters.tag.trim()) p.set("tag", filters.tag.trim());
      if (pageParam) p.set("cursor", pageParam);
      return getJson<RequestsPage>(`/api/projects/${projectId}/requests?${p.toString()}`);
    },
    getNextPageParam: (last) => last.next_cursor,
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="grid gap-4">
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setFilters(draft);
        }}
      >
        <label className="grid gap-1.5">
          <span className={labelClass}>Model</span>
          <input className={cn(inputClass, "w-48")} value={draft.model} maxLength={200} onChange={(e) => setDraft({ ...draft, model: e.target.value })} placeholder="any" />
        </label>
        <label className="grid gap-1.5">
          <span className={labelClass}>Status</span>
          <select className={cn(inputClass, "w-36")} value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as Filters["status"] })}>
            <option value="">Any</option>
            <option value="success">Success</option>
            <option value="error">Error</option>
          </select>
        </label>
        <label className="grid gap-1.5">
          <span className={labelClass}>Tag</span>
          <input className={cn(inputClass, "w-40")} value={draft.tag} maxLength={64} onChange={(e) => setDraft({ ...draft, tag: e.target.value })} placeholder="any" />
        </label>
        <Button type="submit" size="sm" className="h-10">
          Apply
        </Button>
      </form>

      {q.isPending ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : q.isError && items.length === 0 ? (
        <p className="text-sm text-muted">Usage data is temporarily unavailable.</p>
      ) : items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line-strong p-6 text-sm text-muted">No requests match.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[1100px] text-left text-sm">
            <thead className="border-b border-line text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-3 py-2.5 font-medium">Time (IST)</th>
                <th className="px-3 py-2.5 font-medium">Environment</th>
                <th className="px-3 py-2.5 font-medium">Model</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
                <th className="px-3 py-2.5 text-right font-medium">Tokens in / out</th>
                <th className="px-3 py-2.5 text-right font-medium">Cost</th>
                <th className="px-3 py-2.5 text-right font-medium">Latency / TTFT</th>
                <th className="px-3 py-2.5 font-medium">Tag</th>
                <th className="px-3 py-2.5 font-medium">Shadow pick</th>
              </tr>
            </thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.request_id} className="border-b border-line last:border-0">
                  <td className="whitespace-nowrap px-3 py-2 tabular-nums">{formatDayTime(r.created_at)}</td>
                  <td className="px-3 py-2 capitalize">{r.environment}</td>
                  <td className="px-3 py-2 font-mono text-xs">
                    {r.requested_model}
                    {r.served_model && r.served_model !== r.requested_model && <span className="text-sage"> → {r.served_model}</span>}
                  </td>
                  <td className="px-3 py-2">
                    <span className={r.status === "success" ? "text-sage" : "text-danger"}>{r.http_status}</span>
                    {r.error_code && <span className="block font-mono text-[11px] text-muted">{r.error_code}</span>}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                    {tokens(r.input_tokens)} / {tokens(r.output_tokens)}
                    {r.cached_input_tokens ? <span className="block text-[11px] text-muted">({formatCount(r.cached_input_tokens)} cached)</span> : null}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {r.cost_usd === null ? <span className="text-muted">no list price</span> : formatMoney(r.cost_usd, usdInr)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                    {formatCount(Math.round(r.latency_ms))} ms
                    {r.ttft_ms !== null && <span className="block text-[11px] text-muted">TTFT {formatCount(Math.round(r.ttft_ms))} ms</span>}
                  </td>
                  <td className="px-3 py-2 font-mono text-xs">{r.tag ?? <span className="text-muted">—</span>}</td>
                  <td className="px-3 py-2 font-mono text-xs">
                    {r.shadow_model ?? <span className="text-muted">—</span>}
                    {r.shadow_saving_usd !== null && r.shadow_saving_usd > 0 && (
                      <span className="block text-[11px] text-sage">save {formatMoney(r.shadow_saving_usd, usdInr)}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {q.hasNextPage && (
        <div>
          <Button size="sm" disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>
            {q.isFetchingNextPage ? "Loading…" : "Load more"}
          </Button>
        </div>
      )}
    </div>
  );
}
