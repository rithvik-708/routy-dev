# Build Routy — Premium Next.js + TypeScript Landing Page

You are a senior frontend engineer, creative developer, and product designer. Your task is to build a visually exceptional, production-quality website for **Routy**, an open-source intelligent LLM inference gateway.

This is not a generic SaaS landing page. The website should feel like premium developer infrastructure software: sophisticated, technical, minimal, interactive, and visually memorable.

I want the quality of a website designed by an experienced product design team, with the implementation quality of a senior Next.js engineer.

---

# 1. First: Understand the Product

Before writing code, understand what Routy actually does.

**Product:** Routy  
**Category:** Open-source LLM inference gateway  
**GitHub:** https://github.com/rithvik-708/Routy.io

**One-liner:**

An OpenAI-compatible LLM inference gateway with deterministic, session-aware intelligent routing.

### The problem

Developers building AI applications and coding agents face two major problems:

1. Using a single model for everything forces a compromise between cost, latency, and quality.
2. Naive per-request model routing can break multi-turn agent workflows by switching models in the middle of a session.

For example, a coding agent performs:

Explore → Edit → Test → Debug → Fix

Switching models between these operations can disrupt continuity.

### Routy's solution

Routy provides one OpenAI-compatible endpoint.

Developers point their existing applications or coding agents to:

`http://127.0.0.1:4000/v1`

And configure:

`model: "auto"`

Routy intelligently selects an appropriate model for each session, maintains session affinity, and only switches models for explicit, explainable reasons.

**Core positioning:**

One endpoint. The right model. Every time.

Do not position Routy as another generic LLM API aggregator or model marketplace.

It is an intelligent routing layer designed for reliable, cost-aware, multi-model inference, particularly agentic workloads.

---

# 2. Technology Stack

Use the following stack:

- Next.js 15+ or the latest stable Next.js version.
- App Router.
- TypeScript with strict mode.
- Tailwind CSS.
- Framer Motion / Motion for React for animations.
- Lucide React for icons.
- Recharts or custom SVG visualizations for charts.
- shadcn/ui where appropriate.
- React hooks for interactive components.

Use modern React Server Components wherever possible.

Use client components only where interactivity or browser APIs are needed.

### Project architecture

Organize the code cleanly:

```text
src/
├── app/
│   ├── layout.tsx
│   ├── page.tsx
│   ├── globals.css
│   └── favicon.ico
│
├── components/
│   ├── layout/
│   │   ├── Navbar.tsx
│   │   └── Footer.tsx
│   │
│   ├── sections/
│   │   ├── Hero.tsx
│   │   ├── Problem.tsx
│   │   ├── RoutingEngine.tsx
│   │   ├── SessionAffinity.tsx
│   │   ├── Telemetry.tsx
│   │   ├── Benchmarks.tsx
│   │   ├── Providers.tsx
│   │   ├── Quickstart.tsx
│   │   ├── Compatibility.tsx
│   │   ├── FAQ.tsx
│   │   └── FinalCTA.tsx
│   │
│   ├── visualizations/
│   │   ├── RoutingGraph.tsx
│   │   ├── ModelComparison.tsx
│   │   ├── SessionFlow.tsx
│   │   ├── BenchmarkChart.tsx
│   │   └── TelemetryInspector.tsx
│   │
│   ├── ui/
│   └── providers/
│
├── hooks/
├── lib/
│   ├── constants.ts
│   ├── benchmark-data.ts
│   └── utils.ts
│
└── types/
    └── index.ts
```

Keep components modular, reusable, and properly typed.

---

# 3. Visual Identity and Color Palette

Use the following palette, inspired by the supplied reference.

The website should predominantly use black and dark surfaces.

### Primary palette

| Color | Hex | Usage |
|---|---|---|
| Pure Black | #000000 | Main background |
| Near Black | #030707 | Alternate sections |
| Deep Teal | #092328 | Cards and surfaces |
| Forest Teal | #125450 | Secondary accents |
| Emerald | #29835E | Interactive elements |
| Sage | #8BBB91 | Primary accent |
| Light Sage | #C8DFC7 | Highlighted text |
| White | #F5F7F5 | Primary typography |
| Muted Gray | #84938D | Secondary typography |

### Design direction

Think:

