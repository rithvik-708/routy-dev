import { gatewayResponse, withAccess } from "@/server/api";
import { gateway } from "@/server/gateway";

/** C12 #2, cached 10 minutes by the gateway client. */
export async function GET() {
  return withAccess({ role: "member" }, async () => gatewayResponse(await gateway().catalogue()));
}
