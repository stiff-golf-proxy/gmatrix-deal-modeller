# Calculation engine: assumptions to confirm

The brief says to ask before assuming anything that affects financial calculations. The engine
(`lib/engine`) needed a default for each item below so it could be built and tested. **Each one is
a single, isolated decision in the code.** Changing one means editing one function and its tests.

Finance should confirm or correct each item before deals are modelled for real.

| # | Topic | What the engine does now | Where |
|---|---|---|---|
| 1 | **When monthly fees are received** | In arrears: months 1…n. You can switch a scenario to *in advance* (months 0…n-1). | `billingTiming` |
| 2 | **Escalation** | Steps up every 12 billed months: fee × (1 + e)^⌊(k−1)/12⌋. Applies only to monthly fees. The platform fee and costs stay flat. | `scenario.ts` |
| 3 | **Platform fee (sale)** | Per unit per year, billed yearly in advance (months 0, 12, 24…). A final part-year is charged pro rata. | `scenario.ts` |
| 4 | **Annual additional costs** | Fall at months 0, 12, 24… while the month is before the end of the term. | `scenario.ts` |
| 5 | **"Per unit"** | Multiplies by the total quantity across **all** lines, including kits and gateways. A product-level "counts as a device" flag may be needed. | `scenario.ts` |
| 6 | **Device cost in the Hardware / Annuity split** | The device cost is charged against the revenue it earns. On a **Sale** or **Custom** deal it is a Hardware cost. On a **Rental** it is an Annuity cost, because the device is what the service runs on. Funding costs follow the device cost. *If finance prefers devices always to be Hardware, rental annuity margin will read close to 100% and hardware margin negative.* | `scenario.ts` |
| 7 | **Installation fee** | Treated as once-off **Hardware** revenue at month 0. | `scenario.ts` |
| 8 | **Funder: deposit, funded % and balloon** | The funder pays *funded %* of the hardware cost. G Matrix pays the rest at month 0, plus a deposit to the funder (*deposit %* of the funded amount), which reduces the principal. The balloon is a % of the principal and is paid with the last instalment. Repayments are level instalments in arrears at a nominal annual rate ÷ 12. The upfront fee is a rand amount paid at month 0. | `scenario.ts`, `finance.ts` |
| 9 | **Gross profit vs cash** | GP is economic: it carries the full device cost plus all interest and fees, however the hardware was funded. Cash flow shows the actual timing (deposit, repayments, balloon). | `scenario.ts` |
| 10 | **Device residual value** | Ignored. Rental devices have no value at the end of the term. | — |
| 11 | **Custom / instalment** | Deposit (% of hardware price) at month 0. The balance is repaid in level instalments every *f* months, at the nominal annual rate × f/12. The first instalment falls at *deferral + f*. Interest on instalments counts as **Hardware** revenue. A deferred start also shifts the monthly service fees. | `scenario.ts` |
| 12 | **NPV discount rate** | Treated as an *effective* annual rate, converted to monthly as (1+r)^(1/12) − 1. | `finance.ts` |
| 13 | **IRR** | Monthly IRR, annualised as (1+m)^12 − 1. Shows "n/a" with a reason in two cases. The first is when cash flows never change sign. The second is when cumulative cash never goes negative, as with a sale paid upfront. In that case no cash is invested, so a return figure would be misleading (the formula gives about −67% for the seeded sale). Where there are several roots, the lowest one is reported. | `finance.ts`, `irrStatus` |
| 14 | **Payback month** | The first month from which cumulative cash **stays** at or above zero. A later dip, such as a balloon, moves payback later. Not "first time it touches zero". | `scenario.ts` |
| 15 | **MRR** | Quoted on the starting monthly fee, before escalation. On a sale it includes the platform fee ÷ 12. | `scenario.ts` |
| 16 | **TCV** | Equals total revenue over the term, excluding VAT. | `scenario.ts` |
| 17 | **Overhead-coverage contribution** | Recurring fees, less monthly direct costs, less funder repayments (rentals only). Annual platform fees are spread over the months they cover. | `annuityContribution` |
| 18 | **Customer ROI** | Savings start in month 1. The customer's payback is the first month their cumulative saving covers their cumulative payments, including any upfront amount. | `customer.ts` |
| 19 | **Reseller sale: monthly service fee** *(decided 2026-11-28)* | On a reseller deal a sale bills each line's monthly service fee every month (escalating like any monthly fee), counted as Annuity. The yearly platform fee starts at zero on reseller deals so the reseller isn't charged twice; a direct sale is unchanged. | `scenario.ts` (`saleServiceFees`) |
| 20 | **Reseller price pre-fill** *(decided 2026-11-28)* | Hardware: the reseller's item price, else list less the price list's hardware discount %, else list. Rental fee: the reseller's rental rate, else the list monthly fee — the discount never applies to monthly fees. Sale and custom service fee: the reseller's service fee, else the list platform fee ÷ 12. *Using the service fee on custom (instalment) reseller deals is our assumption — finance to confirm.* Pre-fills only: deals keep the prices they were modelled with. | `lib/resellers/pricing.ts` |
| 21 | **Services** *(added 2026-12-05)* | Lines with their own cost and price, beside the hardware. **Once off** (commissioning, installation): price bills with the hardware (Hardware revenue); cost falls at month 0 and follows the device cost's class. **Recurring**: cost and price per unit per year (billed and costed yearly in advance, months 0, 12…, a final part-year pro rata) or per month (like other monthly fees). Annuity revenue and cost. | `scenario.ts` |
| 22 | **Services on a rental** | A rental's fee is all-in, so service prices are **not billed**; their costs still count. *If some services should be billed on top of a rental, this needs a per-service switch.* | `scenario.ts` |
| 23 | **Escalation on recurring services** | The annual increase applies to recurring service prices and the subscription, stepping on each anniversary. A separate **cost escalation** % applies to recurring service costs (default 0). | `scenario.ts` |
| 24 | **Customer payment milestones (sale)** | Hardware + once-off service income is split across months by %, e.g. 50% on order (month 0) and 50% on delivery (month 2). Must total 100%. Empty = all in the existing "customer pays in month". Installation fee stays at month 0. | `capitalSchedule` |
| 25 | **Supplier payment milestones** | G Matrix's own-cash share of the hardware cost is split across months by % (default 100% at month 0). Funder-paid hardware is unaffected. Service costs are not on this schedule. | `supplierSchedule` |
| 26 | **Subscription (rental)** | An all-in fee per counted unit per month (e.g. per cylinder), added to any per-line monthly fees, escalating like them, counted in MRR. The **Find rate** button finds the lowest rate (to the cent) that reaches a target gross margin or IRR over the term. | `subscription`, `solveSubscriptionRate` |
| 27 | **Worksheet pricing** | Dollar costs × FX rate; hardware ticked *landed* also × the landed factor (freight, duty, clearing). Services are never landed. A price "from margin" is cost ÷ (1 − margin), rounded to the nearest R *x* (0 = to the cent). Margin is on selling price. Rules are re-applied on every edit and again by the server on save; the stored line values are what the engine uses. | `lib/deals/worksheet.ts` |
| 28 | **Cost & margin sheet** | Programme totals are capital + recurring × years at today's prices — no escalation, no timing — to match the internal cost sheets. NPV, IRR, payback and peak cash come from the engine and do include timing. Items marked *quoted later* are listed but left out of every figure. | `costSheet` |
| 29 | **Volume bands** | Each band sets one sizing count and the target margin. Lines priced from the target margin re-price; lines with their own margin, set prices or fixed quantities hold. | `scaleBands` |
| 30 | **Exchange-rate risk** | Selling prices are frozen at today's values and dollar costs re-converted at ±5% and ±10%. No pass-through clause is modelled. | `fxSensitivity` |
| 31 | **Phased rollout** | Each wave is a share of *every* quantity (all lines and services roll out at the same pace). A wave's hardware is bought, invoiced to the customer (sale milestones) and funded from its order month; go-live is order month + the lag. Commissioning, recurring services, monthly fees, the subscription, the platform fee and per-unit costs start at go-live. | `rollout` in `runScenario` |
| 32 | **Term per wave** | Every wave runs the full term from its own go-live, so term totals (revenue, cost, margin) are unchanged; only timing moves. The last billing month is the last go-live + term. Escalation counts anniversaries from each wave's own go-live. | same |
| 33 | **Not phased** | The installation fee and per-deal additional costs fall in month 0. A custom instalment plan (deposit + instalments) stays on the whole contract and is not split by wave. | same |
| 34 | **Funder per wave** | With funder finance, each wave is drawn down at its order month with its own amortisation schedule; the schedules are summed. | same |
| 35 | **Phased vs all at once** | The Rollout panel re-runs the engine without the rollout to show the difference in peak cash, NPV, IRR and payback. | `compareRollout` |
| 36 | **Per-line timing** | Within a rollout a hardware line, service or the rental subscription can roll out *with each wave* (default) or *all with the first wave*, and can be moved some months ahead of the waves (negative = later). Order and go-live move together. Each item can also have its own go-live lag (e.g. gateways live a month after ordering, tags three); otherwise it uses the rollout's. Nothing goes before month 0: an item set earlier is ordered at month 0 and the deal shows a warning. Ignored without a rollout. | `rolloutTiming` |
| 37 | **What follows which line** | Hardware purchase, funder drawdown and sale capital (incl. once-off service prices) are spread by each line's value; the platform fee and per-unit costs by its unit count; monthly fees by each line's fee. Services and the rental subscription follow their own timing; by default the subscription follows the waves (it counts the main units), or it can bill everything from the first go-live (e.g. a minimum commitment) or start some months earlier or later. Per-wave device counts on the timeline exclude lines that go all with the first wave. | same, `stagedItems` |

## Reseller performance (league table)

| # | Topic | What the app does | Where |
|---|---|---|---|
| R1 | **Basis** *(decided 2026-11-28)* | Bookings: deals signed in the period, at full contract value (hardware + annuity over the term), split into Hardware and Annuity. Same basis as the Portfolio dashboard. | `lib/resellers/performance.ts` |
| R2 | **Win rate** | Of the deals that reached Proposed (or later) and were won or lost in the period, the share that signed. | same |
| R3 | **Targets** | Volume: units on deals signed in the last 12 months against the annual unit target. Annuity: monthly recurring revenue in force today (signed, started, within term, not lapsed) against the MRR target. | same |
| R4 | **Flags** | Below target (either target under 100%); annuity share falling (more than 5 points below the previous equal-length period); no activity on any deal for 90 days (active resellers only). | same |
| R5 | **Units** | "Sold" counts units on sale and custom deals; "on annuity" counts units on rental deals. | same |

## Placeholders that are not engine logic

These defaults are used until Admin replaces them in Settings:

- Approval rules: 35% minimum margin, R 500 000 peak cash and R 2 000 000 TCV.
- Discount rate: 12%.
- Stage probabilities.

The seeded product prices and overhead lines are illustrative only.
