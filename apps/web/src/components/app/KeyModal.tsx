"use client";

import * as Tabs from "@radix-ui/react-tabs";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/CopyButton";
import { Dialog, DialogContent } from "@/components/ui/Dialog";
import { type SnippetModel, agentPrompt, keySnippets } from "@/lib/snippets";

export interface ShownKey {
  key: string;
  environment: string;
}

export function Snippet({ code, label }: { code: string; label: string }) {
  return (
    <div className="overflow-hidden rounded-md border border-line bg-panel-2">
      <div className="flex items-center justify-between border-b border-line px-3 py-1.5">
        <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-muted">{label}</span>
        <CopyButton value={code} label={`Copy ${label}`} />
      </div>
      <pre className="overflow-x-auto px-3 py-2.5 font-mono text-[12.5px] leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

const TAB = "rounded px-2.5 py-1 text-xs font-medium text-muted data-[state=active]:bg-sage data-[state=active]:text-black hover:text-paper";

/**
 * The key modal (2.5.5). It can only be closed after ticking "I've copied my key"; the parent
 * drops the plaintext from its state in onClose, so the key is never shown again.
 */
export function KeyModal({
  shown,
  onClose,
  apiOrigin,
  appOrigin,
  model,
}: {
  shown: ShownKey | null;
  onClose: () => void;
  apiOrigin: string;
  appOrigin: string;
  model: SnippetModel;
}) {
  const [copied, setCopied] = useState(false);
  if (!shown) return null;
  const s = keySnippets({ apiOrigin, key: shown.key, model: model.model });
  const close = () => {
    setCopied(false);
    onClose();
  };

  return (
    <Dialog open>
      <DialogContent title={`Your ${shown.environment} key`} closable={false} className="max-w-2xl">
        <div className="grid gap-4">
          <div className="flex items-center gap-2 rounded-md border border-sage/40 bg-sage/5 p-3">
            <code data-testid="new-key" className="min-w-0 flex-1 break-all font-mono text-sm">
              {shown.key}
            </code>
            <CopyButton value={shown.key} label="Copy key" />
          </div>
          <p className="text-sm font-medium text-amber">Copy it now. You won&apos;t see it again.</p>

          <Tabs.Root defaultValue="env-openai" className="grid gap-3">
            <Tabs.List aria-label="How to use this key" className="flex flex-wrap gap-1 rounded-md border border-line p-1">
              <Tabs.Trigger value="env-openai" className={TAB}>.env (OpenAI SDK)</Tabs.Trigger>
              <Tabs.Trigger value="env-anthropic" className={TAB}>.env (Anthropic SDK)</Tabs.Trigger>
              <Tabs.Trigger value="python" className={TAB}>Python</Tabs.Trigger>
              <Tabs.Trigger value="node" className={TAB}>Node</Tabs.Trigger>
              <Tabs.Trigger value="curl" className={TAB}>curl</Tabs.Trigger>
              <Tabs.Trigger value="agent" className={TAB}>AI agent</Tabs.Trigger>
            </Tabs.List>
            <Tabs.Content value="env-openai" className="grid gap-2">
              <Snippet code={s.envOpenai} label=".env" />
              <p className="text-xs text-muted">The official OpenAI SDKs (Python, Node) read these. Keep your model names; nothing else changes.</p>
            </Tabs.Content>
            <Tabs.Content value="env-anthropic" className="grid gap-2">
              <Snippet code={s.envAnthropic} label=".env" />
              <p className="text-xs text-muted">No /v1 at the end: the SDK adds it.</p>
            </Tabs.Content>
            <Tabs.Content value="python">
              <Snippet code={s.python} label="python" />
            </Tabs.Content>
            <Tabs.Content value="node">
              <Snippet code={s.node} label="node" />
            </Tabs.Content>
            <Tabs.Content value="curl" className="grid gap-2">
              <Snippet code={s.curl} label="curl" />
              {model.note && <p className="text-xs text-muted">{model.note}</p>}
            </Tabs.Content>
            <Tabs.Content value="agent" className="grid gap-2">
              <Snippet code={agentPrompt(appOrigin)} label="prompt" />
              <p className="text-xs text-muted">
                Run it in the root of your app&apos;s repo in Claude Code, Cursor or Codex. You&apos;ll approve one link.
              </p>
            </Tabs.Content>
          </Tabs.Root>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={copied} onChange={(e) => setCopied(e.target.checked)} className="size-4 accent-[var(--color-sage)]" />
              I&apos;ve copied my key
            </label>
            <Button variant="primary" size="sm" disabled={!copied} onClick={close}>
              Done
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
