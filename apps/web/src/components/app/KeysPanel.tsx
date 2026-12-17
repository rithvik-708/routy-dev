"use client";

import { ENVIRONMENTS, type EnvironmentName } from "@routy/shared";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { createKeyAction, revokeKeyAction } from "@/app/(app)/_actions/project";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/Dialog";
import { helpClass, inputClass, labelClass } from "@/components/ui/fields";
import { formatCount, formatDay, formatDayTime } from "@/lib/format";
import { type ConfiguredProvider, pickSnippetModel } from "@/lib/snippets";
import { KeyModal, type ShownKey } from "./KeyModal";
import { useCatalogue, useKeysUsage } from "./usage";

export interface KeyRow {
  id: string;
  environment: EnvironmentName;
  name: string;
  displayPrefix: string;
  createdBy: string | null;
  createdVia: "dashboard" | "cli";
  createdAt: string;
}

export interface KeyOrigins {
  apiOrigin: string;
  appOrigin: string;
}

/** The snippet model for the key modal: the catalogue (client query) plus the project's providers. */
export function useSnippetModel(providers: ConfiguredProvider[]) {
  const { data } = useCatalogue();
  return pickSnippetModel(data?.models ?? null, providers);
}

function RevokeDialog({ projectId, row, onClose }: { projectId: string; row: KeyRow; onClose: () => void }) {
  const [pending, start] = useTransition();
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={`Revoke ${row.name}?`} description="Apps using this key will get 401 within a minute.">
        <div className="flex justify-end gap-2">
          <DialogClose asChild>
            <Button size="sm" variant="ghost">
              Cancel
            </Button>
          </DialogClose>
          <Button
            size="sm"
            className="border-danger/50 text-danger hover:border-danger"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await revokeKeyAction({ projectId, keyId: row.id });
                if (r.ok) {
                  toast.success("Key revoked.");
                  onClose();
                } else toast.error(r.error);
              })
            }
          >
            Revoke key
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function CreateKeyForm({
  projectId,
  defaultEnv,
  onCreated,
}: {
  projectId: string;
  defaultEnv: EnvironmentName;
  onCreated: (shown: ShownKey) => void;
}) {
  const [environment, setEnvironment] = useState<EnvironmentName>(defaultEnv);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <form
      className="grid gap-4 rounded-lg border border-line p-4 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_auto] sm:items-end sm:p-5"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const r = await createKeyAction({ projectId, environment, name: name.trim() || undefined });
          if (r.ok) {
            setName("");
            onCreated({ key: r.created.key, environment: r.created.environment });
          } else setError(r.error);
        });
      }}
    >
      <label className="grid gap-1.5">
        <span className={labelClass}>Environment</span>
        <select className={inputClass} value={environment} onChange={(e) => setEnvironment(e.target.value as EnvironmentName)}>
          {ENVIRONMENTS.map((env) => (
            <option key={env} value={env}>
              {env}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1.5">
        <span className={labelClass}>Name</span>
        <input className={inputClass} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={`${environment}-key-n`} />
      </label>
      <Button type="submit" variant="primary" size="sm" className="h-10" disabled={pending}>
        {pending ? "Creating…" : "Create key"}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-danger sm:col-span-3">
          {error}
        </p>
      )}
      <p className={`${helpClass} sm:col-span-3`}>Up to 20 active keys per environment. Leave the name blank for {environment}-key-n.</p>
    </form>
  );
}

/** The API keys page body (2.5.5): create form, key modal, and the table grouped by environment. */
export function KeysPanel({
  projectId,
  keys,
  defaultEnv,
  providers,
  origins,
}: {
  projectId: string;
  keys: KeyRow[];
  defaultEnv: EnvironmentName;
  providers: ConfiguredProvider[];
  origins: KeyOrigins;
}) {
  const [shown, setShown] = useState<ShownKey | null>(null);
  const [revoking, setRevoking] = useState<KeyRow | null>(null);
  const usage = useKeysUsage(projectId);
  const model = useSnippetModel(providers);
  const byKey = new Map(usage.data?.keys.map((k) => [k.key_id, k]) ?? []);

  return (
    <div className="grid gap-8">
      <section aria-labelledby="create-key" className="grid gap-3">
        <h2 id="create-key" className="text-base font-semibold">
          Create a key
        </h2>
        <CreateKeyForm projectId={projectId} defaultEnv={defaultEnv} onCreated={setShown} />
      </section>

      {usage.isError && <p className="text-sm text-muted">Usage data is temporarily unavailable.</p>}

      {ENVIRONMENTS.map((env) => {
        const rows = keys.filter((k) => k.environment === env);
        return (
          <section key={env} aria-labelledby={`keys-${env}`} className="grid gap-3">
            <h2 id={`keys-${env}`} className="text-base font-semibold capitalize">
              {env}
            </h2>
            {rows.length === 0 ? (
              <p className="text-sm text-muted">No active keys.</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-line">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead className="border-b border-line text-xs uppercase tracking-wide text-muted">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Name</th>
                      <th className="px-4 py-2.5 font-medium">Key</th>
                      <th className="px-4 py-2.5 font-medium">Created</th>
                      <th className="px-4 py-2.5 font-medium">Last used</th>
                      <th className="px-4 py-2.5 text-right font-medium">Requests today</th>
                      <th className="px-4 py-2.5 font-medium">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => {
                      const u = byKey.get(row.id);
                      return (
                        <tr key={row.id} className="border-b border-line last:border-0">
                          <td className="px-4 py-3 font-medium">{row.name}</td>
                          <td className="px-4 py-3 font-mono text-xs">{row.displayPrefix}••••</td>
                          <td className="px-4 py-3 text-muted">
                            {formatDay(row.createdAt)}
                            <span className="block text-xs">
                              {row.createdBy ?? "—"} · {row.createdVia === "cli" ? "CLI" : "dashboard"}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-muted">
                            {usage.isPending ? "…" : u?.last_used_at ? formatDayTime(u.last_used_at) : usage.isError ? "—" : "Never"}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {usage.isPending ? "…" : usage.isError ? "—" : formatCount(u?.requests_today ?? 0)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Button size="sm" variant="ghost" className="h-8 px-2 text-danger" onClick={() => setRevoking(row)}>
                              Revoke
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })}

      {revoking && <RevokeDialog projectId={projectId} row={revoking} onClose={() => setRevoking(null)} />}
      <KeyModal shown={shown} onClose={() => setShown(null)} model={model} {...origins} />
    </div>
  );
}
