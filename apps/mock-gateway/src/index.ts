import { createMockGateway, type Profile } from "./server";

// A fixed token for local development only (it must match ROUTY_INTERNAL_TOKEN in apps/web/.env.local).
const DEV_TOKEN = "dev-internal-token-not-secret-0123456789abcdef";

const port = Number(process.env.MOCK_GATEWAY_PORT ?? 4100);
const token = process.env.ROUTY_INTERNAL_TOKEN ?? DEV_TOKEN;
if (token.length < 32) throw new Error("ROUTY_INTERNAL_TOKEN must be at least 32 characters (C12)");
if (!process.env.ROUTY_INTERNAL_TOKEN) console.warn("ROUTY_INTERNAL_TOKEN not set: using the local development token.");
const defaultProfile = (process.env.MOCK_DEFAULT_PROFILE ?? "busy") as Profile;

createMockGateway({ token, defaultProfile }).listen(port, "127.0.0.1", () => {
  console.log(`mock gateway on http://127.0.0.1:${port} (default profile: ${defaultProfile})`);
});
