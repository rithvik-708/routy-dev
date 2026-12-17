import type { Metadata } from "next";
import { CliSessions } from "@/components/app/CliSessions";
import { Button } from "@/components/ui/Button";
import { getDb } from "@/db/client";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requirePageAccess } from "@/server/access";
import { listCliSessions } from "@/server/cli-auth";
import { signOut } from "../actions";

export const metadata: Metadata = { title: "Account" };

const METHOD_LABEL: Record<string, string> = { google: "Google", github: "GitHub", email: "Email link" };

export default async function AccountPage() {
  const { user } = await requirePageAccess({ role: "member" }, "/account");
  const supabase = await createSupabaseServerClient();
  const { data } = (await supabase?.auth.getUser()) ?? { data: null };
  const methods = [...new Set((data?.user?.identities ?? []).map((i) => METHOD_LABEL[i.provider] ?? i.provider))];
  const support = process.env.ROUTY_SUPPORT_EMAIL;
  const sessions = await listCliSessions(getDb(), user.id);

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-10 sm:px-8">
      <h1 className="text-2xl font-bold tracking-tight">Account</h1>
      <dl className="mt-8 divide-y divide-line rounded-lg border border-line bg-panel text-sm">
        <Row label="Name">{user.name ?? "–"}</Row>
        <Row label="Email">{user.email}</Row>
        <Row label="Sign-in methods">{methods.length ? methods.join(", ") : "–"}</Row>
      </dl>
      <section className="mt-10 grid gap-3" aria-labelledby="cli-sessions">
        <h2 id="cli-sessions" className="text-base font-semibold">
          CLI sessions
        </h2>
        <CliSessions sessions={sessions} />
      </section>
      <form action={signOut} className="mt-8">
        <Button type="submit" variant="secondary" size="sm">
          Sign out
        </Button>
      </form>
      <section className="mt-12">
        <h2 className="text-base font-semibold">Delete account</h2>
        <p className="mt-1 text-sm text-muted">
          {support ? (
            <>
              Email us at{" "}
              <a className="text-paper underline underline-offset-2" href={`mailto:${support}`}>
                {support}
              </a>
              .
            </>
          ) : (
            "Email us and we'll delete it."
          )}
        </p>
      </section>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 px-5 py-4 sm:grid-cols-[12rem_1fr]">
      <dt className="text-muted">{label}</dt>
      <dd className="break-all">{children}</dd>
    </div>
  );
}
