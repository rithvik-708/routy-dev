import { agentSetupMarkdown } from "@/lib/agent-setup";

/** /agent-setup.md (2.12.5): the instructions the agent prompt points to. Cached 5 minutes. */
export async function GET() {
  return new Response(agentSetupMarkdown(), {
    headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "public, max-age=300" },
  });
}
