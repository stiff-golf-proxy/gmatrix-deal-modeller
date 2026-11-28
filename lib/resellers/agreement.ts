import type { TemplateField } from '@/lib/integrations/draftsmith/types';

export interface ResellerForContract {
  registeredName: string;
  tradingName: string | null;
  registrationNo: string | null;
  vatNo: string | null;
  physicalAddress: string | null;
  territory: string | null;
  exclusivity: boolean;
  creditTermsDays: number | null;
  creditLimit: number | null;
  volumeTargetUnits: number | null;
  annuityTargetMrr: number | null;
  agreementStart: string | null; // YYYY-MM-DD
  agreementEnd: string | null;
  contacts: { name: string; role: string | null; isDirector: boolean }[];
  priceList: { name: string; hardwareDiscountPct: number | null; items: { item: string; sku: string; wholesalePrice: number | null; monthlyServiceFee: number | null; monthlyRentalFee: number | null }[] } | null;
}

export interface ContractField {
  key: string;
  label: string;
  required: boolean;
  value: unknown;
  missing: boolean;
}

/**
 * Reseller Supply Agreement fields from the reseller's record (brief §9.2): corporate details and
 * commercial terms populate the contract automatically. Template fields we don't know stay empty
 * and, if required, block sending — nothing is invented.
 */
export function resellerAgreementFields(schema: TemplateField[], r: ResellerForContract): ContractField[] {
  const signatory = r.contacts.find((c) => c.isDirector) ?? r.contacts[0] ?? null;
  const values: Record<string, unknown> = {
    CustomerName: r.registeredName,
    TradingName: r.tradingName,
    CustomerRegNo: r.registrationNo,
    CustomerVatNo: r.vatNo,
    CustomerAddress: r.physicalAddress,
    SignatoryName: signatory?.name ?? null,
    SignatoryCapacity: signatory?.role ?? null,
    Territory: r.territory,
    Exclusivity: r.exclusivity,
    CreditTerms: r.creditTermsDays,
    CreditLimit: r.creditLimit,
    VolumeTarget: r.volumeTargetUnits,
    AnnuityTarget: r.annuityTargetMrr,
    StartDate: r.agreementStart,
    EffectiveDate: r.agreementStart,
    EndDate: r.agreementEnd,
    PriceList: r.priceList
      ? r.priceList.items.length
        ? r.priceList.items
        : r.priceList.hardwareDiscountPct !== null
          ? [{ item: 'All catalogue hardware', discountOffListPct: r.priceList.hardwareDiscountPct }]
          : null
      : null,
  };
  return schema.map((f) => {
    const v = values[f.key] ?? null;
    const empty = v === null || v === '' || (Array.isArray(v) && v.length === 0);
    return { key: f.key, label: f.label, required: f.required, value: v, missing: f.required && empty };
  });
}

/** Renewal workflow: flag 90 days before the agreement ends (brief §9.2). */
export function agreementState(end: Date | null, today = new Date()): 'none' | 'active' | 'renewal_due' | 'expired' {
  if (!end) return 'none';
  const days = (end.getTime() - today.getTime()) / 86_400_000;
  if (days < 0) return 'expired';
  return days <= 90 ? 'renewal_due' : 'active';
}

/** Document expiry reminders at 60 and 30 days (brief §9.1). */
export function expiryState(expiresAt: Date | null, today = new Date()): 'none' | 'ok' | 'due_60' | 'due_30' | 'expired' {
  if (!expiresAt) return 'none';
  const days = (expiresAt.getTime() - today.getTime()) / 86_400_000;
  if (days < 0) return 'expired';
  if (days <= 30) return 'due_30';
  if (days <= 60) return 'due_60';
  return 'ok';
}
