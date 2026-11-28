/**
 * What Claude extracts from a quote, proposal, tender, PO or customer email (brief §6.2, §10.1).
 * Used as the structured-output schema, so the response always parses. Confidence is per field so
 * the review sheet can highlight what to check. Nothing here is trusted until the user confirms.
 */

import { z } from 'zod/v4';

const conf = z.number().describe('Your confidence in this value from 0 to 1.');

export const extractionSchema = z.object({
  documentType: z.enum(['QUOTE', 'PROPOSAL', 'TENDER', 'PURCHASE_ORDER', 'REVISED_QUOTE', 'COUNTER_OFFER', 'EMAIL', 'OTHER']),
  documentTypeConfidence: conf,
  documentReference: z.string().nullable().describe('The document’s own number or reference, e.g. a quote or PO number.'),
  existingDealReference: z.string().nullable().describe('A G Matrix deal reference such as GM-2026-0002 if the document mentions one.'),
  customer: z.object({
    name: z.string().nullable(),
    nameConfidence: conf,
    registrationNo: z.string().nullable(),
    vatNo: z.string().nullable(),
    contactPerson: z.string().nullable(),
    email: z.string().nullable(),
    phone: z.string().nullable(),
    address: z.string().nullable(),
    isReseller: z.boolean().describe('True if the buyer is reselling to an end user.'),
  }),
  endUser: z.string().nullable(),
  lineItems: z.array(
    z.object({
      description: z.string(),
      productId: z.string().nullable().describe('The id of the matching catalogue product, or null if none matches.'),
      matchConfidence: conf,
      quantity: z.number(),
      unitPrice: z.number().nullable().describe('Once-off price per unit excluding VAT.'),
      monthlyFee: z.number().nullable().describe('Recurring monthly fee per unit excluding VAT.'),
      recurring: z.boolean(),
    }),
  ),
  structure: z.enum(['SALE', 'RENTAL', 'INSTALMENT', 'HYBRID', 'PILOT', 'UNKNOWN']),
  structureConfidence: conf,
  pricesIncludeVat: z.boolean(),
  termMonths: z.number().nullable(),
  termConfidence: conf,
  escalationPct: z.number().nullable(),
  installationFee: z.number().nullable(),
  depositPct: z.number().nullable(),
  instalments: z.number().nullable(),
  paymentTerms: z.string().nullable(),
  startDate: z.string().nullable().describe('ISO date (YYYY-MM-DD) if stated.'),
  validUntil: z.string().nullable().describe('ISO date (YYYY-MM-DD) if stated.'),
  statedTotals: z.object({ excludingVat: z.number().nullable(), vat: z.number().nullable(), includingVat: z.number().nullable(), monthlyExcludingVat: z.number().nullable() }),
  slaQuoted: z.boolean(),
  personalDataProcessed: z.boolean(),
  specialConditions: z.array(z.string()).describe('Terms that differ from a standard G Matrix agreement, quoted briefly.'),
  summary: z.string().describe('One plain-English sentence describing the deal.'),
  missingForAgreement: z.array(z.string()).describe('Details still needed for a binding agreement.'),
  concerns: z.array(z.string()).describe('Anything inconsistent or unclear you noticed, in plain language.'),
});

export type Extraction = z.infer<typeof extractionSchema>;
