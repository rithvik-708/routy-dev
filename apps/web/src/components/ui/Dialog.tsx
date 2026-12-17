"use client";

import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

export function DialogContent({
  title,
  description,
  children,
  className,
  closable = true,
  ...props
}: {
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  /** false: no X, Escape or outside click (e.g. the key modal). */
  closable?: boolean;
} & Omit<React.ComponentProps<typeof D.Content>, "title">) {
  const block = (e: Event) => e.preventDefault();
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" />
      <D.Content
        {...props}
        onEscapeKeyDown={closable ? props.onEscapeKeyDown : block}
        onPointerDownOutside={closable ? props.onPointerDownOutside : block}
        onInteractOutside={closable ? props.onInteractOutside : block}
        className={cn(
          "app-theme fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border border-line-strong bg-panel p-5 text-paper shadow-2xl sm:p-6",
          className,
        )}
      >
        <div className="flex items-start justify-between gap-4">
          <D.Title className="font-heading text-lg font-semibold">{title}</D.Title>
          {closable && (
            <D.Close aria-label="Close" className="rounded p-1 text-muted hover:text-paper">
              <X className="size-4" />
            </D.Close>
          )}
        </div>
        {description ? (
          <D.Description className="mt-1.5 text-sm text-muted">{description}</D.Description>
        ) : (
          <D.Description className="sr-only">{title}</D.Description>
        )}
        <div className="mt-4">{children}</div>
      </D.Content>
    </D.Portal>
  );
}
