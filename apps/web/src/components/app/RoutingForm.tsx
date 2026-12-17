"use client";

import type { Plan } from "@routy/shared";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { updateEnvironmentAction } from "@/app/(app)/_actions/project";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/Dialog";
import { helpClass, inputClass, labelClass } from "@/components/ui/fields";
import {
  type Mode,
  type RoutingAvailability,
  type Strategy,
  needsProductionConfirm,
  parseSpendCap,
  routingPaused,
} from "@/lib/routing";
import { cn } from "@/lib/utils";

const MODE_OPTIONS: { mode: Mode; title: string; badge?: string; text: string }[] = [
  {
    mode: "shadow",
    title: "Shadow",
    badge: "Recommended to start",
    text: "Your app gets exactly the model it asks for. Routy records which cheaper model it would have picked, so you can see the saving first.",
  },
  {
    mode: "auto",
    title: "Routing",
    badge: "Pro",
    text: "Routy sends each request to the cheapest model that should do as well as the one you asked for, and falls back to your model if anything fails.",
  },
  { mode: "passthrough", title: "Passthrough", text: "No routing and no savings analysis. Routy only tracks spend and latency." },
];

const STRATEGY_OPTIONS: { strategy: Strategy; title: string; text: string }[] = [
  { strategy: "balanced", title: "Balanced", text: "Saves where quality holds up; the default." },
  { strategy: "cheapest", title: "Cheapest", text: "Picks the lowest-cost model that passes the quality guard." },
  { strategy: "quality_first", title: "Quality first", text: "Switches only when the cheaper model is a very close match." },
];

export interface RoutingFormProps {
  projectId: string;
  environment: { id: string; name: string; mode: Mode; strategy: Strategy; dailySpendCapUsd: number | null };
  plan: Plan;
  routing: RoutingAvailability;
  canEdit: boolean;
}

/** Routing settings for one environment (2.5.6). */
export function RoutingForm({ projectId, environment, plan, routing, canEdit }: RoutingFormProps) {
  const [mode, setMode] = useState<Mode>(environment.mode);
  const [strategy, setStrategy] = useState<Strategy>(environment.strategy);
  const [cap, setCap] = useState(environment.dailySpendCapUsd === null ? "" : String(environment.dailySpendCapUsd));
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  // Keeping `auto` is always allowed (C8: a plan drop never changes the mode).
  const autoSelectable = routing.enabled || environment.mode === "auto";

  const save = () => {
    const parsed = parseSpendCap(cap);
    if (!parsed.ok) return setError(parsed.message);
    setError(null);
    start(async () => {
      const r = await updateEnvironmentAction({ projectId, environmentId: environment.id, mode, strategy, dailySpendCapUsd: parsed.value });
      if (r.ok) toast.success(r.changed ? "Saved. Takes effect within seconds." : "No changes to save.");
      else setError(r.error);
    });
  };

  return (
    <form
      className="grid max-w-3xl gap-8"
      onSubmit={(e) => {
        e.preventDefault();
        if (needsProductionConfirm(environment.name, environment.mode, mode)) setConfirming(true);
        else save();
      }}
    >
      {routingPaused(plan, environment.mode) && (
        <p role="status" className="rounded-lg border border-amber/40 bg-amber/10 p-4 text-sm text-amber">
          Routing is paused because the Pro trial ended.{" "}
          <Link href="/billing" className="font-medium underline underline-offset-4">
            Upgrade to resume.
          </Link>
        </p>
      )}

      <fieldset className="grid gap-3" disabled={!canEdit}>
        <legend className="mb-3 text-base font-semibold">Mode</legend>
        {MODE_OPTIONS.map((o) => {
          const disabled = o.mode === "auto" && !autoSelectable;
          return (
            <label
              key={o.mode}
              className={cn(
                "flex gap-3 rounded-lg border p-4",
                mode === o.mode ? "border-sage/60 bg-sage/5" : "border-line",
                disabled ? "cursor-not-allowed opacity-70" : "cursor-pointer hover:border-line-strong",
              )}
            >
              <input
                type="radio"
                name="mode"
                value={o.mode}
                checked={mode === o.mode}
                disabled={disabled}
                onChange={() => setMode(o.mode)}
                className="mt-1 accent-[var(--color-sage)]"
                aria-describedby={`mode-${o.mode}-text`}
              />
              <span className="grid gap-1">
                <span className="flex flex-wrap items-center gap-2 font-medium">
                  {o.title}
                  {o.badge && <span className="rounded border border-sage/40 px-1.5 py-0.5 text-[11px] font-medium text-sage">{o.badge}</span>}
                </span>
                <span id={`mode-${o.mode}-text`} className="text-sm text-muted">
                  {o.text}
                </span>
                {disabled && !routing.enabled && (
                  <span className="text-sm">
                    {routing.reason === "upgrade" ? (
                      <>
                        Pro feature.{" "}
                        <Link href="/billing" className="font-medium text-sage underline underline-offset-4">
                          Upgrade
                        </Link>
                      </>
                    ) : (
                      "Coming soon"
                    )}
                  </span>
                )}
              </span>
            </label>
          );
        })}
      </fieldset>

      {mode === "auto" && (
        <fieldset className="grid gap-2" disabled={!canEdit}>
          <legend className="mb-2 text-base font-semibold">Strategy</legend>
          {STRATEGY_OPTIONS.map((o) => (
            <label key={o.strategy} className="flex cursor-pointer items-baseline gap-3 text-sm">
              <input
                type="radio"
                name="strategy"
                value={o.strategy}
                checked={strategy === o.strategy}
                onChange={() => setStrategy(o.strategy)}
                className="accent-[var(--color-sage)]"
              />
              <span>
                <span className="font-medium">{o.title}</span> <span className="text-muted">{o.text}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}

      <label className="grid max-w-xs gap-1.5">
        <span className={labelClass}>Daily spend cap ($)</span>
        <input
          className={inputClass}
          inputMode="decimal"
          value={cap}
          disabled={!canEdit}
          placeholder="No cap"
          onChange={(e) => setCap(e.target.value)}
          aria-describedby="spend-cap-help"
        />
        <span id="spend-cap-help" className={helpClass}>
          Routy returns 429 for this environment after this much estimated spend in a UTC day (05:30 IST reset).
        </span>
      </label>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {canEdit ? (
        <div>
          <Button type="submit" variant="primary" size="sm" disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </Button>
        </div>
      ) : (
        <p className="text-sm text-muted">Only owners and admins can change routing settings.</p>
      )}

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent title="Turn on routing in production?" description="We suggest trying staging first.">
          <div className="flex justify-end gap-2">
            <DialogClose asChild>
              <Button size="sm" variant="ghost">
                Cancel
              </Button>
            </DialogClose>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                setConfirming(false);
                save();
              }}
            >
              Turn on
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </form>
  );
}
