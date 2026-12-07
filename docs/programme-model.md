# Opportunity (programme) model

The scenario engine (`lib/engine`) prices one bill of materials as a sale, rental or custom deal. Some opportunities don't fit that shape. They combine a development fee, hardware that is partly sold and partly rented, per-unit recurring services and fixed monthly fees, all on a rollout that runs for years and often sits behind a pilot gate. The **opportunity model** covers that shape. It is stored as JSON on `Deal.programme`, versioned with the deal, and runs entirely in the browser and on the server from `lib/programme`.

Where to find it:

- **Opportunity model** button on a deal → `/deals/[id]/programme`
- **Opportunities** in the sidebar → `/programmes`, which compares every deal that has a model

## Building blocks

| Part | What it is |
|---|---|
| **Drivers** | Named sizing inputs (e.g. trucks, cylinders, km of cable), each marked Confirmed / Assumed / To be confirmed. |
| **Rollout** | Phases with month ranges and either a unit count or a % of a driver. Units are spread evenly across a phase's months. |
| **Streams** | The revenue lines. There are five types: **Project** (a fee with payment milestones and work months, which can be credited against other streams); **Units sold** (with customer and supplier payment terms); **Units rented** (rent, term, bad debt, warranty); **Per-unit service** (monthly or yearly, with a term or open-ended, plus a renewal %); **Fixed monthly**. Every cost and price carries a status. Hardware costs can be entered in USD × FX × landed factor, and prices can be set by margin. |
| **Gates** | Months where the deal can stop. A gate with a probability feeds the risk-weighted figures, and cash after the gate is multiplied by the cumulative chance of Go. |
| **Cases** | Named changes to the base, written as path overrides (`streams.truck-rent.monthlyRent = 278`). Picking a case recomputes the whole page. |
| **Assumptions** | A register of what the figures rest on, with status and impact. It is shown so the high-impact assumed items get confirmed before the deal goes to a funder or for approval. |

## Conventions

- Month 1 is the first month of the programme. Every cash flow lands in the month the money moves, not the month it is earned.
- **Funding cost** is charged monthly at rate ÷ 12 on a negative opening balance and compounds. The **Rental book** basis charges it only on the hardware G Matrix carries on rentals, which is how the source workbooks treat it. The **Whole programme** basis charges it on the full cumulative balance.
- **Peak funding** is the lowest point of cumulative cash, shown as a positive number. **Break-even** is the first month cumulative cash is back at or above zero after going negative.
- NPV is at the programme's discount rate on monthly flows. IRR is annualised, and n/a where cash never goes negative.
- Yearly services bill annually in advance from each unit's install month, with the final part year pro-rated to the horizon. The aMadlozi workbook bills Sigfox monthly, so its "first 36 months" figures differ slightly. Lifetime totals agree.
- A **sensitivity** lever moves one input at a time from the case being viewed. Cost levers keep prices where they are, so margin-priced lines don't hide cost risk.

## Loading the source opportunities

The four opportunities from the GMatrix folder are coded in `lib/programme/fixtures`, each with its sources, gates and assumption register. `scripts/import-programmes.ts` loads them and is safe to re-run. It matches on an `[import:<key>]` tag in the deal notes and fills only empty customer fields:

```bash
npx tsx scripts/import-programmes.ts --owner someone@company   # --only gmx-netstream-cylinders
```

On Railway, `IMPORT_OPPORTUNITIES=new` adds any opportunity that is not in yet and leaves the rest alone, so it is safe to leave on. `IMPORT_OPPORTUNITIES=true` reloads every imported deal from the fixtures (overwriting edits made in the app): use it for one deploy only.
