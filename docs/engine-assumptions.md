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

## Placeholders that are not engine logic

These defaults are used until Admin replaces them in Settings:

- Approval rules: 35% minimum margin, R 500 000 peak cash and R 2 000 000 TCV.
- Discount rate: 12%.
- Stage probabilities.

The seeded product prices and overhead lines are illustrative only.
