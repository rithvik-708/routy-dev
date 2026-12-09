import type {
  FaqItem,
  ModelTier,
  NavLink,
  SessionModeConfig,
  Strategy,
  Tier,
} from "@/types";

export const GITHUB_URL = "https://github.com/rithvik-708/Routy.io";
export const SITE_URL = "https://routy.dev";
export const ROUTY_BASE_URL = "http://127.0.0.1:4000/v1";

export const NAV_LINKS: NavLink[] = [
  { href: "#why", label: "Why Routy" },
  { href: "#how-it-works", label: "How it works" },
  { href: "#benchmarks", label: "Benchmarks" },
  { href: "#quickstart", label: "Quickstart" },
];

/** Example tiers used throughout the illustrations. */
export const MODEL_TIERS: Record<Tier, ModelTier> = {
  small: { tier: "small", label: "Small tier", model: "Nemotron 3.5 Lightning", modelId: "nim-nemotron-lightning" },
  medium: { tier: "medium", label: "Medium tier", model: "MiniMax M3.1 Flash", modelId: "nim-minimax-m3.1-flash" },
  large: { tier: "large", label: "Large tier", model: "Nemotron 3 Ultra", modelId: "nim-nemotron-ultra" },
};

export const TIER_ORDER: Tier[] = ["small", "medium", "large"];

/** Illustrative relative profile per tier, 0–100. Not measured data. */
export const TIER_PROFILE: Record<Tier, { quality: number; cost: number; speed: number }> = {
  small: { quality: 46, cost: 94, speed: 92 },
  medium: { quality: 78, cost: 70, speed: 74 },
  large: { quality: 90, cost: 28, speed: 38 },
};

export const STRATEGIES: Strategy[] = [
  {
    id: "balanced",
    label: "Balanced",
    summary: "Best quality per unit of cost and latency.",
    selected: "medium",
    rationale:
      "Request classified as a multi-file code edit with 4 tool definitions. The medium tier clears the capability bar with the best blend of quality prior, configured price and rolling latency.",
    tradeoff: "Gives up a few points of peak quality to avoid large-tier cost and latency.",
  },
  {
    id: "cheapest",
    label: "Cheapest",
    summary: "Lowest configured cost that satisfies constraints.",
    selected: "small",
    rationale:
      "All healthy candidates satisfy the context and tool constraints, so the lowest configured price wins. Requires verified prices or operator-declared relative costs.",
    tradeoff: "Lower quality prior on complex, multi-step tasks.",
  },
  {
    id: "quality_first",
    label: "Quality First",
    summary: "Highest benchmark-derived quality prior.",
    selected: "large",
    rationale:
      "Ranks candidates by quality prior first. The large tier leads for complex code reasoning, and cost and latency only break ties.",
    tradeoff: "Highest cost per request and the slowest time to first token.",
  },
  {
    id: "fixed",
    label: "Fixed",
    summary: "An explicit model, never silently replaced.",
    selected: "medium",
    rationale:
      "The client named a model explicitly, so Routy routes straight to it. It is only replaced if the client opts in with fallback models.",
    tradeoff: "No adaptive selection. You own the cost/quality trade-off.",
  },
];

