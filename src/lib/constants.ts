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

/**
 * TODO(before going live): replace with the real booking link (email or Cal.com).
 * Until then it opens a GitHub issue, which is public.
 */
export const CONTACT_URL = `${GITHUB_URL}/issues/new?title=LLM%20Spend%20Audit%20enquiry`;

/** The LLM Spend Audit offer. Keep in step with ~/war-room/fronts/routy-yc.md. */
export const AUDIT_OFFER = {
  foundingPrice: "₹9,999",
  foundingDeadline: "15 Jan 2027",
  foundingSlots: 3,
  listPrice: "₹14,999",
  listPriceUsd: "$179",
  samples: "~200",
  engineerTime: "about 30 minutes",
};

export const NAV_LINKS: NavLink[] = [
  { href: "#why", label: "Why Routy" },
  { href: "#how-it-works", label: "How it works" },
  { href: "#pricing", label: "Pricing" },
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
    q: "What is the LLM Spend Audit?",
    a: "A fixed-price look at your LLM bill. From your provider's usage export, Routy breaks spend down by model, with prompt-cache reads and writes priced separately. Then about 200 requests you approve are replayed on 2–3 cheaper models, on your machine with your keys, and a judge model scores each answer against the one your current model gave. The report labels every number as measured (from your export) or projected (what a model move would cost).",
  },
  {
    q: "What do you need from my team?",
    a: "One usage export (an OpenAI or Anthropic admin key that can read usage, ideally one you revoke afterwards), an agreed sample of about 200 requests, and about 30 minutes of an engineer's time to run the replay. No install in your request path is needed for the audit.",
  },
  {
    q: "Do you promise a savings percentage?",
    a: "No. The audit tells you which kinds of requests held up on a cheaper model in your own replay and what moving them would cost. If the answer is that nothing should move, the report says so, and you can ask for a full refund within 7 days of the readout.",
  },
  {
    q: "Does my data leave my environment?",
    a: "Routy runs in your environment and writes only to your own Postgres. Nothing is sent to Routy or its authors. Requests go only to the providers you configure. Prompts and completions are never stored in the database; Routy keeps metadata such as model, token counts, latency and estimated cost, and deletes it after 30 days by default.",
  },
  {
    q: "What happens after the audit?",
    a: "Route, if the audit showed it holds up. You point your base URL at Routy and it sends each agreed kind of request to the cheapest model that held up, keeping your original model elsewhere. It starts in shadow mode, which records what it would choose without changing any request. Route is priced at 20% of the audit's projected monthly saving, fixed for 3 months, minimum ₹9,999 a month, and the audit fee counts against the first month.",
  },
  {
    q: "Which SDKs and providers work?",
    a: "Routy speaks OpenAI Chat Completions, OpenAI Responses and Anthropic Messages, so the official OpenAI and Anthropic SDKs work with only the base URL and key changed. Upstream, it calls any OpenAI-compatible API (OpenAI, OpenRouter, DeepInfra, Together, vLLM, NVIDIA NIM) and the native Anthropic Messages API, where cache_control is kept so prompt caching still works.",
  },
  {
    q: "What if Routy misbehaves in production?",
    a: "Set ROUTY_PASSTHROUGH=true and restart: every request then goes to the model it names, with no routing, shadow, fallback or sessions. ROUTY_DAILY_SPEND_CAP_USD sets a daily ceiling on estimated spend. In production, clients cannot override routing settings and the admin endpoints need a separate key.",
  },
  {
    q: "How does session-aware routing work?",
    a: "Requests can carry a session ID (routing.session_id, the X-Routy-Session-ID header or an allowlisted client header). The first routed request anchors the session to a model. In adaptive mode (the default) later turns keep that model unless there is a stated reason to switch, and Routy counts the prompt-cache loss before any voluntary switch. Strict mode switches only for hard constraints, health failures, fallback or cut-off replies.",
  },
  {
    q: "Can I self-host Routy without the audit?",
    a: "Yes. The source is on GitHub and runs with Docker Compose (Routy plus PostgreSQL) or from source with Node.js 22+ and pnpm. Check the repository for current licensing before redistributing or embedding it.",
  },
  {
    q: "Is Routy production-ready?",
    a: "It is in early beta. The gateway, router and audit tools work today and are covered by tests, but no paying customer has run Route in production yet. You would be one of the first teams, which is why the founding price exists. Start in shadow mode and evaluate it before relying on it.",
  },
];
