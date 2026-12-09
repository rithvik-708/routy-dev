"use client";

import * as Accordion from "@radix-ui/react-accordion";
import { Plus } from "lucide-react";
import type { FaqItem } from "@/types";

export function FaqAccordion({ items }: { items: FaqItem[] }) {
  return (
    <Accordion.Root type="single" collapsible defaultValue="item-0" className="border-t border-line">
      {items.map((item, i) => (
        <Accordion.Item key={item.q} value={`item-${i}`} className="group border-b border-line">
          <Accordion.Header>
            <Accordion.Trigger className="flex w-full items-center gap-5 py-5 text-left transition-colors hover:text-sage-light">
              <span className="font-mono text-xs text-muted">{String(i + 1).padStart(2, "0")}</span>
              <span className="flex-1 font-heading text-[17px] font-semibold tracking-[-0.01em] text-paper sm:text-lg">{item.q}</span>
              <span className="grid size-7 shrink-0 place-items-center rounded-md border border-line text-muted transition-[transform,color,border-color] duration-300 group-data-[state=open]:rotate-45 group-data-[state=open]:border-sage/50 group-data-[state=open]:text-sage">
                <Plus className="size-4" />
              </span>
            </Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Content className="overflow-hidden data-[state=closed]:animate-[accordion-up_220ms_ease-out] data-[state=open]:animate-[accordion-down_260ms_cubic-bezier(0.16,1,0.3,1)]">
            <p className="pb-6 pl-9 pr-10 text-[15px] leading-relaxed text-muted">{item.a}</p>
          </Accordion.Content>
        </Accordion.Item>
      ))}
    </Accordion.Root>
  );
}
