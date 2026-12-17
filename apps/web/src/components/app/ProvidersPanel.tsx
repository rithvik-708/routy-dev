"use client";

import { CUSTOM_SLUG_RE, ENVIRONMENTS, type MaxTokensField, PRESETS, type ProviderId } from "@routy/shared";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  type ProviderInput,
  addProviderAction,
  deleteProviderAction,
  replaceProviderAction,
  setProviderStatusAction,
} from "@/app/(app)/_actions/project";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/Dialog";
import { helpClass, inputClass, labelClass } from "@/components/ui/fields";
import { formatDay } from "@/lib/format";
import { cn } from "@/lib/utils";

/** A row of the Providers table, as the server lists it (never any key material but last4). */
export interface ProviderRow {
  id: string;
  provider: ProviderId;
  slug: string;
  displayName: string;
  environment: string | null;
  last4: string;
  status: "active" | "disabled";
  lastVerifiedAt: string | null;
  addedBy: string | null;
  createdAt: string;
}

const scopeLabel = (environment: string | null) => environment ?? "All environments";

function StatusCell({ row }: { row: ProviderRow }) {
  if (row.status === "disabled") return <span className="text-muted">Disabled</span>;
  if (row.lastVerifiedAt) return <span className="text-sage">Verified ✓ {formatDay(row.lastVerifiedAt)}</span>;
  return <span className="text-amber">Not verified</span>;
}

function ProviderBadge({ name }: { name: string }) {
  return (
    <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded bg-sage/15 font-mono text-[11px] font-semibold uppercase text-sage">
      {name.slice(0, 1)}
    </span>
  );
}

/** Add form (2.5.4). Keeps the typed key only until it's saved or the form is left. */
function AddProviderForm({ projectId, defaultScope, onSaved }: { projectId: string; defaultScope: string; onSaved: () => void }) {
  const [provider, setProvider] = useState<ProviderId>("openai");
  const [apiKey, setApiKey] = useState("");
  const [scope, setScope] = useState(defaultScope);
  const [slug, setSlug] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [maxTokensField, setMaxTokensField] = useState<MaxTokensField>("max_tokens");
  const [error, setError] = useState<string | null>(null);
  const [unreachable, setUnreachable] = useState(false);
  const [pending, start] = useTransition();
  const custom = provider === "custom";
  const slugInvalid = custom && slug !== "" && !CUSTOM_SLUG_RE.test(slug);

  const submit = (force: boolean) => {
    setError(null);
    const input: ProviderInput = {
      projectId,
      provider,
      apiKey,
      scope,
      force,
      ...(custom ? { slug, baseUrl, maxTokensField } : {}),
    };
    start(async () => {
      const r = await addProviderAction(input);
      if (r.ok) {
        setApiKey("");
        setUnreachable(false);
        toast.success(r.verified ? "Key verified and saved." : "Key saved. It isn't verified yet.");
        onSaved();
      } else {
        setError(r.error);
        setUnreachable(Boolean(r.unreachable));
      }
    });
  };

  return (
    <form
      className="grid gap-4 rounded-lg border border-line p-4 sm:grid-cols-2 sm:p-5"
      onSubmit={(e) => {
        e.preventDefault();
        submit(false);
      }}
    >
      <label className="grid gap-1.5">
        <span className={labelClass}>Provider</span>
        <select
          className={inputClass}
          value={provider}
          onChange={(e) => {
            setProvider(e.target.value as ProviderId);
            setUnreachable(false);
            setError(null);
          }}
        >
          {PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.selectLabel}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1.5">
        <span className={labelClass}>Scope</span>
        <select className={inputClass} value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="all">All environments</option>
          {ENVIRONMENTS.map((env) => (
            <option key={env} value={env}>
              {env}
            </option>
          ))}
        </select>
      </label>
      {custom && (
        <>
          <label className="grid gap-1.5">
            <span className={labelClass}>Slug</span>
            <input
              className={inputClass}
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase())}
              placeholder="my-provider"
              required
              maxLength={30}
              aria-invalid={slugInvalid}
              aria-describedby="provider-slug-help"
            />
            <span id="provider-slug-help" className={cn(helpClass, slugInvalid && "text-danger")}>
              Lowercase letters, digits and dashes. Your app calls models as {slug || "slug"}/model-name.
            </span>
          </label>
          <label className="grid gap-1.5">
            <span className={labelClass}>Base URL</span>
            <input
              className={inputClass}
              type="url"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://llm.example.com/v1"
              required
            />
            <span className={helpClass}>OpenAI-compatible, https only.</span>
          </label>
          <label className="grid gap-1.5">
            <span className={labelClass}>Max-tokens field</span>
            <select className={inputClass} value={maxTokensField} onChange={(e) => setMaxTokensField(e.target.value as MaxTokensField)}>
              <option value="max_tokens">max_tokens</option>
              <option value="max_completion_tokens">max_completion_tokens</option>
            </select>
          </label>
        </>
      )}
      <label className={cn("grid gap-1.5", !custom && "sm:col-span-2")}>
        <span className={labelClass}>API key</span>
        <input
          className={cn(inputClass, "font-mono")}
          type="password"
          name="provider-api-key"
          autoComplete="off"
          spellCheck={false}
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          required
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-danger sm:col-span-2">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Button type="submit" variant="primary" size="sm" disabled={pending || apiKey.trim() === "" || slugInvalid}>
          {pending ? "Checking the key…" : "Save key"}
        </Button>
        {unreachable && (
          <Button type="button" size="sm" disabled={pending} onClick={() => submit(true)}>
            Save anyway
          </Button>
        )}
      </div>
    </form>
  );
}

