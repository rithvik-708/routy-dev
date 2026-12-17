import type { Metadata } from "next";
import { Button } from "@/components/ui/Button";
import { inputClass, labelClass } from "@/components/ui/fields";
import { getDb } from "@/db/client";
import { requirePageAccess } from "@/server/access";
import { deviceInfo, normaliseUserCode } from "@/server/cli-auth";
import { approveDevice, denyDevice } from "./actions";

export const metadata: Metadata = { title: "Approve a computer", robots: { index: false } };

const ERRORS: Record<string, string> = {
  invalid_code: "That code doesn't look right. It has 8 letters, like BCDF-GHJK.",
  expired: "This code has expired or was already used. Run the command again for a new one.",
};

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="w-full max-w-md rounded-xl border border-line-strong bg-panel p-6 sm:p-8">
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      <div className="mt-4 grid gap-4 text-sm">{children}</div>
    </div>
  );
}

function CodeForm({ value, error }: { value?: string; error?: string }) {
  return (
    <form method="get" className="grid gap-3">
      <label className="grid gap-1.5">
        <span className={labelClass}>Code shown in your terminal</span>
        <input name="code" defaultValue={value} className={`${inputClass} font-mono uppercase tracking-widest`} placeholder="XXXX-XXXX" autoComplete="off" required />
      </label>
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      <div>
        <Button type="submit" size="sm">
          Continue
        </Button>
      </div>
    </form>
  );
}

const ago = (iso: string) => {
  const n = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  return `${n} ${n === 1 ? "minute" : "minutes"}`;
};

/** /device (2.12.2): approve a `routy login`. The code may be prefilled; the user still presses Approve. */
export default async function DevicePage({ searchParams }: PageProps<"/device">) {
  const sp = await searchParams;
  const raw = typeof sp.code === "string" ? sp.code : "";
  const { user } = await requirePageAccess({ role: "member" }, raw ? `/device?code=${encodeURIComponent(raw)}` : "/device");

  if (sp.done === "approved") {
    return (
      <Card title="Computer approved">
        <p>You can go back to your terminal. The command continues by itself.</p>
      </Card>
    );
  }
  if (sp.done === "denied") {
    return (
      <Card title="Request denied">
        <p>That computer won&apos;t be signed in. If you didn&apos;t run `routy` yourself, nothing else is needed.</p>
      </Card>
    );
  }

  const error = typeof sp.error === "string" ? ERRORS[sp.error] : undefined;
  if (!raw) {
    return (
      <Card title="Approve a computer">
        <CodeForm error={error} />
      </Card>
    );
  }

  const code = normaliseUserCode(raw);
  const info = code ? await deviceInfo(getDb(), code) : null;
  if (!info || info.status !== "pending" || info.expired) {
    return (
      <Card title="Approve a computer">
        <CodeForm value={raw} error={!info ? (code ? "We don't know that code. Check it against your terminal." : ERRORS.invalid_code) : ERRORS.expired} />
      </Card>
    );
  }

  return (
    <Card title="Approve a computer">
      <p className="rounded-md border border-line bg-panel-2 px-3 py-2 text-center font-mono text-lg tracking-[0.3em]" data-testid="device-code">
        {info.userCode}
      </p>
      <p>
        A computer calling itself “{info.clientName}” (unverified name) wants to sign in to Routy as {user.email}. Requested {ago(info.createdAt)} ago
        from IP {info.requesterIp ?? "unknown"}. Only approve if you just ran <code className="font-mono">routy</code> yourself.
      </p>
      <div className="flex flex-wrap gap-2">
        <form action={approveDevice}>
          <input type="hidden" name="code" value={info.userCode} />
          <Button type="submit" variant="primary" size="sm">
            Approve
          </Button>
        </form>
        <form action={denyDevice}>
          <input type="hidden" name="code" value={info.userCode} />
          <Button type="submit" variant="ghost" size="sm">
            Deny
          </Button>
        </form>
      </div>
    </Card>
  );
}
