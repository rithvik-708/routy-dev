"use client";

import type { Capabilities, Overview, OverviewWindow, Plan } from "@routy/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CopyButton } from "@/components/ui/CopyButton";
import { formatBucketIST, formatCount, formatMoney, formatPct } from "@/lib/format";
import { isOverviewWindow, monthlySavingUsd, proxiedLine, savingsCta, unanalysedLine } from "@/lib/overview";
import { cn } from "@/lib/utils";
import { getJson } from "./usage";

const UNAVAILABLE = "Usage data is temporarily unavailable.";
const WINDOWS: OverviewWindow[] = ["24h", "7d", "30d"];
const TAG_EXAMPLE = 'x-routy-tag: support-bot';

function Card({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-lg border border-line p-4", className)} aria-label={title}>
      <h2 className="text-xs font-medium uppercase tracking-wide text-muted">{title}</h2>
      <div className="mt-2">{children}</div>
    </section>
  );
}

function Unavailable() {
  return <p className="text-sm text-muted">{UNAVAILABLE}</p>;
}

function ms(v: number | null) {
  return v === null ? "—" : `${formatCount(Math.round(v))} ms`;
}

function StatCards({ o, usdInr }: { o: Overview; usdInr: number | null }) {
  const t = o.totals;
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Card title="Spend">
        <p className="text-2xl font-semibold tabular-nums">{formatMoney(t.cost_usd, usdInr)}</p>
        <p className="mt-1 text-xs text-muted">
          ${t.cost_usd.toFixed(2)}
          {usdInr ? ` · at ₹${usdInr}/$, list prices` : " · list prices"}
        </p>
      </Card>
      <Card title="Requests">
        <p className="text-2xl font-semibold tabular-nums">{formatCount(t.requests)}</p>
        <p className="mt-1 text-xs text-muted">{t.requests ? formatPct(t.errors / t.requests) : "0%"} errors</p>
      </Card>
      <Card title="Tokens">
        <p className="text-sm tabular-nums">
          <span className="text-lg font-semibold">{formatCount(t.input_tokens)}</span> in
        </p>
        <p className="text-sm tabular-nums">
          <span className="text-lg font-semibold">{formatCount(t.output_tokens)}</span> out
        </p>
        <p className="text-xs text-muted tabular-nums">{formatCount(t.cached_input_tokens)} cached</p>
      </Card>
      <Card title="Latency">
        <p className="text-sm tabular-nums">
          <span className="text-lg font-semibold">{ms(t.p50_latency_ms)}</span> p50
        </p>
        <p className="text-sm tabular-nums">
          <span className="text-lg font-semibold">{ms(t.p95_latency_ms)}</span> p95
        </p>
      </Card>
    </div>
  );
}

