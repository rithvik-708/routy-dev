/**
 * Legal and contact pages (dashboard spec 2.13), required for Razorpay KYC.
 *
 * DRAFT: plain-English text written from the spec. The Emperor reviews it before launch.
 *
 * To fill: replace each value in `LEGAL_DETAILS` below. Never invent these. While any value
 * is still a `{{PLACEHOLDER}}`, the pages show a visible "TO FILL" marker and ask search
 * engines not to index them, and a production deploy build (`ROUTY_REQUIRE_LEGAL=1`, set in
 * the Dockerfile) fails: see `src/lib/legal.ts`.
 *
 * Page text refers to the details as `{{NAME}}`; only the five names below are allowed.
 */

export const LEGAL_DETAILS = {
  OPERATOR_NAME: "{{OPERATOR_NAME}}",
  ADDRESS: "{{ADDRESS}}",
  PHONE: "{{PHONE}}",
  SUPPORT_EMAIL: "{{SUPPORT_EMAIL}}",
  GRIEVANCE_OFFICER: "{{GRIEVANCE_OFFICER}}",
} as const satisfies Record<string, string>;

export type LegalDetail = keyof typeof LEGAL_DETAILS;

/** A paragraph, or a bulleted list. */
export type LegalBlock = string | { list: string[] };

export interface LegalSection {
  heading: string;
  blocks: LegalBlock[];
}

export interface LegalPage {
  path: string;
  /** Short name for the footer and the page title. */
  title: string;
  heading: string;
  description: string;
  sections: LegalSection[];
}

/** Spec 2.13: confirm with the Emperor before launch (Decision issue D-REFUND). */
export const REFUND_POLICY =
  "Cancel any time from the billing page. Pro stays on until the end of the month you paid for. If you ask within 7 days of a charge, we refund that charge in full.";

/** Spec 2.13, quoted in the terms. */
export const FOUNDING_PRICE_TERMS =
  "for life while the subscription stays active; ends if you cancel or if payment stays failed after the 7-day grace period";

/** Spec 2.13, verbatim. */
export const DELIVERY_POLICY =
  "Routy is an online software service. Access starts immediately on signup; Pro starts as soon as your subscription is active. Nothing is shipped.";

export const RESPONSE_TIME = "within one working day";

const terms: LegalPage = {
  path: "/legal/terms",
  title: "Terms",
  heading: "Terms of service",
  description: "The terms for using Routy, the hosted LLM gateway.",
  sections: [
    {
      heading: "Who we are",
      blocks: [
        "Routy is operated by {{OPERATOR_NAME}}, {{ADDRESS}}. In these terms, “we” means {{OPERATOR_NAME}} and “you” means the person or company using Routy.",
      ],
    },
    {
      heading: "The service",
      blocks: [
        "Routy is a hosted LLM gateway. Your app sends its LLM requests to Routy, and Routy forwards them to the model provider you chose, using your own provider API keys. Routy records metadata about each request (model, tokens, cost, latency) so you can see your spend and what cheaper models could handle.",
        "You keep your own accounts with your model providers. Their terms, prices and usage policies apply to every request Routy forwards for you, and their bills are yours.",
      ],
    },
    {
      heading: "Accounts",
      blocks: [
        "You sign in with Google, GitHub or an email link. Signing in creates your account and an organisation for your team. Keep access to your sign-in method, your Routy API keys and your CLI sessions safe: anyone with a Routy key can send requests on your account. Revoke a key from the dashboard as soon as you think it has leaked.",
      ],
    },
    {
      heading: "Acceptable use",
      blocks: [
        "Don't use Routy to break the law, to break your model provider's terms, to attack or overload Routy or anyone else, or to get around plan limits. We may suspend an account that does, and we'll tell you why.",
      ],
    },
    {
      heading: "Plans and fees",
      blocks: [
        {
          list: [
            "Free: ₹0.",
            "Pro: ₹14,999 a month.",
            "Enterprise: custom price, agreed in writing.",
          ],
        },
        "Prices are in Indian rupees. Pro is billed monthly in advance and renews automatically each month through Razorpay until you cancel. Every new organisation gets 14 days of Pro free, without a card. If the trial ends without a subscription, the organisation moves to Free.",
        "Cancelling and refunds work as described on the refunds page.",
      ],
    },
    {
      heading: "Founding price",
      blocks: [
        `A few startups, by invitation, get Pro at the founding price of ₹9,999 a month. The founding price is ${FOUNDING_PRICE_TERMS}.`,
      ],
    },
    {
      heading: "Availability",
      blocks: [
        "We work to keep Routy available, but Free and Pro come with no service level agreement (SLA). Routy may be slow or unavailable at times, for example during maintenance or a provider outage.",
      ],
    },
    {
      heading: "Limitation of liability",
      blocks: [
        "Routy is provided as is. To the extent the law allows, we are not liable for indirect or consequential losses, or for the cost of requests your model provider charges you.",
      ],
    },
    {
      heading: "Termination",
      blocks: [
        "You can stop using Routy and cancel your subscription at any time. We may end or suspend your account if you break these terms. To delete your account and its data, email {{SUPPORT_EMAIL}}.",
      ],
    },
    {
      heading: "Governing law",
      blocks: ["These terms are governed by the laws of India."],
    },
    {
      heading: "Contact",
      blocks: ["Questions about these terms: {{SUPPORT_EMAIL}}, {{PHONE}}, {{ADDRESS}}."],
    },
  ],
};

