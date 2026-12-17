import "server-only";
import { type GatewayClient, type GatewayResult, createGatewayClient } from "./gateway-core";

export type { GatewayClient, GatewayFailureReason, GatewayResult } from "./gateway-core";

const notConfigured = async (): Promise<GatewayResult<never>> => ({ ok: false, reason: "not_configured" });

const globalForGateway = globalThis as unknown as { __routyGateway?: GatewayClient };

/** The process-wide gateway client (spec 2.8), from ROUTY_GATEWAY_INTERNAL_URL and ROUTY_INTERNAL_TOKEN. */
export function gateway(): GatewayClient {
  if (globalForGateway.__routyGateway) return globalForGateway.__routyGateway;
  const baseUrl = process.env.ROUTY_GATEWAY_INTERNAL_URL;
  const token = process.env.ROUTY_INTERNAL_TOKEN;
  if (!baseUrl || !token) {
    console.warn("gateway: ROUTY_GATEWAY_INTERNAL_URL or ROUTY_INTERNAL_TOKEN not set; usage data is unavailable.");
    const off = Object.fromEntries(
      Object.keys(createGatewayClient({ baseUrl: "http://unset.invalid", token: "unset" })).map((k) => [k, notConfigured]),
    ) as unknown as GatewayClient;
    return (globalForGateway.__routyGateway = off);
  }
  return (globalForGateway.__routyGateway = createGatewayClient({ baseUrl, token }));
}
