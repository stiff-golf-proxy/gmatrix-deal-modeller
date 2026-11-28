import { randomUUID } from 'node:crypto';
import type { CreateContractRequest, CreateContractResponse, DraftSmithClient, DraftSmithTemplate, TemplateField } from './types';

const f = (key: string, label: string, type: TemplateField['type'] = 'text', required = true): TemplateField => ({ key, label, type, required });

const party = [f('CustomerName', 'Customer name'), f('CustomerRegNo', 'Registration number'), f('CustomerVatNo', 'VAT number', 'text', false), f('CustomerAddress', 'Physical address'), f('SignatoryName', 'Signatory name'), f('SignatoryCapacity', 'Signatory capacity')];
const commercial = [f('ProductSchedule', 'Products and quantities', 'table'), f('TermMonths', 'Term (months)', 'number'), f('StartDate', 'Start date', 'date')];

/** A realistic G Matrix tenant library (12 templates) for development. */
export const MOCK_TEMPLATES: DraftSmithTemplate[] = [
  { id: 'tpl_rental', name: 'Rental / Service Agreement', type: 'rental', fields: [...party, ...commercial, f('MonthlyFee', 'Monthly fee', 'money'), f('Escalation', 'Annual escalation %', 'number'), f('InstallationFee', 'Installation fee', 'money', false), f('OwnershipClause', 'Devices remain G Matrix property', 'boolean')] },
  { id: 'tpl_sale', name: 'Hardware Sale Agreement', type: 'sale', fields: [...party, ...commercial, f('PurchasePrice', 'Purchase price', 'money'), f('PlatformFee', 'Annual platform fee', 'money'), f('PaymentTerms', 'Payment terms')] },
  { id: 'tpl_instalment', name: 'Instalment Sale Agreement', type: 'instalment', fields: [...party, ...commercial, f('PurchasePrice', 'Purchase price', 'money'), f('Deposit', 'Deposit', 'money'), f('InstalmentSchedule', 'Instalment schedule', 'table'), f('InterestRate', 'Interest rate %', 'number', false)] },
  { id: 'tpl_hybrid', name: 'Hybrid Agreement', type: 'hybrid', fields: [...party, ...commercial, f('UpfrontCharge', 'Upfront hardware charge', 'money'), f('MonthlyFee', 'Monthly service fee', 'money')] },
  { id: 'tpl_reseller', name: 'Reseller Supply Agreement', type: 'reseller_supply', fields: [...party, f('Territory', 'Territory'), f('PriceList', 'Wholesale price list', 'table'), f('CreditTerms', 'Credit terms (days)', 'number')] },
  { id: 'tpl_msa', name: 'Master Services Agreement', type: 'msa', fields: [...party, f('EffectiveDate', 'Effective date', 'date')] },
  { id: 'tpl_order', name: 'Rental Order Schedule', type: 'order_schedule', fields: [f('CustomerName', 'Customer name'), f('MsaReference', 'MSA reference'), ...commercial, f('MonthlyFee', 'Monthly fee', 'money')] },
  { id: 'tpl_sla', name: 'Service Level Agreement', type: 'sla', fields: [f('CustomerName', 'Customer name'), f('ServiceLevel', 'Service level'), f('ResponseHours', 'Response time (hours)', 'number')] },
  { id: 'tpl_pilot', name: 'Pilot / Proof-of-Concept Agreement', type: 'pilot', fields: [...party, f('PilotUnits', 'Pilot units', 'number'), f('PilotMonths', 'Pilot duration (months)', 'number'), f('SuccessCriteria', 'Success criteria', 'longtext')] },
  { id: 'tpl_nda', name: 'Mutual NDA', type: 'nda', fields: party },
  { id: 'tpl_popia', name: 'POPIA Data Processing Addendum', type: 'popia', fields: [f('CustomerName', 'Customer name'), f('DataCategories', 'Categories of personal data', 'longtext')] },
  { id: 'tpl_renewal', name: 'Renewal Agreement', type: 'renewal', fields: [f('CustomerName', 'Customer name'), f('OriginalContractRef', 'Original contract'), ...commercial] },
].map((t) => ({ ...t, status: 'published' as const, version: 1, updatedAt: '2026-11-01T00:00:00.000Z' }));

export class MockDraftSmithClient implements DraftSmithClient {
  private contracts = new Map<string, CreateContractResponse>();

  async listTemplates() {
    return MOCK_TEMPLATES;
  }

  async createContract(req: CreateContractRequest): Promise<CreateContractResponse> {
    const existing = this.contracts.get(req.idempotencyKey);
    if (existing) return existing; // idempotent, like the real API must be
    if (!MOCK_TEMPLATES.some((t) => t.id === req.templateId)) throw new Error(`Unknown template ${req.templateId}`);
    // Unique across restarts, so a simulated webhook can never hit another record's contract.
    const id = `mock_${randomUUID().slice(0, 12)}`;
    const res: CreateContractResponse = { contractId: id, status: 'generated', url: `https://draftsmith.example/contracts/${id}` };
    this.contracts.set(req.idempotencyKey, res);
    return res;
  }

  async testConnection() {
    return { ok: true, tenant: 'G Matrix (mock)' };
  }
}
