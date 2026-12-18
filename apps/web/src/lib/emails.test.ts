import { describe, expect, it } from "vitest";
import { EMAIL_FOOTER, paymentFailedEmail, subscriptionActiveEmail, trialEndedEmail, trialEndingEmail, welcomeEmail } from "./emails";

const APP = "https://app.routy.test";
const all = [
  welcomeEmail({ appOrigin: APP, apiOrigin: "https://api.routy.test" }),
  trialEndingEmail({ appOrigin: APP, endsAt: new Date("2026-12-22T18:29:59Z") }),
  trialEndedEmail({ appOrigin: APP }),
  paymentFailedEmail({ appOrigin: APP, halted: false, graceUntil: null, payUrl: "https://rzp.io/i/x" }),
  paymentFailedEmail({ appOrigin: APP, halted: true, graceUntil: new Date("2026-12-25T00:00:00Z"), payUrl: null }),
  subscriptionActiveEmail({ appOrigin: APP, renewsOn: new Date("2027-01-18T00:00:00Z") }),
];

describe("transactional emails (2.16)", () => {
  it("every email has text and HTML with the spec footer", () => {
    for (const e of all) {
      expect(e.subject.length).toBeGreaterThan(0);
      expect(e.text).toContain(EMAIL_FOOTER);
      expect(e.html).toContain(EMAIL_FOOTER);
      expect(e.html.startsWith("<!doctype html>")).toBe(true);
    }
    expect(EMAIL_FOOTER).toBe("You get this because you have a Routy account.");
  });

  it("welcome: the two env vars and the agent prompt, no key", () => {
    const w = all[0];
    expect(w.text).toContain("OPENAI_BASE_URL=https://api.routy.test/v1");
    expect(w.text).toContain("OPENAI_API_KEY=<your Routy key>");
    expect(w.text).toContain("Follow https://app.routy.test/agent-setup.md exactly.");
    expect(w.html).toContain("OPENAI_API_KEY=&lt;your Routy key&gt;");
    // Anthropic SDK users: base URL without /v1, the Routy key as ANTHROPIC_API_KEY.
    expect(w.text).toContain("ANTHROPIC_BASE_URL=https://api.routy.test\nANTHROPIC_API_KEY=<your Routy key>");
    expect(w.text).not.toContain("ANTHROPIC_BASE_URL=https://api.routy.test/v1");
    for (const e of all) expect(e.text).not.toMatch(/rty_/);
  });

  it("dates in IST; links to billing or the Razorpay page", () => {
    expect(all[1].text).toContain("Your Pro trial ends on 22 Dec 2026.");
    // Routing is P2: the pricing page's wording, never "keep routing" on its own.
    expect(all[1].text).toContain("keep routing (when available), 3 projects and 90-day history");
    expect(all[2].text).toContain("Pro brings back routing (when available)");
    expect(all[2].text).toContain("Your Pro trial has ended. You're on Free now; nothing broke, and your keys still work.");
    expect(all[3].text).toContain("Razorpay will retry.");
    expect(all[3].html).toContain('href="https://rzp.io/i/x"');
    expect(all[4].text).toContain("Pro stays on until 25 Dec 2026.");
    expect(all[4].text).toContain("https://app.routy.test/billing");
    expect(all[5].text).toContain("It renews on 18 Jan 2027.");
    expect(all[5].text).not.toContain("founding");
    expect(subscriptionActiveEmail({ appOrigin: APP, renewsOn: null, founding: true }).text).toContain(
      "Routy Pro is active for your org at your founding price of ₹9,999/month, for life.",
    );
    expect(all[4].text).not.toContain("founding price");
    expect(paymentFailedEmail({ appOrigin: APP, halted: true, graceUntil: null, payUrl: null, founding: true }).text).toContain(
      "If Pro ends, your founding price of ₹9,999 ends with it.",
    );
  });

  it("escapes HTML", () => {
    const e = paymentFailedEmail({ appOrigin: APP, halted: false, graceUntil: null, payUrl: 'https://rzp.io/i/"><script>' });
    expect(e.html).not.toContain("<script>");
    expect(e.html).toContain("&quot;&gt;&lt;script&gt;");
  });
});
