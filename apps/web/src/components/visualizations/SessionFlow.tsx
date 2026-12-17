"use client";

import { Anchor, ArrowRightLeft, Shuffle } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { IllustrativeTag } from "@/components/ui/MonoLabel";
import { Panel, PanelHeader } from "@/components/ui/Section";
import { MODEL_TIERS, SESSION_MODES } from "@/lib/constants";
import { highlight, TOKEN_CLASS } from "@/lib/highlight";
import { cn } from "@/lib/utils";
import type { SessionAction, SessionMode, Tier } from "@/types";

const SESSION_ID = "session_8f2a";

const TIER_LETTER: Record<Tier, string> = { small: "B", medium: "A", large: "C" };

const ACTION_HEADER: Record<SessionAction, string> = {
  anchor: "anchor",
  retain: "retain",
  switch: "switch",
  independent: "none",
};

export function SessionFlow() {
  const [modeId, setModeId] = useState<SessionMode>("adaptive");
  const [selectedTurn, setSelectedTurn] = useState(1);
  const mode = SESSION_MODES.find((m) => m.id === modeId)!;
  const turn = mode.turns[selectedTurn - 1];
  const switches = mode.turns.filter((t, i) => i > 0 && t.tier !== mode.turns[i - 1].tier).length;

  const headers = [
    modeId !== "disabled" ? `x-routy-session-id: ${SESSION_ID}` : null,
    `x-routy-session-action: ${ACTION_HEADER[turn.action]}`,
  ]
    .filter(Boolean)
    .join("\n");

  return (
    <Panel className="overflow-hidden">
      <PanelHeader title={`${modeId === "disabled" ? "no session" : SESSION_ID} · coding agent`} right={<IllustrativeTag />} />

      <div className="grid lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        {/* Timeline */}
        <div className="border-line p-4 sm:p-6 lg:border-r">
          <div
            role="radiogroup"
            aria-label="Session affinity mode"
            className="grid grid-cols-3 gap-1 rounded-md border border-line bg-black/50 p-1"
          >
            {SESSION_MODES.map((m) => {
              const active = m.id === modeId;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setModeId(m.id)}
                  className={cn(
                    "relative h-10 rounded-sm text-sm font-medium transition-colors",
                    active ? "text-black" : "text-muted hover:text-paper",
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="session-mode-pill"
                      className="absolute inset-0 rounded-sm bg-sage"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    />
                  )}
                  <span className="relative">{m.label}</span>
                </button>
              );
            })}
          </div>
          <AnimatePresence mode="wait">
            <motion.p
              key={modeId}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="mt-3 min-h-10 text-sm leading-relaxed text-muted"
            >
              {mode.description}
            </motion.p>
          </AnimatePresence>

          <ol className="relative mt-5" aria-label="Session turns">
            <div aria-hidden className="absolute bottom-5 left-[15px] top-5 w-px bg-line" />
            {mode.turns.map((t, i) => {
              const prev = mode.turns[i - 1];
              const changed = Boolean(prev && prev.tier !== t.tier);
              const isSel = selectedTurn === t.turn;
              return (
                <li key={t.turn} className="relative">
                  <button
                    type="button"
                    onClick={() => setSelectedTurn(t.turn)}
                    aria-pressed={isSel}
                    aria-label={`Turn ${t.turn}: ${t.task}, ${MODEL_TIERS[t.tier].model}, action ${ACTION_HEADER[t.action]}${t.note ? `. ${t.note}` : ""}`}
                    className={cn(
                      "group grid w-full grid-cols-[32px_1fr_auto] items-center gap-3 rounded-md py-2 pr-2 text-left transition-colors",
                      isSel ? "bg-white/[0.04]" : "hover:bg-white/[0.02]",
                    )}
                  >
                    <motion.span
                      key={`${modeId}-dot-${t.turn}`}
                      initial={{ scale: 0.4, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ delay: i * 0.12, type: "spring", stiffness: 300, damping: 20 }}
                      className={cn(
                        "relative z-10 mx-auto grid size-[30px] place-items-center rounded-full border bg-black",
                        t.action === "switch" || (modeId === "disabled" && changed)
                          ? "border-amber/60 text-amber"
                          : "border-emerald/70 text-sage",
                      )}
                    >
                      {t.action === "anchor" ? (
                        <Anchor className="size-3.5" />
                      ) : t.action === "switch" ? (
                        <ArrowRightLeft className="size-3.5" />
                      ) : modeId === "disabled" ? (
                        <Shuffle className="size-3.5" />
                      ) : (
                        <span className="size-1.5 rounded-full bg-sage" />
                      )}
                    </motion.span>
                    <span className="min-w-0">
                      <span className="block font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
                        Turn {String(t.turn).padStart(2, "0")}
                      </span>
                      <span className="block truncate text-[15px] font-medium text-paper">{t.task}</span>
                      <AnimatePresence initial={false}>
                        {t.note && (
                          <motion.span
                            key={`${modeId}-${t.turn}-note`}
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: "auto" }}
                            exit={{ opacity: 0, height: 0 }}
                            className={cn(
                              "block overflow-hidden text-xs",
                              t.action === "switch" || (modeId === "disabled" && changed) ? "text-amber/90" : "text-muted",
                            )}
                          >
                            {t.note}
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </span>
                    <motion.span
                      key={`${modeId}-chip-${t.turn}`}
                      initial={{ opacity: 0, x: 10 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.06 + i * 0.12, type: "spring", stiffness: 220, damping: 22 }}
                      className={cn(
                        "inline-flex items-center gap-2 rounded-sm border px-2.5 py-1.5 font-mono text-[11px]",
                        t.tier === "medium"
                          ? "border-emerald/60 bg-emerald/15 text-sage-light"
                          : t.tier === "large"
                            ? "border-sage/40 bg-forest/30 text-paper"
                            : "border-line-strong bg-white/[0.03] text-paper/80",
                      )}
                    >
                      <span className="font-semibold">Model {TIER_LETTER[t.tier]}</span>
                      <span className="hidden text-muted sm:inline">{t.tier}</span>
                    </motion.span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>

        {/* Inspector */}
        <div className="flex flex-col border-t border-line p-4 sm:p-6 lg:border-t-0">
          <dl className="grid grid-cols-2 gap-3">
            <div className="rounded-md border border-line bg-black/40 p-3">
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">Model switches</dt>
              <dd className={cn("mt-1 font-heading text-2xl font-bold", switches === 0 ? "text-sage" : modeId === "disabled" ? "text-amber" : "text-paper")}>
                {switches}
              </dd>
            </div>
            <div className="rounded-md border border-line bg-black/40 p-3">
              <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">Unexplained</dt>
              <dd className={cn("mt-1 font-heading text-2xl font-bold", modeId === "disabled" && switches ? "text-amber" : "text-sage")}>
                {modeId === "disabled" ? switches : 0}
              </dd>
            </div>
          </dl>

          <p className="mt-5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
            Response headers · turn {String(turn.turn).padStart(2, "0")}
          </p>
          <AnimatePresence mode="wait">
            <motion.pre
              key={`${modeId}-${turn.turn}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              className="mt-2 overflow-x-auto rounded-md border border-line bg-black/60 p-3.5 font-mono text-[12px] leading-[1.8]"
            >
              <code>
                <span className="block text-muted">HTTP/1.1 200 OK</span>
                {highlight(headers, "http").map((line, i) => (
                  <span key={i} className="block min-w-max">
                    {line.map((tk, j) => (
                      <span key={j} className={TOKEN_CLASS[tk.type]}>
                        {tk.value}
                      </span>
                    ))}
                  </span>
                ))}
              </code>
            </motion.pre>
          </AnimatePresence>
          <p className="mt-3 text-xs leading-relaxed text-muted/80">
            Select a turn to inspect it. Header names and values are an illustrative example of how
            session actions surface to clients.
          </p>
        </div>
      </div>
    </Panel>
  );
}
