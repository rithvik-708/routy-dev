"use client";

import { Mail } from "lucide-react";
import { useActionState } from "react";
import { GithubIcon } from "@/components/ui/GithubIcon";
import { Button } from "@/components/ui/Button";
import { type EmailState, sendMagicLink, signInWithProvider } from "./actions";

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.8Z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1Z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.8 3.6-4.9 6.7-4.9Z" />
    </svg>
  );
}

export function LoginForm({ next, error }: { next: string | null; error: string | null }) {
  const [state, action, pending] = useActionState<EmailState, FormData>(sendMagicLink, { status: "idle" });

  if (state.status === "sent") {
    return (
      <div role="status" className="space-y-3 text-center">
        <Mail className="mx-auto size-8 text-sage" aria-hidden="true" />
        <h2 className="text-lg font-semibold">Check your email</h2>
        <p className="text-sm text-muted">
          We sent a sign-in link to <span className="text-paper">{state.email}</span>. Open it on this device.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <p role="alert" className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      <form action={signInWithProvider} className="grid gap-2">
        {next && <input type="hidden" name="next" value={next} />}
        <Button type="submit" name="provider" value="google" variant="secondary" className="w-full">
          <GoogleIcon /> Continue with Google
        </Button>
        <Button type="submit" name="provider" value="github" variant="secondary" className="w-full">
          <GithubIcon /> Continue with GitHub
        </Button>
      </form>

      <div className="flex items-center gap-3 text-xs text-muted" aria-hidden="true">
        <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
      </div>

      <form action={action} className="grid gap-2">
        {next && <input type="hidden" name="next" value={next} />}
        <label htmlFor="email" className="text-sm font-medium">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          placeholder="you@startup.com"
          className="h-11 rounded-md border border-line-strong bg-panel px-3 text-[15px] text-paper placeholder:text-muted focus-visible:border-sage"
        />
        {state.status === "error" && (
          <p role="alert" className="text-sm text-danger">
            {state.message}
          </p>
        )}
        <Button type="submit" variant="primary" className="mt-1 w-full" disabled={pending}>
          {pending ? "Sending…" : "Email me a sign-in link"}
        </Button>
      </form>
    </div>
  );
}
