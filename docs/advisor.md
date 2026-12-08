# AI Business Advisor (build step 11)

A commercial advisor in a slide-out panel on every screen (⌘K / Ctrl K, the sidebar button, or Advisor in the phone tab bar). It answers questions and drives the app, as the signed-in user.

## Switching it on

1. Set `ANTHROPIC_API_KEY` as a variable on the Railway service (never in the repo or the browser).
2. Check **Settings → AI Advisor**: the status line says "Connected". Choose the model (Claude Sonnet 5.5 by default, per the brief; Claude Opus 5.5 for deeper analysis), set the monthly budget, and edit the business context if needed.

Without a key the panel opens and explains that the advisor isn't switched on. `ADVISOR_MODE=mock` runs a scripted stand-in (no Claude calls) for local work and browser tests — never set it in production.

## How it works

- **One code path.** Every action tool calls the same server actions the UI uses (`saveScenario`, `addScenario`, `updateDealStage`, `submitForApproval`, …), so chat and manual edits behave identically and enforce the same permissions. Tool inputs are validated server-side with zod.
- **Numbers come from the engine.** The model is told never to calculate; `run_scenario`, `compare_scenarios` and `get_overhead_coverage` run the real engine and return the figures it quotes.
- **Live on screen.** Changes stream to the panel as cards; the open Deal Cockpit reloads and briefly highlights the control groups that changed.
- **Undo.** Each change records the state before it. Undo one change, or "Undo all these changes" for a whole reply. Undo runs as the user through the normal actions. Creating or cloning a deal isn't undoable (nothing is deleted by the advisor).
- **Confirmation.** Generating a proposal and submitting for approval show a Confirm card; nothing happens until the user taps it. Convert to Agreement only opens the pre-flight review.
- **Can't:** approve, send to DraftSmith, change catalogue prices, assumptions, approval limits or users, or delete anything. These tools don't exist (a test pins the exact toolset).
- **Customer mode** (the presentation screen): costs, margins, profit, funding and returns are removed before anything reaches the model.
- **Audit.** Every change made through a tool is in the audit log, labelled "(via Advisor)".
- **History.** Conversations are saved per user, linked to the deal they were about, and listed on that deal ("Advisor conversations").

### API details

- Messages API with a streaming tool loop (`lib/advisor/runtime.ts`), adaptive thinking at medium effort, server-side refusal fallback, prompt caching on the system prompt and conversation.
- Each conversation freezes its system prompt and model when it starts, and its history is append-only — Claude Sonnet 5.5 and Opus 5.5 tie their reasoning to an unchanged history. The current screen, open deal and date travel in each user message instead.
- Guardrails: 30 messages per user per 10 minutes; a company monthly budget (rand, estimated from token usage at list prices) after which the advisor pauses; friendly messages when Claude is unavailable.

## Test cases (must pass before release)

`npm run advisor:evals` runs the brief's scripted cases against a running app with a real key. Set `ADVISOR_EVAL_URL`, `DATABASE_URL` and the test users (`EVAL_ADMIN_EMAIL/PASSWORD`, `EVAL_SALES_EMAIL/PASSWORD`; the seeded staging users are the defaults). It checks the stored tool calls and the database, not just the wording:

1. Creates a deal from a chat request.
2. Multi-step chat edit (quantity, funder, SIM cost), then Undo as a group restores everything.
3. The instalment example (own the devices, 20% deposit, 18 months) is modelled through the engine as a Custom scenario, and the reply addresses cash.
4. Threshold breach: says so and routes to Management; no approval happens.
5. Role limits: a Sales user can't edit someone else's deal or approve.
6. Customer mode: no unit costs or margins in the reply.
7. Uploaded proposal with a VAT error and a below-limit price is flagged and routed for approval, not converted.
8. A revised quote is matched to the existing opportunity and offered for review.

Deterministic guardrails (toolset, confirmations, schemas, redaction, scenario patches, the instalment structure) run in CI as unit tests: `lib/advisor/*.test.ts`.
