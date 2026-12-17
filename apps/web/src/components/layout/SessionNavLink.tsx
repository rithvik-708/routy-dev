"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/Button";
import { SIGNED_IN_HINT_COOKIE } from "@/lib/supabase/config";

function hasSignedInHint(): boolean {
  return document.cookie.split("; ").some((c) => c === `${SIGNED_IN_HINT_COOKIE}=1`);
}

const subscribe = () => () => {};

/**
 * "Sign in" for visitors, "Dashboard" when signed in (2.4a). Decided on the client after the
 * first render, so the landing stays static and never waits for it; shows "Sign in" until known.
 */
export function SessionNavLink({ className, onNavigate }: { className?: string; onNavigate?: () => void }) {
  // Server snapshot (and the static HTML) is "signed out"; the client reads the hint cookie.
  const signedIn = useSyncExternalStore(subscribe, hasSignedInHint, () => false);
  return (
    <Button asChild variant="ghost" size="sm" className={className}>
      <Link href={signedIn ? "/projects" : "/login"} onClick={onNavigate} prefetch={false}>
        {signedIn ? "Dashboard" : "Sign in"}
      </Link>
    </Button>
  );
}
