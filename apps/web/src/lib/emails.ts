import { PRICES_INR } from "@routy/shared";
import { formatDay } from "./format";
import { agentPrompt } from "./snippets";

/**
 * The five transactional emails (spec 2.16): plain, short, text + simple HTML, one per event,
 * never marketing. Pure, so the texts are unit-tested. Never put a key in an email.
 */

export interface EmailContent {
  subject: string;
  text: string;
  html: string;
}

const FOUNDING_PRICE = `₹${PRICES_INR.founding.toLocaleString("en-IN")}`;

/** Spec 2.16, verbatim. */
export const EMAIL_FOOTER = "You get this because you have a Routy account.";

type Block = { p: string } | { code: string } | { link: { label: string; href: string } };

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

function render(subject: string, blocks: Block[]): EmailContent {
  const text = [
    ...blocks.map((b) => ("p" in b ? b.p : "code" in b ? b.code : `${b.link.label}: ${b.link.href}`)),
    "",
    "--",
    EMAIL_FOOTER,
  ].join("\n\n");
  const body = blocks
    .map((b) =>
      "p" in b
        ? `<p>${escapeHtml(b.p)}</p>`
        : "code" in b
          ? `<pre style="background:#f2f6f3;padding:12px;border-radius:6px;white-space:pre-wrap;font-family:monospace">${escapeHtml(b.code)}</pre>`
          : `<p><a href="${escapeHtml(b.link.href)}">${escapeHtml(b.link.label)}</a></p>`,
    )
    .join("\n");
  const html = `<!doctype html><html><body style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;font-size:15px;line-height:1.5;color:#0b1511;max-width:560px">
${body}
<p style="color:#56655f;font-size:13px;border-top:1px solid #dde5df;padding-top:12px;margin-top:24px">${escapeHtml(EMAIL_FOOTER)}</p>
</body></html>`;
  return { subject, text, html };
}

/** First sign-in: the two env vars and the agent prompt (2.16). */
export function welcomeEmail(o: { appOrigin: string; apiOrigin: string }): EmailContent {
  return render("Welcome to Routy", [
    { p: "Welcome to Routy. Your org has a 14-day Pro trial; no card needed." },
    { p: "To route an app through Routy, create a key in your project and set these two variables. Keep your model names; nothing else changes." },
    { code: `OPENAI_BASE_URL=${o.apiOrigin}/v1\nOPENAI_API_KEY=<your Routy key>` },
    { p: "Using the Anthropic SDK? Set these instead (no /v1 at the end: the SDK adds it):" },
    { code: `ANTHROPIC_BASE_URL=${o.apiOrigin}\nANTHROPIC_API_KEY=<your Routy key>` },
    { p: "Or paste this into Claude Code, Cursor or Codex in your app's repo:" },
    { code: agentPrompt(o.appOrigin) },
    { link: { label: "Open your projects", href: `${o.appOrigin}/projects` } },
  ]);
}

/** Daily cron, 4 days before the trial ends. */
export function trialEndingEmail(o: { appOrigin: string; endsAt: Date }): EmailContent {
  return render("Your Routy Pro trial ends in 4 days", [
    { p: `Your Pro trial ends on ${formatDay(o.endsAt.toISOString())}.` },
    { p: "Subscribe to keep routing (when available), 3 projects and 90-day history. If you don't, you move to Free: nothing breaks and your keys keep working." },
    { link: { label: "Subscribe", href: `${o.appOrigin}/billing` } },
  ]);
}

/** Daily cron, on the day the trial ended. */
export function trialEndedEmail(o: { appOrigin: string }): EmailContent {
  return render("Your Routy Pro trial has ended", [
    { p: "Your Pro trial has ended. You're on Free now; nothing broke, and your keys still work." },
    { p: "Free includes 1 project, 5,000 analysed requests a day and 7 days of history. Pro brings back routing (when available), 3 projects and 90-day history." },
    { link: { label: "Subscribe to Pro", href: `${o.appOrigin}/billing` } },
  ]);
}

/** Webhook: the subscription went `pending` (Razorpay retrying) or `halted` (retries over). */
export function paymentFailedEmail(o: {
  appOrigin: string;
  halted: boolean;
  graceUntil: Date | null;
  payUrl: string | null;
  /** On the founding price: warn that it ends with Pro. */
  founding?: boolean;
}): EmailContent {
  const blocks: Block[] = o.halted
    ? [
        { p: "Your Routy Pro payment failed and Razorpay has stopped retrying." },
        {
          p: o.graceUntil
            ? `Pro stays on until ${formatDay(o.graceUntil.toISOString())}. Update your payment method before then to keep it.`
            : "Update your payment method to get Pro back.",
        },
      ]
    : [{ p: "Your Routy Pro payment failed. Razorpay will retry. Update your payment method so the next try goes through." }];
  if (o.founding) blocks.push({ p: `If Pro ends, your founding price of ${FOUNDING_PRICE} ends with it.` });
  blocks.push({ link: { label: "Update payment method", href: o.payUrl ?? `${o.appOrigin}/billing` } });
  return render("Your Routy payment failed", blocks);
}

/** Webhook: the first activation of a subscription. */
export function subscriptionActiveEmail(o: { appOrigin: string; renewsOn: Date | null; founding?: boolean }): EmailContent {
  return render("Your Routy Pro subscription is active", [
    {
      p: o.founding
        ? `Thanks for subscribing. Routy Pro is active for your org at your founding price of ${FOUNDING_PRICE}/month, for life.`
        : "Thanks for subscribing. Routy Pro is active for your org.",
    },
    ...(o.renewsOn ? [{ p: `It renews on ${formatDay(o.renewsOn.toISOString())}. You can cancel any time from the billing page.` }] : []),
    { link: { label: "Billing", href: `${o.appOrigin}/billing` } },
  ]);
}
