"use client";

import { formatDay } from "@/lib/format";
import { useCatalogue } from "./usage";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 3 });
const price = (v: number | null) => (v === null ? "—" : usd.format(v));

/** "Models available with these keys" (2.5.4): the catalogue (C12 #2) for the configured preset providers. */
export function ProviderModels({ providers, customSlugs }: { providers: string[]; customSlugs: string[] }) {
  const { data, isError, isPending } = useCatalogue();
  const configured = new Set(providers);
  const models = data?.models.filter((m) => configured.has(m.provider)) ?? [];

  return (
    <section aria-labelledby="provider-models" className="grid gap-3">
      <h2 id="provider-models" className="text-base font-semibold">
        Models available with these keys
      </h2>
      {isError ? (
        <p className="text-sm text-muted">Usage data is temporarily unavailable.</p>
      ) : isPending ? (
        <p className="text-sm text-muted">Loading models…</p>
      ) : models.length === 0 ? (
        <p className="text-sm text-muted">
          {providers.length === 0 ? "Add a provider key to see its models." : "No catalogue models for these providers yet."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-line text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-2.5 font-medium">Model</th>
                <th className="px-4 py-2.5 font-medium">Name</th>
                <th className="px-4 py-2.5 text-right font-medium">Input / 1M tokens</th>
                <th className="px-4 py-2.5 text-right font-medium">Output / 1M tokens</th>
                <th className="px-4 py-2.5 font-medium">Price checked</th>
              </tr>
            </thead>
            <tbody>
              {models.map((m) => (
                <tr key={m.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-2.5 font-mono text-xs">{m.id}</td>
                  <td className="px-4 py-2.5">{m.display_name}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{price(m.input_usd_per_mtok)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{price(m.output_usd_per_mtok)}</td>
                  <td className="px-4 py-2.5 text-muted">{m.price_verified_at ? formatDay(m.price_verified_at) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {customSlugs.length > 0 && (
        <p className="text-xs text-muted">
          Custom providers serve their own models: call them as {customSlugs.map((s) => `${s}/<model-name>`).join(", ")}.
        </p>
      )}
    </section>
  );
}
