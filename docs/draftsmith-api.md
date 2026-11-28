# DraftSmith API: the contract the Deal Modeller expects

The Deal Modeller talks to G Matrix's white-label DraftSmith tenant only through `lib/integrations/draftsmith`. Today the app runs against a mock (`DRAFTSMITH_MODE=mock`). The live client (`http.ts`) implements the contract below.

**Status: proposed.** DraftSmith currently exposes only `GET /v1/contracts`, `GET /v1/contracts/:id` and `GET /v1/compliance`, plus generic signed webhooks. The endpoints below must be built in the DraftSmith repository, or confirmed against its published API, before setting `DRAFTSMITH_MODE=live`.

## Authentication

Every request carries `Authorization: Bearer <tenant API key>`. The key needs the scopes `templates:read` and `contracts:write`. It is stored only as a server environment variable (`DRAFTSMITH_API_KEY`) and is never sent to the browser.

## Endpoints

### `GET /v1/me`

Used by the connection test.

```json
{ "tenant": { "id": "ten_…", "name": "G Matrix" } }
```

### `GET /v1/templates?include=fields`

Lists the agreement library with field schemas. New templates appear in the Deal Modeller after **Sync from DraftSmith**, with no code change.

```json
{
  "data": [
    {
      "id": "tpl_rental",
      "name": "Rental / Service Agreement",
      "type": "rental",
      "status": "published",
      "version": 3,
      "updatedAt": "2026-11-01T00:00:00Z",
      "fields": [
        { "key": "CustomerName", "label": "Customer name", "type": "text", "required": true },
        { "key": "ProductSchedule", "label": "Products and quantities", "type": "table", "required": true },
        { "key": "MonthlyFee", "label": "Monthly fee", "type": "money", "required": true }
      ]
    }
  ]
}
```

- `type` is a free label. The Deal Modeller uses `msa` and `reseller_supply` to record signed master agreements on the customer.
- Field `type` is one of `text | number | money | date | boolean | table | longtext`.

### `POST /v1/contracts`

Sends one request per agreement in the pack. Headers include `Idempotency-Key: <dealId>:<version>:<templateId>`. A repeated key must return the original contract, not create a second one.

```json
{
  "templateId": "tpl_rental",
  "packReference": "GM-2026-0002-v4",
  "idempotencyKey": "cmx…:4:tpl_rental",
  "externalReference": { "dealId": "cmx…", "dealVersion": 4 },
  "fields": { "CustomerName": "Acme Mining (Pty) Ltd", "MonthlyFee": 28218, "ProductSchedule": [{ "item": "G Matrix Tracker Pro", "sku": "GM-TRK-PRO", "quantity": 122, "unitPrice": null, "monthlyFee": 189 }] },
  "legalReviewItems": []
}
```

Response `201` (or `200` for a replayed idempotency key):

```json
{ "contractId": "ctr_…", "status": "generated", "url": "https://…/contracts/ctr_…" }
```

- Agreements that share a `packReference` should appear together as one pack in DraftSmith.
- A **Reseller Supply Agreement** generated from a reseller's profile (not from a deal) sends `externalReference: { "resellerId": "…" }` instead of a deal reference, with `Idempotency-Key: reseller:<resellerId>:<templateId>:<initial|renewal>-<date>`. Its webhook events update the agreement on the reseller's profile.
- `legalReviewItems` are special conditions from the quote. DraftSmith flags them for legal review instead of accepting them silently.
- On `4xx` the Deal Modeller does not retry. On `429` and `5xx` it retries with exponential backoff (0.5 s, 1 s, 2 s).

## Webhooks

`POST {APP_URL}/api/webhooks/draftsmith`

Events: `contract.generated`, `contract.sent`, `contract.viewed`, `contract.signed`, `contract.expired`, `contract.lapsed`.

```json
{ "id": "evt_…", "event": "contract.signed", "occurredAt": "2026-12-01T09:30:00Z", "contractId": "ctr_…", "externalReference": { "dealId": "cmx…", "dealVersion": 4 } }
```

**Signature.** The header is `x-draftsmith-signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">`, keyed with `DRAFTSMITH_WEBHOOK_SECRET`. The Deal Modeller rejects bad signatures and timestamps older than five minutes, and de-duplicates by `id`. The scheme is implemented in `lib/integrations/draftsmith/webhook.ts`; adjust it to match DraftSmith's actual scheme.

**What each event does in the Deal Modeller:**

- Each event updates the agreement's status.
- When every agreement in the pack is signed, the deal becomes **Signed** and starts counting towards Overhead Coverage.
- A signed `msa` or `reseller_supply` is recorded on the customer or reseller, so their next deal gets an order schedule rather than a duplicate master agreement.
- `expired` or `lapsed` before signature marks the deal **Lapsed**.
