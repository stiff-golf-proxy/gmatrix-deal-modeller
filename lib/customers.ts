/** Fields a binding agreement needs from the customer record (brief §10.1 "what's missing"). */
export function missingForContract(c: { registrationNo: string | null; physicalAddress: string | null; contactPerson: string | null }): string[] {
  const missing: string[] = [];
  if (!c.registrationNo) missing.push('registration no.');
  if (!c.physicalAddress) missing.push('address');
  if (!c.contactPerson) missing.push('contact');
  return missing;
}

/** MRR of a deal's selected scenario, from its cached engine results. */
export function selectedMrr(scenarios: { selected: boolean; results: unknown }[]): number {
  const s = scenarios.find((x) => x.selected) ?? scenarios[0];
  const mrr = (s?.results as { mrr?: number } | null)?.mrr;
  return typeof mrr === 'number' ? mrr : 0;
}

export const OPEN_STAGES = ['LEAD', 'QUALIFIED', 'MODELLING', 'PROPOSED', 'NEGOTIATION', 'AWAITING_APPROVAL', 'APPROVED', 'SENT_TO_DRAFTSMITH'] as const;