export const SESSION_MODES: SessionModeConfig[] = [
  {
    id: "adaptive",
    label: "Adaptive",
    description: "Keeps sessions anchored by default, switching only for stated reasons.",
    turns: [
      { turn: 1, task: "Explore codebase", tier: "medium", action: "anchor", note: "Session anchored to the medium tier" },
      { turn: 2, task: "Edit files", tier: "medium", action: "retain" },
      { turn: 3, task: "Run tests", tier: "medium", action: "retain" },
      { turn: 4, task: "Debug failure", tier: "large", action: "switch", note: "Stated reason: complexity escalation" },
      { turn: 5, task: "Fix implementation", tier: "large", action: "retain", note: "New anchor retained" },
    ],
  },
  {
    id: "strict",
    label: "Strict",
    description:
      "Holds the anchored model unless a hard constraint, health failure, fallback or token truncation forces a switch.",
    turns: [
      { turn: 1, task: "Explore codebase", tier: "medium", action: "anchor", note: "Session anchored to the medium tier" },
      { turn: 2, task: "Edit files", tier: "medium", action: "retain" },
      { turn: 3, task: "Run tests", tier: "medium", action: "retain" },
      { turn: 4, task: "Debug failure", tier: "medium", action: "retain", note: "Escalation suggested, but no hard constraint, so the model is held" },
      { turn: 5, task: "Fix implementation", tier: "medium", action: "retain" },
    ],
  },
  {
    id: "disabled",
    label: "Disabled",
    description: "Routes every request independently, with no session memory.",
    turns: [
      { turn: 1, task: "Explore codebase", tier: "medium", action: "independent" },
      { turn: 2, task: "Edit files", tier: "small", action: "independent", note: "Model changed mid-session" },
      { turn: 3, task: "Run tests", tier: "small", action: "independent" },
      { turn: 4, task: "Debug failure", tier: "large", action: "independent", note: "Model changed mid-session" },
      { turn: 5, task: "Fix implementation", tier: "medium", action: "independent", note: "Model changed mid-session" },
    ],
  },
];

export const FAQ: FaqItem[] = [
  {
    q: "What is Routy?",
    a: "Routy is an OpenAI-compatible LLM inference gateway. Your application or coding agent talks to one endpoint (POST /v1/chat/completions). Routy resolves the model, calls the configured upstream provider, streams the result back and records performance telemetry for each request. Routy is not a model itself and does not train or fine-tune models.",
  },
  {
    q: "How is Routy different from an LLM API aggregator?",
    a: "Aggregators give you many models behind one bill and leave the choice to you. Routy is a routing layer you run yourself. Send model: \"auto\" and it picks a model per session from the providers you configure, using request features, health, configured pricing, rolling latency and benchmark-derived quality priors. It keeps multi-turn sessions on the same model unless there is an explicit, recorded reason to switch.",
  },
  {
    q: "Does Routy work with OpenAI SDKs?",
    a: "Yes. Routy exposes an OpenAI-compatible chat completions API with streaming (SSE) and non-streaming responses, tool calling and JSON response formats. Point the SDK's baseURL at http://127.0.0.1:4000/v1, use your ROUTY_API_KEY, and set model to \"auto\" or to a specific configured model.",
  },
  {
    q: "How does session-aware routing work?",
    a: "Requests can carry a session ID, either through routing.session_id, the X-Routy-Session-ID header or an allowlisted client header. The first routed request anchors the session to a model. In adaptive mode (the default) later turns keep that model unless there is a stated reason to switch. Strict mode switches only for hard constraints, health failures, fallback or token truncation. Disabled routes every request independently. Session state is persisted in PostgreSQL.",
  },
  {
    q: "Does Routy store my prompts?",
    a: "No. Prompts, completions and tool outputs are not stored. Routy records performance and routing metadata: model, provider, status, latency, time to first token, provider-reported token counts, estimated cost from configured list prices, routing decisions and session state. Request-content logging is off by default.",
  },
  {
    q: "Which providers are supported?",
    a: "Routy ships two adapters: NVIDIA NIM (hosted or self-hosted) and a generic OpenAI-compatible adapter that works with OpenAI, OpenRouter, vLLM and other compatible endpoints. Which models you can use depends on your provider configuration and API credentials.",
  },
  {
    q: "Can I self-host Routy?",
    a: "Yes. Routy is designed to run locally or on your own infrastructure, from source with Node.js and pnpm or with Docker Compose. PostgreSQL stores telemetry and session state. For quick experiments, telemetry can go to logs instead of a database.",
  },
  {
    q: "Is Routy open source?",
    a: "Routy's source code is developed in the open on GitHub, where you can read the code, file issues and follow the roadmap. Check the repository for current licensing details before redistributing or embedding it.",
  },
  {
    q: "Is Routy production-ready?",
    a: "No. Routy is in early beta (v0.2). The routing engine and session affinity work end to end, but the benchmarks are small, APIs may change and the project is actively looking for real-world coding-agent sessions to validate against. Evaluate it carefully before relying on it for critical workloads.",
  },
];