function ReplaceDialog({ projectId, row, onClose }: { projectId: string; row: ProviderRow; onClose: () => void }) {
  const [apiKey, setApiKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [unreachable, setUnreachable] = useState(false);
  const [pending, start] = useTransition();
  const submit = (force: boolean) =>
    start(async () => {
      const r = await replaceProviderAction({ projectId, credentialId: row.id, apiKey, force });
      if (r.ok) {
        toast.success(r.verified ? "Key replaced and verified." : "Key replaced. It isn't verified yet.");
        onClose();
      } else {
        setError(r.error);
        setUnreachable(Boolean(r.unreachable));
      }
    });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={`Replace the ${row.displayName} key`} description={`Scope: ${scopeLabel(row.environment)}. The old key stops being used as soon as you save.`}>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit(false);
          }}
        >
          <label className="grid gap-1.5">
            <span className={labelClass}>New API key</span>
            <input
              className={cn(inputClass, "font-mono")}
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              required
              autoFocus
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <DialogClose asChild>
              <Button size="sm" variant="ghost">
                Cancel
              </Button>
            </DialogClose>
            {unreachable && (
              <Button size="sm" disabled={pending} onClick={() => submit(true)}>
                Save anyway
              </Button>
            )}
            <Button type="submit" size="sm" variant="primary" disabled={pending || apiKey.trim() === ""}>
              {pending ? "Checking the key…" : "Replace key"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({ projectId, row, onClose }: { projectId: string; row: ProviderRow; onClose: () => void }) {
  const [pending, start] = useTransition();
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={`Delete the ${row.displayName} key?`}
        description={`Scope: ${scopeLabel(row.environment)}. Requests that need this provider will fail until you add a key again.`}
      >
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
                const r = await deleteProviderAction({ projectId, credentialId: row.id });
                if (r.ok) {
                  toast.success("Key deleted.");
                  onClose();
                } else toast.error(r.error);
              })
            }
          >
            Delete key
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ProvidersTable({ projectId, rows, canEdit }: { projectId: string; rows: ProviderRow[]; canEdit: boolean }) {
  const [dialog, setDialog] = useState<{ kind: "replace" | "delete"; row: ProviderRow } | null>(null);
  const [pending, start] = useTransition();
  const toggle = (row: ProviderRow) =>
    start(async () => {
      const status = row.status === "active" ? "disabled" : "active";
      const r = await setProviderStatusAction({ projectId, credentialId: row.id, status });
      if (r.ok) toast.success(status === "active" ? "Key enabled." : "Key disabled.");
      else toast.error(r.error);
    });

  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead className="border-b border-line text-xs uppercase tracking-wide text-muted">
          <tr>
            <th className="px-4 py-2.5 font-medium">Provider</th>
            <th className="px-4 py-2.5 font-medium">Slug</th>
            <th className="px-4 py-2.5 font-medium">Scope</th>
            <th className="px-4 py-2.5 font-medium">Key</th>
            <th className="px-4 py-2.5 font-medium">Status</th>
            <th className="px-4 py-2.5 font-medium">Added by</th>
            <th className="px-4 py-2.5 font-medium">Added</th>
            {canEdit && (
              <th className="px-4 py-2.5 font-medium">
                <span className="sr-only">Actions</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-b border-line last:border-0">
              <td className="px-4 py-3">
                <span className="flex items-center gap-2 font-medium">
                  <ProviderBadge name={row.displayName} />
                  {row.displayName}
                </span>
              </td>
              <td className="px-4 py-3 font-mono text-xs">{row.slug}</td>
              <td className="px-4 py-3">{scopeLabel(row.environment)}</td>
              <td className="px-4 py-3 font-mono text-xs">••••{row.last4}</td>
              <td className="px-4 py-3">
                <StatusCell row={row} />
              </td>
              <td className="px-4 py-3 text-muted">{row.addedBy ?? "—"}</td>
              <td className="px-4 py-3 text-muted">{formatDay(row.createdAt)}</td>
              {canEdit && (
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" className="h-8 px-2" onClick={() => setDialog({ kind: "replace", row })}>
                      Replace key
                    </Button>
                    <Button size="sm" variant="ghost" className="h-8 px-2" disabled={pending} onClick={() => toggle(row)}>
                      {row.status === "active" ? "Disable" : "Enable"}
                    </Button>
                    <Button size="sm" variant="ghost" className="h-8 px-2 text-danger" onClick={() => setDialog({ kind: "delete", row })}>
                      Delete
                    </Button>
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {dialog?.kind === "replace" && <ReplaceDialog projectId={projectId} row={dialog.row} onClose={() => setDialog(null)} />}
      {dialog?.kind === "delete" && <DeleteDialog projectId={projectId} row={dialog.row} onClose={() => setDialog(null)} />}
    </div>
  );
}

/**
 * The Providers component (2.5.4), used on /p/[slug]/providers and in onboarding step 2.
 * `afterSaveHref` moves on (onboarding) once a key is saved.
 */
export function ProvidersPanel({
  projectId,
  rows,
  canEdit,
  afterSaveHref,
  showTable = true,
}: {
  projectId: string;
  rows: ProviderRow[];
  canEdit: boolean;
  afterSaveHref?: string;
  showTable?: boolean;
}) {
  const router = useRouter();
  return (
    <div className="grid gap-6">
      {showTable &&
        (rows.length > 0 ? (
          <ProvidersTable projectId={projectId} rows={rows} canEdit={canEdit} />
        ) : (
          <p className="rounded-lg border border-dashed border-line-strong p-6 text-sm text-muted">
            No provider keys yet. Routy calls your provider with your own key.
          </p>
        ))}
      {canEdit ? (
        <section aria-labelledby="add-provider">
          <h2 id="add-provider" className="mb-3 text-base font-semibold">
            Add a provider key
          </h2>
          <AddProviderForm
            projectId={projectId}
            defaultScope="all"
            onSaved={() => (afterSaveHref ? router.push(afterSaveHref) : router.refresh())}
          />
        </section>
      ) : (
        <p className="text-sm text-muted">Only owners and admins can change provider keys.</p>
      )}
    </div>
  );
}
