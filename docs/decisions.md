# Product decisions

This is a record of decisions made with the product owner. When a decision affects how the app behaves, the place it is implemented is noted.

| Date | Decision | Where |
|---|---|---|
| 2026-11-28 | The app is built as its own repository and Railway project. It talks to DraftSmith over the API, because DraftSmith lives in a separate repo. | — |
| 2026-11-28 | The DraftSmith side (template listing with field schemas, create contract from template, signed contract events) will be built in the DraftSmith repo at build step 9. Until then the app uses a mock. | `lib/integrations/draftsmith` |
| 2026-11-28 | **Brand colours:** blue and orange. Blue is the accent and the Annuity series. G Matrix orange is the Hardware series. The logo keeps its own teal and lime, which are used nowhere else. | `app/globals.css` |
| 2026-11-28 | **Landing page:** Sales lands on the Pipeline. Admin and Management land on Overview (Overhead Coverage). A deep link is still honoured after login. | `app/(app)/start/page.tsx` |
| 2026-11-28 | **Deal Builder:** two panes (inputs and live results) on desktop and iPad landscape. On iPad portrait and phones, results sit in a bottom bar that expands into a sheet. | build step 4 |
| 2026-11-28 | **Proposal ROI:** the customer-ROI section appears only when the customer's theft-cost figures have been entered. Otherwise it is omitted. | build step 7 |

## Open

- Finance to confirm the calculation rules in `engine-assumptions.md`, especially #1, #6, #8 and #14.