- Premium developer infrastructure.
- Dark editorial aesthetic.
- Minimal but sophisticated.
- Technical diagrams.
- Subtle glowing elements.
- Fine borders and grid patterns.
- Beautiful typography.
- Restrained gradients.
- Generous spacing.

Use black as the dominant color.

Sage and emerald should be accent colors, not backgrounds covering the entire screen.

Avoid:
- Generic purple AI gradients.
- Excessive glassmorphism.
- Overly rounded cards.
- Huge glowing blobs everywhere.
- Random decorative animations.
- Generic template-like SaaS sections.

### Typography

Use:
- Manrope for headings.
- DM Sans for body text.
- DM Mono for technical labels, code, metrics, and terminal elements.

Headings should be bold, tight, and editorial.

Technical labels should use uppercase monospace typography with subtle letter spacing.

---

# 4. Website Structure and Sections

Build a complete single-page website with the following sections.

## Section 1: Navigation

Create a premium sticky navigation bar.

Left:
- Routy logo.
- Custom geometric logo mark.
- Brand text: routy.

Center:
- Why Routy
- How it works
- Benchmarks
- Quickstart

Right:
- GitHub button.
- Get Started CTA.

Requirements:
- Transparent dark background initially.
- Subtle background blur when scrolling.
- Fine bottom border.
- Smooth anchor navigation.
- Responsive mobile menu.
- Animated menu transitions.

GitHub must link to:

https://github.com/rithvik-708/Routy.io

## Section 2: Hero

This is the most important section.

Create a two-column hero layout.

### Left side

Eyebrow:

OPEN-SOURCE LLM INFRASTRUCTURE · V0.2 BETA

Main headline:

One endpoint.

The right model.

Every time.

Use a large, sophisticated headline with selective sage/emerald highlighting.

Description:

"An OpenAI-compatible inference gateway that intelligently routes requests—and keeps multi-turn agent sessions on track."

Primary CTA:
Start building →

Secondary CTA:
Explore on GitHub ↗

Below the buttons:

Local-first / Zero prompt storage / OpenAI SDK compatible

### Right side: Interactive routing visualization

Do NOT use a static illustration.

Build a custom animated routing visualization using SVG, CSS, and Framer Motion.

This should be a centerpiece of the website.

Visualize:

1. Incoming API request.
2. Routy routing engine.
3. Three different model tiers.
4. The selected model.
5. Session affinity information.

Example visualization:

```text
                 INCOMING REQUEST
                   model: "auto"
                        |
                        |
                  ROUTY ENGINE
              Evaluate → Rank → Route
                        |
              ┌─────────┼─────────┐
              |         |         |
           SMALL      MEDIUM     LARGE
            TIER       TIER       TIER
              |         |         |
           Filtered   SELECTED   Standby
```

Animations:
- Animated request particles moving through connection lines.
- Subtle pulsing routing nodes.
- Selected model gets an emerald outline.
- Smooth connection-line animations.
- Small status indicators.
- Live-looking routing trace.
- Subtle animated grid in the background.

Show a technical status bar:

SESSION AFFINITY: ADAPTIVE  
ROUTING DECISION: BALANCED

The visualization should look like a real infrastructure monitoring interface, not a cartoon diagram.

Make sure it works on mobile too.

## Section 3: Problem

Heading:

Model choice shouldn't be a guessing game.

Create three comparison cards.

### Card 1: Static configuration

Title: One model means one compromise.

Explain that hardcoding a single model forces a trade-off between speed, cost, and capability.

Include a small animated visualization comparing quality, cost, and speed.

### Card 2: Naive routing

Title: Per-request routing loses the thread.

Explain how changing models mid-session can disrupt agent workflows.

Visualize:

Explore → Edit → Test → Fix

Use contrasting indicators to demonstrate unwanted model switching.

### Card 3: Routy

Title: Route with context. Switch with a reason.

Explain deterministic model selection, session affinity, and explainability.

Highlight:
- Deterministic.
- Session-aware.
- Explainable.

This should be the visually emphasized card.

## Section 4: How the Routing Engine Works

Heading:

A routing engine with a reason.

Create a sophisticated vertical pipeline visualization.

Four stages:

### 01 — Understand the request

