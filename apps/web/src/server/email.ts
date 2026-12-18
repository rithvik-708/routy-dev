import type { EmailContent } from "@/lib/emails";

/**
 * Transactional email through Resend's REST API (spec 2.16), plain fetch, no SDK. Sent only
 * when RESEND_API_KEY and ROUTY_EMAIL_DOMAIN are set; otherwise each send is skipped with a log
 * line. Never logs the API key or the email body.
 *
 * "One per event": every send carries an `Idempotency-Key` (Resend keeps keys 24 hours), so a
 * retried webhook or a cron run twice in a day sends once.
 */

export interface Mailer {
  send(to: string[], email: EmailContent, idempotencyKey: string): Promise<boolean>;
}

type Env = Readonly<Record<string, string | undefined>>;
const DOMAIN_RE = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i;

export function emailConfig(env: Env): { apiKey: string; from: string } | null {
  const apiKey = env.RESEND_API_KEY?.trim();
  const domain = env.ROUTY_EMAIL_DOMAIN?.trim();
  if (!apiKey || !domain || !DOMAIN_RE.test(domain)) return null;
  return { apiKey, from: `Routy <hello@${domain}>` };
}

/** Logs "skipped" instead of sending. */
export const skippedMailer: Mailer = {
  async send(_to, email) {
    console.info(`email skipped (RESEND_API_KEY or ROUTY_EMAIL_DOMAIN not set): "${email.subject}"`);
    return false;
  },
};

export function resendMailer(cfg: { apiKey: string; from: string }, fetchImpl: typeof fetch = fetch): Mailer {
  return {
    async send(to, email, idempotencyKey) {
      if (to.length === 0) return false;
      try {
        const res = await fetchImpl("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            authorization: `Bearer ${cfg.apiKey}`,
            "content-type": "application/json",
            "user-agent": "routy-web",
            "idempotency-key": idempotencyKey.slice(0, 256),
          },
          body: JSON.stringify({ from: cfg.from, to: to.slice(0, 50), subject: email.subject, text: email.text, html: email.html }),
          signal: AbortSignal.timeout(10_000),
        });
        if (res.ok) return true;
        const err = (await res.json().catch(() => null)) as { name?: unknown } | null;
        console.error(`email "${email.subject}" not sent: HTTP ${res.status} ${typeof err?.name === "string" ? err.name : ""}`.trim());
        return false;
      } catch (e) {
        console.error(`email "${email.subject}" not sent: ${e instanceof Error ? e.name : "error"}`);
        return false;
      }
    },
  };
}

export function mailerFromEnv(env: Env = process.env): Mailer {
  const cfg = emailConfig(env);
  return cfg ? resendMailer(cfg) : skippedMailer;
}