const privacy: LegalPage = {
  path: "/legal/privacy",
  title: "Privacy",
  heading: "Privacy policy",
  description: "What Routy collects, what it never stores, where your data lives and how long it is kept.",
  sections: [
    {
      heading: "Who we are",
      blocks: ["Routy is operated by {{OPERATOR_NAME}}, {{ADDRESS}}. We are responsible for the personal data described here."],
    },
    {
      heading: "What we collect",
      blocks: [
        {
          list: [
            "Your account: email address and name, from your sign-in.",
            "Request metadata for each request your app sends through Routy: time, environment, requested and served model, status, token counts, cost, latency, and the tag you set, if any.",
            "Your model provider API keys, encrypted (AES-256-GCM). We never show them again after you save them.",
          ],
        },
      ],
    },
    {
      heading: "What we never store",
      blocks: [
        "Prompts and answers. Your requests pass through our servers in memory and go to the provider you chose; we don't write their content to a database or a log.",
      ],
    },
    {
      heading: "Where your data is",
      blocks: [
        "Routy runs on Google Cloud and Supabase in Mumbai, India. Prompts pass through our servers in memory and go to the model provider you chose, which may process them elsewhere under its own terms.",
      ],
    },
    {
      heading: "How long we keep it",
      blocks: [
        {
          list: [
            "Per-request metadata: 7 days on Free, 90 days on Pro, 365 days on Enterprise.",
            "Daily totals (requests, tokens, cost): 400 days.",
            "When you delete a project, its request data is deleted within an hour, and its provider keys are disabled at once and erased 30 days later.",
            "Your account: until you ask us to delete it.",
          ],
        },
      ],
    },
    {
      heading: "Sub-processors",
      blocks: [
        {
          list: [
            "Google Cloud: hosting.",
            "Supabase: database and sign-in.",
            "Razorpay: payments.",
            "Resend: account emails.",
          ],
        },
      ],
    },
    {
      heading: "Your rights",
      blocks: [
        "Under the Digital Personal Data Protection Act, 2023, you can ask to see, correct or erase your personal data, and to withdraw consent. Write to {{SUPPORT_EMAIL}}.",
        "Grievance officer: {{GRIEVANCE_OFFICER}}, {{SUPPORT_EMAIL}}, {{ADDRESS}}.",
      ],
    },
  ],
};

const refunds: LegalPage = {
  path: "/legal/refunds",
  title: "Refunds",
  heading: "Refunds and cancellation",
  description: "How to cancel Routy Pro and when you get a refund.",
  sections: [
    {
      heading: "Cancellation and refunds",
      blocks: [REFUND_POLICY],
    },
    {
      heading: "How to ask",
      blocks: [`Email {{SUPPORT_EMAIL}} from your account's email address. We reply ${RESPONSE_TIME}.`],
    },
  ],
};

const delivery: LegalPage = {
  path: "/legal/delivery",
  title: "Delivery",
  heading: "Delivery",
  description: "How Routy is delivered.",
  sections: [{ heading: "Delivery", blocks: [DELIVERY_POLICY] }],
};

const contact: LegalPage = {
  path: "/contact",
  title: "Contact",
  heading: "Contact",
  description: "How to reach the team behind Routy.",
  sections: [
    {
      heading: "Get in touch",
      blocks: [
        {
          list: [
            "Operator: {{OPERATOR_NAME}}",
            "Email: {{SUPPORT_EMAIL}}",
            "Phone: {{PHONE}}",
            "Address: {{ADDRESS}}",
          ],
        },
        `We reply ${RESPONSE_TIME}.`,
      ],
    },
  ],
};

export const LEGAL_PAGES = { terms, privacy, refunds, delivery, contact } as const;
