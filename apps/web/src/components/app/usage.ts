"use client";

import type { Capabilities, Catalogue, KeysUsage, LimitState, Usage } from "@routy/shared";
import { isCompatibleContract } from "@routy/shared";
import { useQuery } from "@tanstack/react-query";

export async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return (await res.json()) as T;
}

/** Today's usage (UTC) for a project, every 30 s while the tab is visible (2.9). */
export function useProjectUsage(projectId: string) {
  return useQuery({
    queryKey: ["usage", projectId],
    queryFn: () => getJson<Usage>(`/api/projects/${projectId}/usage`),
    refetchInterval: 30_000,
  });
}

/** C12 #2 through /api/catalogue (cached on the server). */
export function useCatalogue() {
  return useQuery({ queryKey: ["catalogue"], queryFn: () => getJson<Catalogue>("/api/catalogue"), staleTime: 10 * 60_000 });
}

/** C12 #6: last used and requests today, per key. */
export function useKeysUsage(projectId: string) {
  return useQuery({
    queryKey: ["keys-usage", projectId],
    queryFn: () => getJson<KeysUsage>(`/api/projects/${projectId}/keys-usage`),
    refetchInterval: 60_000,
  });
}

/** Whether the gateway speaks our contract major version (C12 #1). Null while unknown. */
export function useContractCompatible(enabled: boolean) {
  const q = useQuery({
    queryKey: ["capabilities"],
    queryFn: () => getJson<Capabilities>("/api/gateway/capabilities"),
    enabled,
    staleTime: 60_000,
  });
  return q.data ? isCompatibleContract(q.data.contract_version) : null;
}

export const LIMIT_CHIP: Record<Exclude<LimitState, "ok">, { label: string; tone: string }> = {
  warning: { label: "80% used", tone: "border-amber/40 bg-amber/10 text-amber" },
  exceeded: { label: "Limit reached", tone: "border-amber/50 bg-amber/15 text-amber" },
  blocked: { label: "Rejecting requests", tone: "border-danger/50 bg-danger/15 text-danger" },
};