function UsageChart({ o, usdInr }: { o: Overview; usdInr: number | null }) {
  const data = o.series.map((p) => ({
    label: formatBucketIST(p.t, o.window.bucket),
    requests: p.requests,
    spend: usdInr ? Number((p.cost_usd * usdInr).toFixed(2)) : p.cost_usd,
  }));
  const money = (v: number) => formatMoney(usdInr ? v / usdInr : v, usdInr);
  return (
    <Card title="Requests and spend">
      <div className="h-64 w-full" role="img" aria-label="Requests and spend over time, in IST">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--color-line)" vertical={false} />
            <XAxis dataKey="label" tick={{ fill: "var(--color-muted)", fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={24} />
            <YAxis yAxisId="r" tick={{ fill: "var(--color-muted)", fontSize: 11 }} tickLine={false} axisLine={false} width={48} tickFormatter={(v: number) => formatCount(v)} />
            <YAxis yAxisId="s" orientation="right" tick={{ fill: "var(--color-muted)", fontSize: 11 }} tickLine={false} axisLine={false} width={56} tickFormatter={money} />
            <Tooltip
              contentStyle={{ background: "var(--color-panel)", border: "1px solid var(--color-line-strong)", borderRadius: 6, fontSize: 12 }}
              labelStyle={{ color: "var(--color-paper)" }}
              formatter={(value, name) => (name === "Spend" ? money(Number(value)) : formatCount(Number(value)))}
              labelFormatter={(l) => `${l} IST`}
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar yAxisId="r" dataKey="requests" name="Requests" fill="var(--color-sage)" fillOpacity={0.35} radius={[3, 3, 0, 0]} isAnimationActive={false} />
            <Line yAxisId="s" dataKey="spend" name="Spend" stroke="var(--color-sage)" strokeWidth={2} dot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

function SavingsCard({
  o,
  window,
  usdInr,
  plan,
  modes,
  slug,
}: {
  o: Overview;
  window: OverviewWindow;
  usdInr: number | null;
  plan: Plan;
  modes: readonly string[] | null;
  slug: string;
}) {
  const measured = o.routing.routed_requests > 0;
  const estimate = o.shadow.decisions > 0;
  const cta = savingsCta(plan, modes, slug);
  return (
    <Card title="Savings" className="border-sage/30">
      {!measured && !estimate && <p className="text-sm">Savings show up after your first requests in shadow mode.</p>}
      {measured && (
        <div className="grid gap-1">
          <span className="w-fit rounded border border-sage/40 px-1.5 py-0.5 text-[11px] font-medium uppercase tracking-wide text-sage">Measured</span>
          <p>
            Routy saved {formatMoney(o.routing.saving_usd, usdInr)} in this window ({formatCount(o.routing.routed_requests)} requests served by a
            cheaper model).
          </p>
        </div>
      )}
      {estimate && (
        <div className={cn("grid gap-2", measured && "mt-4 border-t border-line pt-4")}>
          <p className="text-lg font-semibold">
            If Routy routed this traffic: save about {formatMoney(monthlySavingUsd(o.shadow.estimated_saving_usd, window), usdInr)}/month (
            {formatPct(o.shadow.estimated_saving_pct)}).
          </p>
          <p className="text-xs text-muted">Estimate from Routy&apos;s routing model on your own traffic. Not yet confirmed by quality checks.</p>
          {o.shadow.top_moves.length > 0 && (
            <ul className="grid gap-1 text-sm">
              {o.shadow.top_moves.map((m) => (
                <li key={`${m.from}-${m.to}`} className="font-mono text-xs">
                  {m.from} → {m.to}: {formatCount(m.requests)} requests, {formatMoney(m.estimated_saving_usd, usdInr)}
                </li>
              ))}
            </ul>
          )}
          {cta.href ? (
            <Link href={cta.href} className="w-fit text-sm font-medium text-sage underline-offset-4 hover:underline">
              {cta.text} →
            </Link>
          ) : (
            <p className="text-sm text-muted">{cta.text}</p>
          )}
        </div>
      )}
    </Card>
  );
}

function ByModel({ o, usdInr }: { o: Overview; usdInr: number | null }) {
  const unpriced = o.by_model.some((m) => !m.priced);
  return (
    <Card title="By model">
      {o.by_model.length === 0 ? (
        <p className="text-sm text-muted">No requests in this window.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="py-2 pr-3 font-medium">Model</th>
                <th className="py-2 pr-3 font-medium">Provider</th>
                <th className="py-2 pr-3 text-right font-medium">Requests</th>
                <th className="py-2 pr-3 text-right font-medium">Tokens</th>
                <th className="py-2 pr-3 text-right font-medium">Spend</th>
                <th className="py-2 pr-3 text-right font-medium">p50</th>
                <th className="py-2 text-right font-medium">Errors</th>
              </tr>
            </thead>
            <tbody>
              {o.by_model.map((m) => (
                <tr key={`${m.provider}/${m.model}`} className="border-t border-line">
                  <td className="py-2 pr-3 font-mono text-xs">{m.model}</td>
                  <td className="py-2 pr-3">{m.provider}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{formatCount(m.requests)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{formatCount(m.input_tokens + m.output_tokens)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{m.priced ? formatMoney(m.cost_usd, usdInr) : <span className="text-muted">no list price</span>}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{ms(m.p50_latency_ms)}</td>
                  <td className="py-2 text-right tabular-nums">{formatPct(m.error_rate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {unpriced && <p className="mt-2 text-xs text-muted">Requests on models without a list price aren&apos;t in the spend total.</p>}
    </Card>
  );
}

function ByTag({ o, usdInr }: { o: Overview; usdInr: number | null }) {
  return (
    <Card title="By tag">
      {o.by_tag.length === 0 ? (
        <p className="text-sm text-muted">No requests in this window.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="py-2 pr-3 font-medium">Tag</th>
              <th className="py-2 pr-3 text-right font-medium">Requests</th>
              <th className="py-2 text-right font-medium">Spend</th>
            </tr>
          </thead>
          <tbody>
            {o.by_tag.map((t) => (
              <tr key={t.tag ?? "(untagged)"} className="border-t border-line">
                <td className={cn("py-2 pr-3", t.tag === null ? "text-muted" : "font-mono text-xs")}>{t.tag ?? "Untagged"}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{formatCount(t.requests)}</td>
                <td className="py-2 text-right tabular-nums">{formatMoney(t.cost_usd, usdInr)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs text-muted">
        <span>
          Tag requests with the <code className="font-mono">x-routy-tag</code> header to see spend per feature.
        </span>
        <code className="rounded bg-panel-2 px-1.5 py-0.5 font-mono text-paper">{TAG_EXAMPLE}</code>
        <CopyButton value={TAG_EXAMPLE} label="Copy header example" />
      </div>
    </Card>
  );
}

/**
 * Overview (2.5.3): C12 #4 through /api/projects/{id}/overview, refreshed every 60 s while the
 * tab is visible. Every widget falls back to "Usage data is temporarily unavailable."
 */
export function OverviewPanel({
  projectId,
  slug,
  plan,
  usdInr,
  environmentIds,
}: {
  projectId: string;
  slug: string;
  plan: Plan;
  usdInr: number | null;
  environmentIds: Record<string, string>;
}) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const window: OverviewWindow = isOverviewWindow(params.get("window")) ? (params.get("window") as OverviewWindow) : "7d";
  const env = params.get("env");
  const environmentId = env && env !== "all" ? environmentIds[env] : undefined;

  const q = useQuery({
    queryKey: ["overview", projectId, window, environmentId ?? "all"],
    queryFn: () =>
      getJson<Overview>(`/api/projects/${projectId}/overview?window=${window}${environmentId ? `&environment_id=${environmentId}` : ""}`),
    refetchInterval: 60_000,
  });
  const caps = useQuery({ queryKey: ["capabilities"], queryFn: () => getJson<Capabilities>("/api/gateway/capabilities"), staleTime: 60_000 });
  const modes = caps.data?.modes ?? null;

  const setWindow = (w: OverviewWindow) => {
    const next = new URLSearchParams(params);
    next.set("window", w);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  const o = q.data;
  return (
    <div className="grid gap-4">
      <div role="radiogroup" aria-label="Window" className="flex w-fit gap-1 rounded-md border border-line p-1">
        {WINDOWS.map((w) => (
          <button
            key={w}
            type="button"
            role="radio"
            aria-checked={window === w}
            onClick={() => setWindow(w)}
            className={cn("rounded px-2.5 py-1 text-xs font-medium", window === w ? "bg-sage text-black" : "text-muted hover:text-paper")}
          >
            {w}
          </button>
        ))}
      </div>

      {q.isPending ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : !o ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {["Spend", "Requests", "Tokens", "Latency"].map((t) => (
            <Card key={t} title={t}>
              <Unavailable />
            </Card>
          ))}
          <Card title="Savings" className="sm:col-span-2 lg:col-span-4">
            <Unavailable />
          </Card>
        </div>
      ) : (
        <>
          <StatCards o={o} usdInr={usdInr} />
          {(o.unanalysed_requests > 0 || o.proxied_requests > 0) && (
            <div className="grid gap-1 text-sm text-muted">
              {o.unanalysed_requests > 0 && (
                <p>{unanalysedLine(formatCount(o.unanalysed_requests), formatMoney(o.unanalysed_cost_usd, usdInr), window)}</p>
              )}
              {o.proxied_requests > 0 && <p>{proxiedLine(formatCount(o.proxied_requests))}</p>}
            </div>
          )}
          <SavingsCard o={o} window={window} usdInr={usdInr} plan={plan} modes={modes} slug={slug} />
          <UsageChart o={o} usdInr={usdInr} />
          <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
            <ByModel o={o} usdInr={usdInr} />
            <ByTag o={o} usdInr={usdInr} />
          </div>
        </>
      )}
    </div>
  );
}
