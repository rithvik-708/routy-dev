import { gatewayResponse, withAccess } from "@/server/api";
import { gateway } from "@/server/gateway";

/** C12 #1, cached 60 seconds by the gateway client. */
export async function GET() {
  return withAccess({ role: "member" }, async () => gatewayResponse(await gateway().capabilities()));
}
