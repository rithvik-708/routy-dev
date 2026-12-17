import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DEFAULT_AFTER_LOGIN, safeNextPath } from "@/lib/safe-next";
import { getSessionUser } from "@/server/access";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

const ERRORS: Record<string, string> = {
  link: "That sign-in link didn't work. It may have expired or been opened in another browser. Request a new one.",
  account: "We couldn't finish setting up your account. Try again, or email us if it keeps happening.",
  google_unavailable: "Google sign-in isn't available right now. Use GitHub or an email link.",
  github_unavailable: "GitHub sign-in isn't available right now. Use Google or an email link.",
  not_configured: "Sign-in isn't set up on this server yet.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = safeNextPath(typeof params.next === "string" ? params.next : null);
  if (await getSessionUser()) redirect(next ?? DEFAULT_AFTER_LOGIN);
  const error = typeof params.error === "string" ? (ERRORS[params.error] ?? null) : null;

  return (
    <div className="w-full max-w-sm space-y-8">
      <h1 className="text-center text-2xl font-bold tracking-tight">Sign in to Routy</h1>
      <LoginForm next={next} error={error} />
      <p className="text-center text-xs leading-relaxed text-muted">
        New here? Signing in creates your account. Free plan, no card.
        <br />
        <Link href="/legal/terms" className="underline underline-offset-2 hover:text-paper">
          Terms
        </Link>{" "}
        ·{" "}
        <Link href="/legal/privacy" className="underline underline-offset-2 hover:text-paper">
          Privacy
        </Link>
      </p>
    </div>
  );
}
