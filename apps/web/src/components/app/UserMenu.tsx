"use client";

import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { BookOpen, CreditCard, LogOut, User } from "lucide-react";
import Link from "next/link";
import { signOut } from "@/app/(app)/actions";

const item =
  "flex cursor-pointer items-center gap-2 rounded px-2.5 py-2 text-sm text-paper outline-none data-[highlighted]:bg-sage/10 [&_svg]:size-4 [&_svg]:text-muted";

export function UserMenu({ email, name }: { email: string; name: string | null }) {
  const initial = (name ?? email).trim().charAt(0).toUpperCase();
  return (
    <Dropdown.Root>
      <Dropdown.Trigger
        aria-label="Account menu"
        className="grid size-9 place-items-center rounded-full border border-line-strong bg-panel-2 text-sm font-semibold text-paper hover:border-sage/50"
      >
        {initial}
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content
          align="end"
          sideOffset={8}
          className="app-theme z-50 min-w-56 rounded-md border border-line-strong bg-panel p-1 shadow-xl"
        >
          <div className="px-2.5 py-2 text-xs text-muted">
            <div className="truncate font-medium text-paper">{name ?? email}</div>
            {name && <div className="truncate">{email}</div>}
          </div>
          <Dropdown.Separator className="my-1 h-px bg-line" />
          <Dropdown.Item asChild className={item}>
            <Link href="/account">
              <User /> Account
            </Link>
          </Dropdown.Item>
          <Dropdown.Item asChild className={item}>
            <Link href="/billing">
              <CreditCard /> Billing
            </Link>
          </Dropdown.Item>
          <Dropdown.Item asChild className={item}>
            <a href="/agent-setup.md" target="_blank" rel="noopener">
              <BookOpen /> Docs
            </a>
          </Dropdown.Item>
          <Dropdown.Separator className="my-1 h-px bg-line" />
          <Dropdown.Item className={item} onSelect={() => void signOut()}>
            <LogOut /> Sign out
          </Dropdown.Item>
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
