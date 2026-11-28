import type { Extraction } from './schema';

/**
 * Local testing only (QUOTE_EXTRACTION_MODE=fixture, never set in staging or production): a canned
 * extraction so the review flow can be exercised without calling Claude. Reads a few obvious values
 * from plain-text documents so different test files give different results.
 */
export function fixtureExtraction(text: string, catalogue: { id: string; name: string; aliases: string[] }[]): Extraction {
  const num = (re: RegExp) => {
    const m = text.match(re);
    return m?.[1] ? Number(m[1].replace(/[ ,]/g, '')) : null;
  };
  const pro = catalogue.find((c) => /pro/i.test(c.name)) ?? catalogue[0];
  const qty = num(/(\d[\d\s,]*)\s*(?:x|units|trackers)/i) ?? 100;
  const fee = num(/R\s?([\d ,.]+)\s*(?:per unit )?(?:per|\/)\s*month/i) ?? 199;
  const term = num(/(\d+)[- ]month/i) ?? 36;
  const customer = text.match(/(?:To|Customer|Prepared for):\s*(.+)/i)?.[1]?.trim() ?? 'Unknown customer';
  const install = num(/install(?:ation)?[^R\n]*R\s?([\d ,.]+)/i);
  const excl = num(/total excl(?:uding)? VAT[^R\n]*R\s?([\d ,.]+)/i);
  const vat = num(/VAT \(15%\)[^R\n]*R\s?([\d ,.]+)/i);
  const incl = num(/total incl(?:uding)? VAT[^R\n]*R\s?([\d ,.]+)/i);
  const isPo = /purchase order/i.test(text);
  return {
    documentType: isPo ? 'PURCHASE_ORDER' : /revised/i.test(text) ? 'REVISED_QUOTE' : 'PROPOSAL',
    documentTypeConfidence: 0.9,
    documentReference: text.match(/(?:Quote|PO|Ref)[^\w]*(?:no\.?|number)?[:#]?\s*([A-Z0-9-]{3,})/i)?.[1] ?? null,
    existingDealReference: text.match(/GM-\d{4}-\d{4}/)?.[0] ?? null,
    customer: { name: customer, nameConfidence: 0.92, registrationNo: text.match(/\d{4}\/\d{6}\/\d{2}/)?.[0] ?? null, vatNo: text.match(/\b4\d{9}\b/)?.[0] ?? null, contactPerson: text.match(/Attention:\s*(.+)/i)?.[1]?.trim() ?? null, email: text.match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0] ?? null, phone: null, address: null, isReseller: false },
    endUser: null,
    lineItems: [{ description: pro?.name ?? 'Tracker', productId: pro?.id ?? null, matchConfidence: 0.88, quantity: qty, unitPrice: null, monthlyFee: fee, recurring: true }],
    structure: 'RENTAL',
    structureConfidence: 0.85,
    pricesIncludeVat: false,
    termMonths: term,
    termConfidence: 0.9,
    escalationPct: num(/(\d+(?:\.\d+)?)\s*%\s*(?:annual )?escalation/i),
    installationFee: install,
    depositPct: null,
    instalments: null,
    paymentTerms: 'Monthly in arrears',
    startDate: null,
    validUntil: text.match(/valid until:?\s*(\d{4}-\d{2}-\d{2})/i)?.[1] ?? null,
    statedTotals: { excludingVat: excl, vat, includingVat: incl, monthlyExcludingVat: num(/monthly total[^R\n]*R\s?([\d ,.]+)/i) },
    slaQuoted: /\bSLA\b|service level/i.test(text),
    personalDataProcessed: /personal (data|information)/i.test(text),
    specialConditions: /penalt/i.test(text) ? ['Customer asks for penalties of 5% of the monthly fee for every hour of downtime.'] : [],
    summary: `${term}-month rental of ${qty} trackers to ${customer} at R${fee} per unit per month.`,
    missingForAgreement: ['Signatory name and capacity', 'Start date'],
    concerns: [],
  };
}
