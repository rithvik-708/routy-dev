"use client";

import type { RequestsPage } from "@routy/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useState } from "react";
import { type KeyOrigins, useSnippetModel } from "@/components/app/KeysPanel";
import { Snippet } from "@/components/app/KeyModal";
import { getJson } from "@/components/app/usage";
import { Button } from "@/components/ui/Button";
import { formatCount, formatMoney } from "@/lib/format";
import { type ConfiguredProvider, keySnippets } from "@/lib/snippets";

const POLL_MS = 3_000;
const GIVE_UP_MS = 15 * 60_000;

/** Step 4 (2.5.1): poll the newest request every 3 s for up to 15 minutes. */
export function FirstRequest({
  projectId,
  slug,
  environment,
  environmentId,
  providers,
  origins,
  usdInr,
}: {
  projectId: string;
  slug: string;
  environment: string;
  environmentId: string;
  providers: ConfiguredProvider[];
  origins: KeyOrigins;
  usdInr: number | null;
}) {
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setGaveUp(true), GIVE_UP_MS);
    return () => clearTimeout(t);
  }, []);
  const model = useSnippetModel(providers);
  const q = useQuery({
    queryKey: ["first-request", projectId, environmentId],
    queryFn: () => getJson<RequestsPage>(`/api/projects/${projectId}/requests?environment_id=${environmentId}&limit=1`),
    refetchInterval: (query) => (gaveUp || query.state.data?.items.length ? false : POLL_MS),
    refetchIntervalInBackground: true,
  });
  const first = q.data?.items[0];
  // The key isn't kept after the modal closes (2.5.5), so the snippet shows a placeholder.
  const curl = keySnippets({ apiOrigin: origins.apiOrigin, key: "<your-key>", model: model.model }).curl;

  return (
    <div className="grid max-w-3xl gap-6">
      <div aria-live="polite" className="rounded-lg border border-line p-5">
        {first ? (
          <div className="grid gap-4">
            <p className="font-medium text-sage">
              ✓ First request received: {first.served_model ?? first.requested_model},{" "}
              {formatCount((first.input_tokens ?? 0) + (first.output_tokens ?? 0))} tokens,{" "}
              {first.cost_usd === null ? "no list price" : formatMoney(first.cost_usd, usdInr)} · {Math.round(first.latency_ms)} ms
            </p>
            <div>
              <Button asChild variant="primary" size="sm">
                <Link href={`/p/${slug}?env=${environment}`}>Open dashboard</Link>
              </Button>
            </div>
          </div>
        ) : gaveUp && !q.isFetching ? (
          <p className="text-sm">
            Nothing yet after 15 minutes. Check that your app uses the new base URL and key, then reload this page.
          </p>
        ) : (
          <p className="flex items-center gap-3 text-sm">
            <span className="size-2 animate-pulse rounded-full bg-sage" aria-hidden="true" />
            Waiting for your first request…
            {q.isError && <span className="text-muted">(Usage data is temporarily unavailable.)</span>}
          </p>
        )}
      </div>
      <div className="grid gap-2">
        <p className="text-sm text-muted">
          Send one from your app, or with curl from the {environment} key you just copied:
        </p>
        <Snippet code={curl} label="curl" />
        {model.note && <p className="text-xs text-muted">{model.note}</p>}
      </div>
    </div>
  );
}
