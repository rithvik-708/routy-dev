import { PLAN_RULES, PRICES_INR } from "@routy/shared";

/**
 * Plan copy for /pricing and /billing. The two feature lists are spec 2.10.1, word for word
 * ("pricing page and billing page list exactly these"); prices and limits are C8.
 */
export const PRO_FEATURES = [
  "Routing turned on (when available)",
  "3 projects",
  "90 days of request history",
  "no daily request limit",
  "team seats (coming soon)",
  "a direct support channel with the founders",
] as const;

export const FREE_FEATURES = [
  "1 project",
  "5,000 requests a day (requests over it still go through, unanalysed)",
  "spend and latency analytics",
  "savings estimate",
  "7 days of history",
] as const;

/** Spec 2.4 (/pricing), verbatim. */
export const FOUNDING_NOTE = "Founding price ₹9,999/month for life, for our first 5 startups, by invitation.";

/** Spec 2.10.6, verbatim: the page after a founding invite is accepted. */
export const FOUNDING_WELCOME =
  "Welcome, founding partner. You'll pay ₹9,999/month for life while you're subscribed. Thank you for backing us early.";

export function formatInr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

export interface PlanCard {
  id: "free" | "pro" | "enterprise";
  name: string;
  price: string;
  period: string | null;
  features: readonly string[];
  cta: { label: string; href: string };
  highlight: boolean;
}

export const PLAN_CARDS: readonly PlanCard[] = [
  {
    id: "free",
    name: "Free",
    price: formatInr(PRICES_INR.free),
    period: null,
    features: FREE_FEATURES,
    cta: { label: "Start free", href: "/login" },
    highlight: false,
  },
  {
    id: "pro",
    name: "Pro",
    price: formatInr(PRICES_INR.pro),
    period: "/month",
    features: PRO_FEATURES,
    cta: { label: "Start free", href: "/login" },
    highlight: true,
  },
  {
    id: "enterprise",
    name: "Enterprise",
    price: "Custom",
    period: null,
    features: [
      "Unlimited projects",
      `${PLAN_RULES.enterprise.retentionDays} days of request history`,
      "no daily request limit",
    ],
    cta: { label: "Contact us", href: "/contact" },
    highlight: false,
  },
];