- Feature extraction.
- Message shape.
- Context length.
- Tool definitions.
- Task classification.
- Complexity estimation.

### 02 — Filter candidates

- Model availability.
- Health checks.
- Request constraints.
- Provider exclusions.
- Cost and latency limits.

### 03 — Score remaining models

- Rolling latency statistics.
- Configured pricing.
- Benchmark-derived quality priors.

### 04 — Choose and explain

- Balanced.
- Cheapest.
- Quality-first.
- Fixed.

Explain pre-response fallback behavior.

Animate each stage as the user scrolls into view.

### Interactive strategy selector

Build a real interactive component with four options:

- Balanced
- Cheapest
- Quality First
- Fixed

When the user selects a strategy, update a visual model-selection comparison.

Show:
- Selected strategy.
- Example decision rationale.
- Relevant trade-off.
- Selected model tier.

This is a frontend demonstration, not a live routing API integration.

Clearly identify illustrative data as illustrative.

## Section 5: Session-Aware Routing

This is one of Routy's biggest differentiators.

Heading:

Your agent keeps its context. So does your model.

Explain that Routy was designed for multi-turn coding-agent workflows.

Create a large interactive session timeline.

Example:

```text
SESSION: session_8f2a

Turn 01   Explore codebase     Model A
Turn 02   Edit files           Model A
Turn 03   Run tests            Model A
Turn 04   Debug failure        Model A
Turn 05   Fix implementation  Model A
```

Animate the timeline and show that the model remains anchored.

Include a mode selector:

### Adaptive

Keeps sessions anchored by default, switching only for stated reasons.

### Strict

Maintains the anchored model unless a hard constraint, health failure, fallback, or token truncation requires a switch.

### Disabled

Routes each request independently.

When a mode is selected, update the session visualization.

Show example response headers:

```http
x-routy-session-id: session_8f2a
x-routy-session-action: retain
```

Make the interactions functional.

## Section 6: Privacy and Explainability

Heading:

Your prompts stay yours. Your decisions stay inspectable.

Create a split layout.

Left side:

Explain Routy's privacy-first architecture.

- Local-first operation.
- No prompt storage.
- No completion storage.
- No tool-output storage.
- Telemetry focuses on performance and routing decisions.

Right side:

Build an animated telemetry inspector.

Show sample structured records:

```json
{
  "request_id": "req_8f2a",
  "selected_model": "nim-minimax-m3.1-flash",
  "strategy": "balanced",
  "latency_ms": 842,
  "session_action": "retain",
  "decision_reason": "session_affinity"
}
```

Show sample analytics:
- Latency.
- Time to first token.
- Generation time.
- Provider-reported token usage.
- Cost estimates.
- Routing decisions.

Add a visual distinction:

STORED:
Routing decisions, latency, token counts, cost estimates, session state.

NOT STORED:
Prompts, completions, tool outputs.

Include a subtle animated data-flow visualization.

Make clear this is a product architecture illustration, not live production telemetry.

## Section 7: Benchmarks

This section is extremely important.

We need to establish credibility without exaggerating performance.

Heading:

Measured against fixed-model routing.

Subheading:

216-session v2 holdout benchmark. Early beta results.

Use the following actual figures.

### Benchmark data

| Strategy | Pass rate |
|---|---:|
| Auto: Balanced | 79.2% |
| Fixed: MiniMax M3.1 Flash | 75.0% |
| Fixed: Nemotron Ultra | 58.3% |
| Fixed: Nemotron Lightning | 45.8% |
| Fixed: Laguna XS | 41.7% |
| Session: Strict/Balanced | 70.8% |
| Session: Adaptive/Balanced | 66.7% |

Auto: Balanced passed 19 out of 24 attempts.

### Visualization

Build a beautiful animated horizontal bar chart or vertical bar chart.

Requirements:
- Animate bars when the section enters the viewport.
- Display percentage labels.
- Highlight Auto: Balanced.
- Show fixed-model comparisons.
- Include subtle grid lines.
- Add a legend and accessible labels.

Add a large metric:

79.2%

LABEL: AUTO: BALANCED PASS RATE

Below it, explicitly show:

19 / 24 successful attempts.

### Benchmark methodology disclaimer

This is a small early-beta holdout sample:

12 unseen tasks × 2 runs × 9 strategies.

