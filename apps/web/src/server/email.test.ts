import { describe, expect, it, vi } from "vitest";
import { emailConfig, resendMailer, skippedMailer } from "./email";

const email = { subject: "Hi", text: "t", html: "<p>t</p>" };

describe("emailConfig", () => {
  it("needs RESEND_API_KEY and a valid ROUTY_EMAIL_DOMAIN", () => {
    expect(emailConfig({ RESEND_API_KEY: "re_x", ROUTY_EMAIL_DOMAIN: "routy.dev" })).toEqual({
      apiKey: "re_x",
      from: "Routy <hello@routy.dev>",
    });
    expect(emailConfig({ RESEND_API_KEY: "re_x" })).toBeNull();
    expect(emailConfig({ ROUTY_EMAIL_DOMAIN: "routy.dev" })).toBeNull();
    expect(emailConfig({ RESEND_API_KEY: "re_x", ROUTY_EMAIL_DOMAIN: "evil.dev>, x@y.z" })).toBeNull();
  });
});

describe("resendMailer (fake fetch; never the real API)", () => {
  it("posts to Resend with auth, User-Agent and the idempotency key", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ id: "x" }), { status: 200 }));
    const ok = await resendMailer({ apiKey: "re_secret", from: "Routy <hello@routy.dev>" }, fetchImpl).send(["a@b.co"], email, "welcome:u1");
    expect(ok).toBe(true);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init?.headers).toMatchObject({
      authorization: "Bearer re_secret",
      "user-agent": "routy-web",
      "idempotency-key": "welcome:u1",
    });
    expect(JSON.parse(String(init?.body))).toEqual({ from: "Routy <hello@routy.dev>", to: ["a@b.co"], subject: "Hi", text: "t", html: "<p>t</p>" });
  });

  it("failures return false and never log the key", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ name: "validation_error" }), { status: 403 }));
    expect(await resendMailer({ apiKey: "re_secret", from: "f" }, fetchImpl).send(["a@b.co"], email, "k")).toBe(false);
    const down = resendMailer({ apiKey: "re_secret", from: "f" }, async () => {
      throw new TypeError("fetch failed");
    });
    expect(await down.send(["a@b.co"], email, "k")).toBe(false);
    expect(JSON.stringify(log.mock.calls)).not.toContain("re_secret");
    expect(JSON.stringify(log.mock.calls)).toContain("validation_error");
    log.mockRestore();
  });

  it("no recipients: nothing sent; skipped mailer only logs", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    expect(await resendMailer({ apiKey: "k", from: "f" }, fetchImpl).send([], email, "k")).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    expect(await skippedMailer.send(["a@b.co"], email, "k")).toBe(false);
    expect(info).toHaveBeenCalledOnce();
    info.mockRestore();
  });
});
