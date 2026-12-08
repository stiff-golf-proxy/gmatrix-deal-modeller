# Product decisions

This is a record of decisions made with the product owner. When a decision affects how the app behaves, the place it is implemented is noted.

| Date | Decision | Where |
|---|---|---|
| 2026-11-28 | The app is built as its own repository and Railway project. It talks to DraftSmith over the API, because DraftSmith lives in a separate repo. | — |
| 2026-11-28 | The DraftSmith side (template listing with field schemas, create contract from template, signed contract events) will be built in the DraftSmith repo at build step 9. Until then the app uses a mock. | `lib/integrations/draftsmith` |
| 2026-11-28 | **Brand colours:** blue and orange. Blue is the accent and the Annuity series. G Matrix orange is the Hardware series. The logo keeps its own teal and lime, which are used nowhere else. | `app/globals.css` |
| 2026-11-28 | **Landing page:** Sales lands on the Pipeline. Admin and Management land on Overview (Overhead Coverage). A deep link is still honoured after login. | `app/(app)/start/page.tsx` |
| 2026-11-28 | **Deal Builder:** two panes (inputs and live results) on desktop and iPad landscape. On iPad portrait and phones, results sit in a bottom bar that expands into a sheet. *Superseded by the Deal Cockpit (Dec 2026).* | build step 4 |
| 2026-11-28 | **Proposal ROI:** the customer-ROI section appears only when the customer's theft-cost figures have been entered. Otherwise it is omitted. | build step 7 |
| 2026-11-28 | **Reseller sale deals** bill a per-product monthly service fee, billed monthly as annuity (not the yearly platform fee). | `lib/deals/scenario.ts`, engine-assumptions #19 |
| 2026-11-28 | **Reseller discount %** applies to hardware only. Monthly fees come from the reseller's rate, else list. | `lib/resellers/pricing.ts`, #20 |
| 2026-11-28 | **League table basis** is bookings (deals signed in the period, full contract value), matching Portfolio. | `lib/resellers/performance.ts`, R1 |
| 2026-11-28 | **Advisor model** defaults to Claude Sonnet 5.5 (the brief's "latest Sonnet"), with Opus 5.5 as the Admin option. | Settings → AI Advisor |

## Advisor (build step 11)

See `docs/advisor.md`. In short: same server actions as the UI; every figure from the engine; changes shown live with Undo; Confirm for proposals and approval submissions; no approve / DraftSmith / delete / settings tools; Customer mode hides internal figures; everything audited "(via Advisor)"; monthly budget and per-user rate limit.

## Resellers (build step 10a)

- **Access:** Admin and Management see every reseller. Sales see only the resellers they are account manager for, and can only put deals through those. A salesperson who adds a reseller becomes its account manager; only Admin or Management reassign.
- **On a reseller deal** the reseller is the customer: the party picker on New deal and New opportunity lists customers and resellers together. The end user is optional and plays no part in pricing or the contract.
- **Reseller agreement:** generated in DraftSmith from the profile (corporate details, director as signatory, territory, credit terms, price list). Required fields must be filled first. When it is signed, the reseller is recorded as having a reseller agreement (so its deals get order schedules, not a duplicate) and a Prospect becomes Active. The renewal prompt appears 90 days before the agreement end date.
- **Document reminders** show on the register and profile at 60 and 30 days before expiry. Emailed reminders need a scheduled job, which comes with production hardening (step 12).

## Opportunity models (Dec 2026)

- Multi-part opportunities (development fee + hardware sold or rented + per-unit services + fixed fees on a rollout) are modelled as an **opportunity model** stored on `Deal.programme`, beside the scenarios rather than replacing them. See `docs/programme-model.md`.
- Saving a model follows the same edit permissions and versioning as scenarios. Pipeline value for a deal with no scenarios uses the model's development and hardware revenue and its peak monthly recurring revenue.
- Every cost and price is marked Confirmed, Assumed or To be confirmed, and the page shows how much of the cost base is confirmed. Pecanwood and Prodigy are loaded with assumed costs until supplier quotes are in.

## Market research (Dec 2026)

- **The AI never decides.** Research runs only write unconfirmed evidence, suggested scores (`MarketCountry.suggestions`), proposed profile fields (`MarketProfile.proposed`), coverage flags and candidates in *Found*. Scores, weights, ranks, stages, candidate statuses and the intro email's approval are set by a person. The one automatic write that changes what people see is coverage status, and a change there raises an alert rather than moving the stage.
- **Evidence rules:** a source URL survives only if the web search returned it in that run; otherwise the claim is saved without a URL and marked Unsourced. Unsourced, unconfirmed evidence never counts. Accepting an AI score needs at least one usable item of evidence and confirms that factor's sourced evidence. Evidence a person adds is confirmed by them.
- **Ranking:** a weighted score exists only when all four factors are scored; otherwise the country is listed under "Needs scores". Ties sort by country code. Weights must total 100 (the sliders move in steps of 5).
- **Coverage cadence:** weekly recheck for shortlisted or profiled countries (stage past Candidate), at most 5 per daily run, skipped when there is no API key. An Unknown result never raises an alert.
- **Candidates:** de-duplicated by normalised domain, then by name, against existing candidates and reseller websites (resellers gained a Website field for this). *Qualified* needs a fit score; *Approved* needs a profile and an intro email, and editing the approved email withdraws the approval. The intro email is sent only from *Approved*, only to the address shown, and only when email delivery is configured. Converting creates a Prospect reseller (country, territory, website, `source = market-research`).
- **Spend:** each run is capped (default R 60, Markets settings) and counted against the Advisor monthly budget; scheduled runs count too. Runs stuck for 20 minutes are marked failed.
- **Not built:** read-only market tools for the AI Advisor (optional in the brief) — left for a follow-up.

## Deal Cockpit (Dec 2026)

The owner wanted to look at a deal and see straight away whether it is a rental or a sale, its terms and the return, and to shape it with radio buttons and sliders without moving between pages. The deal page is now one **Deal Cockpit** (`components/deals/cockpit`, logic in `lib/deals/cockpit.ts`). It is a presentation change only: the engine and its results are unchanged.

- **One screen.** Controls on the left (about 360 px), live results on the right. The header keeps one primary action (Proposal); version history, stage, owner, pipeline details, clone, agreement and the opportunity model sit in a **More** menu.
- **Structure is a choice, not a tab.** Sale / Rental / Both side by side. Both is the default when the deal has a sale and a rental. Choosing a structure the deal doesn't have yet creates it from the existing scenario (`addScenario` with `fromScenarioId`); on an issued version that starts a new version, as any edit does.
- **Linked scenarios.** In Both, the sale and the rental stay separate `DealScenario` rows. The hardware lines (products, quantities, costs), installation and sizing are shared: changing them on one copies them to the other, which keeps its own prices. Quantity, term, installation and escalation are set on both at once. The rental fee, funding, sale price or margin and platform fee belong to their own structure.
- **Sliders with number boxes.** Ranges come from the deal itself: quantity 1 to max(500, 3 × current); rental fee from the cost-recovery fee over the term to three times that; sale price from cost to the 70%-margin price (or margin 0–70%); escalation 0–15%. The number box accepts values outside the range. Quantity keeps the mix of lines and moves sizing drivers the lines follow.
- **Live, then saved.** Every move recomputes with `runScenario` on the client, batched to one recompute per animation frame. Autosave stays per scenario at 700 ms and the server stays authoritative. Changed figures flash.
- **Results.** A card per structure: headline (hardware margin on a sale, MRR on a rental), gross profit, NPV, IRR, payback, peak cash and contract value, with the better figure on each row marked by a tick and a tint (never colour alone). The ★ on a card chooses the scenario for the proposal. Approval status sits on each card. One **verdict line** is computed in code (`verdict()`), never written by AI. The cumulative cash chart shows both structures and marks payback.
- **Folded in.** The Compare page's sensitivity sliders are the **Stress test** toggle (what-if only, never saved) and its month-by-month table and CSV export sit under the results. `/deals/[id]/compare` redirects to the deal. The opportunity model stays a separate tool, linked from More and from a compact card on the deal.
- **Narrow screens.** On iPad portrait and phones the controls come first, with a sticky summary (headline and peak cash per structure) pinned at the bottom while they scroll; the full results and chart follow the controls.
- **Locked versions** disable every control and keep the existing banners. The advisor's change highlight lights the matching control group.

## Open

- Finance to confirm the calculation rules in `engine-assumptions.md`, especially #1, #6, #8, #14 and the custom-deal part of #20.

## Versioning (build step 6)

- A deal's current version is **issued** when it moves to Proposed or later (Proposed, Negotiation, Awaiting approval, Approved).
- The first edit after that archives the issued version as a read-only snapshot and starts the next version. This covers scenarios, lines, costs, the selected scenario and the title.
- The live deal keeps its id, so links, pipeline entries and documents never move. Archived versions are their own rows (`rootDealId` points at the live deal, `isCurrentVersion = false`) and never appear in the library or pipeline.
- Stages a user can set by hand: Lead, Qualified, Modelling, Proposed, Negotiation and Lost (a reason is required). Awaiting approval, Approved, Sent to DraftSmith and Signed are set by their own workflows.

## Approvals (build step 8)

- **Submitting a deal:** the owner submits the ★ scenario. If it is within every rule it is approved straight away, with an "approved automatically" record. If it breaks any rule, it waits in *Awaiting approval* and Management is emailed.
- **Who decides:** Admin and Management approve or send back, and sending back needs a comment. **Nobody approves a deal they own, submitted or edited.** (Originally Management only; Admin added on 30 Nov 2026 at the owner's request.)
- **Scope of an approval:** an approval covers the version that was approved. Editing the deal afterwards starts a new version, withdraws the approval and returns the deal to *Negotiation*. The owner can also withdraw a pending request.
- **Defaults:** the default rules (35% margin floor, R 500 000 peak cash, R 2 000 000 contract value) are placeholders for Admin to replace in **Settings → Approval Rules**.
