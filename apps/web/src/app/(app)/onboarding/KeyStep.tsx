"use client";

import { ENVIRONMENTS, type EnvironmentName } from "@routy/shared";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createKeyAction } from "@/app/(app)/_actions/project";
import { KeyModal, type ShownKey, Snippet } from "@/components/app/KeyModal";
import { type KeyOrigins, useSnippetModel } from "@/components/app/KeysPanel";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { type ConfiguredProvider, agentPrompt } from "@/lib/snippets";

/** Step 3 (2.5.1): create a key for one environment, or hand the job to an AI agent. */
export function KeyStep({
  projectId,
  slug,
  providers,
  origins,
}: {
  projectId: string;
  slug: string;
  providers: ConfiguredProvider[];
  origins: KeyOrigins;
}) {
  const router = useRouter();
  const [environment, setEnvironment] = useState<EnvironmentName>("development");
  const [shown, setShown] = useState<ShownKey | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const model = useSnippetModel(providers);
  const next = `/onboarding?project=${encodeURIComponent(slug)}&step=4&env=${environment}`;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section aria-labelledby="key-env" className="grid content-start gap-4 rounded-lg border border-line p-5">
        <h2 id="key-env" className="text-base font-semibold">
          Environment
        </h2>
        <div role="radiogroup" aria-labelledby="key-env" className="grid gap-2">
          {ENVIRONMENTS.map((env) => (
            <label
              key={env}
              className={cn(
                "flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2.5 text-sm capitalize",
                environment === env ? "border-sage/60 bg-sage/5" : "border-line hover:border-line-strong",
              )}
            >
              <input
                type="radio"
                name="environment"
                value={env}
                checked={environment === env}
                onChange={() => setEnvironment(env)}
                className="accent-[var(--color-sage)]"
              />
              {env}
            </label>
          ))}
        </div>
        <p className="text-xs text-muted">Use production to see real savings.</p>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div>
          <Button
            variant="primary"
            size="sm"
            disabled={pending}
            onClick={() => {
              setError(null);
              start(async () => {
                const r = await createKeyAction({ projectId, environment });
                if (r.ok) setShown({ key: r.created.key, environment: r.created.environment });
                else setError(r.error);
              });
            }}
          >
            {pending ? "Creating…" : "Create key"}
          </Button>
        </div>
      </section>

      <section aria-labelledby="agent" className="grid content-start gap-3 rounded-lg border border-line p-5">
        <h2 id="agent" className="text-base font-semibold">
          Or let your AI agent do it
        </h2>
        <Snippet code={agentPrompt(origins.appOrigin)} label="prompt" />
        <p className="text-xs text-muted">Run it in the root of your app&apos;s repo in Claude Code, Cursor or Codex. You&apos;ll approve one link.</p>
        <div>
          <Button size="sm" variant="ghost" className="px-0" onClick={() => router.push(next)}>
            Next: wait for the first request →
          </Button>
        </div>
      </section>

      <KeyModal
        shown={shown}
        model={model}
        {...origins}
        onClose={() => {
          setShown(null);
          router.push(next);
        }}
      />
    </div>
  );
}