Clearly disclose the limited sample size and that Routy is actively seeking real-world coding-agent sessions for further validation.

Do not claim statistical significance.

Do not manufacture additional benchmark results.

## Section 8: Supported Providers and Models

Heading:

Bring your models. Keep your interface.

Create provider cards for:

### NVIDIA NIM

- Hosted NVIDIA NIM.
- Self-hosted NIM.

### OpenAI-compatible providers

- OpenAI.
- OpenRouter.
- vLLM.
- Other compatible endpoints.

Show example configured models:

- Poolside Laguna XS 2.1.
- Nemotron 3.5 Lightning 30B A3B.
- MiniMax M3.1 Flash.
- Nemotron 3 Ultra 550B A55B.
- GPT-4o-mini.

Explain that model availability depends on provider configuration and API credentials.

Use elegant cards with subtle hover interactions.

## Section 9: Quickstart

Heading:

From zero to intelligent routing in minutes.

This section should be extremely developer-friendly.

Create a terminal-inspired installation guide.

### Step 1: Clone

```bash
git clone https://github.com/rithvik-708/Routy.io.git routy
cd routy
```

### Step 2: Install

```bash
pnpm install
```

### Step 3: Configure

```bash
cp .env.example .env
```

Required environment variables:

```env
ROUTY_API_KEY=your-generated-key
DATABASE_URL=postgresql://postgres:routy@localhost:5432/routy
NVIDIA_NIM_API_KEY=nvapi-your-key
```

### Step 4: Initialize and start

```bash
pnpm db:setup-test
pnpm start
```

### Step 5: Connect your application

```typescript
import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "http://127.0.0.1:4000/v1",
  apiKey: process.env.ROUTY_API_KEY,
});

const response = await client.chat.completions.create({
  model: "auto",
  messages: [
    {
      role: "user",
      content: "Explain this codebase"
    }
  ]
});
```

### Interactive requirements

- Each code block needs a copy button.
- Show copy success feedback.
- Use proper syntax highlighting.
- Include a terminal-like appearance.
- Add a step indicator.
- Make the code readable on mobile.

Do not expose actual API keys or invent credentials.

## Section 10: OpenAI Compatibility

Heading:

Keep your existing SDK. Change one endpoint.

Create a technical architecture illustration:

```text
OpenAI SDK / Coding Agent
          |
          v
      Routy Gateway
          |
     Routing Engine
          |
    Multiple Providers
```

Mention supported capabilities:

- Chat completions.
- SSE streaming.
- Non-streaming responses.
- Tool/function calling.
- JSON response formats.
- Multimodal text and image content.
- Request IDs.
- Health and readiness endpoints.

Include a small code snippet showing that an existing OpenAI-compatible integration can use Routy by changing the base URL and model.

## Section 11: FAQ

Create an elegant interactive FAQ accordion.

Questions:

1. What is Routy?
2. How is Routy different from an LLM API aggregator?
3. Does Routy work with OpenAI SDKs?
4. How does session-aware routing work?
5. Does Routy store my prompts?
6. Which providers are supported?
7. Can I self-host Routy?
8. Is Routy open source?
9. Is Routy production-ready?

Keep the answers technically accurate and avoid unsupported claims.

## Section 12: Final CTA

Create a strong closing section.

Headline:

Give your agents a smarter way to think.

Description:

One endpoint. Multiple models. Decisions you can understand.

Buttons:
- Explore on GitHub.
- Get started.

Show a subtle animated routing graphic in the background.

## Section 13: Footer

Include:
- Routy branding.
- GitHub link.
- Navigation links.
- Open-source messaging.
- Early beta status.
- Copyright.

---

# 5. Animation and Interaction Requirements

This is a major priority.

I don't want a static landing page with a few hover effects.

Use Motion for React / Framer Motion to create sophisticated animations.

### Global animations

- Smooth page entrance.
- Scroll-triggered section reveals.
- Staggered card entrances.
- Smooth anchor scrolling.
- Subtle hover transitions.
- Animated navigation indicator.
- Carefully controlled ambient lighting.

### Technical visualizations

Build real visualizations with React, SVG, and CSS.

Do not use screenshots as substitutes for interactive visualizations.

Important animations:

1. Hero routing graph with moving particles.
2. Routing engine stage transitions.
3. Session affinity timeline.
4. Interactive strategy comparison.
5. Animated benchmark chart.
6. Telemetry data inspector.
7. Terminal typing or cursor effects.

### Performance requirements

- Use GPU-friendly transforms and opacity.
- Avoid unnecessary re-renders.
- Avoid excessive animation loops.
- Lazy-load heavy visualizations where appropriate.
- Respect `prefers-reduced-motion`.
- Keep animations smooth on ordinary laptops and mobile devices.

Animations should feel intentional and polished, not distracting.

---

# 6. Responsive Design

The website must work beautifully across:

- 1440px desktop.
- 1280px laptop.
- 1024px tablet.
- 768px tablet.
- 390px mobile.
- 360px mobile.

Mobile requirements:

- Responsive navigation.
- Properly stacked layouts.
- No horizontal overflow.
- Readable technical diagrams.
- Responsive charts.
- Properly sized buttons.
- Touch-friendly interactive controls.

Do not simply shrink the desktop design.

Reconsider layouts for smaller screens.

---

# 7. SEO and Production Quality

Implement:

- Proper metadata.
- Open Graph metadata.
- Twitter metadata.
- Semantic HTML.
- Accessible navigation.
- Accessible buttons.
- Proper heading hierarchy.
- Keyboard-accessible interactive components.
- Optimized fonts.
- Optimized assets.
- Custom favicon using the Routy logo.

Use Next.js metadata API.

The website should load quickly and avoid layout shifts.

---

# 8. Important Product Accuracy Rules

These are non-negotiable.

1. Routy is an intelligent inference gateway, not an LLM itself.
2. Do not claim that Routy trains or fine-tunes models.
3. Do not claim that Routy always outperforms every fixed model.
4. Present the benchmark figures exactly as supplied.
5. Explicitly disclose the small benchmark sample.
6. Do not imply the website's interactive visualizations are connected to a live Routy backend.
7. Clearly distinguish illustrative demo data from actual benchmark data.
8. Do not claim production readiness.
9. Do not invent customers, testimonials, adoption numbers, or integrations.
10. Preserve the open-source positioning.

---

# 9. Development Workflow

Follow this sequence.

### Phase 1: Inspect

Inspect the existing project directory.

If the existing Routy landing page HTML/CSS/JavaScript is available, study it as the visual and content reference.

Preserve its branding, important sections, interactions, and technical messaging.

Do not embed the entire old HTML page inside a React component.

Rebuild it properly using Next.js components.

If the repository already contains an application, inspect its existing setup before changing dependencies or configuration.

### Phase 2: Foundation

- Initialize or configure Next.js.
- Configure TypeScript.
- Configure Tailwind.
- Install necessary dependencies.
- Establish design tokens.
- Create reusable UI primitives.
- Set up typography and global styling.

### Phase 3: Build

Implement all website sections.

Prioritize:
1. Hero and routing visualization.
2. Routing engine.
3. Session affinity.
4. Benchmark section.
5. Quickstart.
6. Remaining sections.

### Phase 4: Polish

- Refine animations.
- Improve spacing.
- Test all interactions.
- Check responsive behavior.
- Optimize performance.
- Verify accessibility.

### Phase 5: Validate

Run:

```bash
npm run lint
npx tsc --noEmit
npm run build
```

Fix all errors.

Test the website at desktop and mobile viewport sizes.

Do not leave placeholder sections, broken buttons, dead navigation links, or unfinished interactions.

---

# 10. Final Design Expectations

The final website should feel like a combination of:

- Premium developer infrastructure.
- Modern open-source tooling.
- Technical observability dashboards.
- High-end developer-focused product websites.

The hero should immediately communicate what Routy does.

The routing visualization should make the product understandable even to someone who has never heard of intelligent model routing.

The benchmark section should build credibility.

The session-affinity section should communicate Routy's differentiator.

The quickstart should make developers want to try it.

**Most importantly: build an actual product website, not a collection of generic SaaS cards.**

Prioritize excellent visual hierarchy, meaningful technical visualizations, refined typography, thoughtful animations, and accurate product messaging.

Take creative ownership of the implementation, make good design decisions independently, and finish the complete website rather than stopping after the hero section.

Start by inspecting the project, then implement the website end to end.