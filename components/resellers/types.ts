import type { PerfRow, PeriodKey } from '@/lib/resellers/performance';

export interface ResellerData {
  id: string;
  name: string;
  registeredName: string;
  tradingName: string | null;
  registrationNo: string | null;
  vatNo: string | null;
  bbbeeLevel: number | null;
  bbbeeExpiry: string | null;
  physicalAddress: string | null;
  postalAddress: string | null;
  region: string | null;
  country: string | null;
  city: string | null;
  website: string | null;
  latitude: number | null;
  longitude: number | null;
  status: 'PROSPECT' | 'ACTIVE' | 'SUSPENDED' | 'TERMINATED';
  creditTermsDays: number | null;
  creditLimit: number | null;
  territory: string | null;
  exclusivity: boolean;
  volumeTargetUnits: number | null;
  annuityTargetMrr: number | null;
  agreementStart: string | null;
  agreementEnd: string | null;
  renewalDate: string | null;
  accountManagerId: string | null;
  accountManager: string | null;
  agreementState: 'none' | 'active' | 'renewal_due' | 'expired';
}
export interface ContactData { id: string; name: string; role: string | null; email: string | null; phone: string | null; isDirector: boolean }
export interface DocumentData { id: string; type: string; fileName: string; expiresAt: string | null; status: string | null; fromDraftSmith: boolean; stored: boolean; expiry: 'none' | 'ok' | 'due_60' | 'due_30' | 'expired'; createdAt: string }
export interface PriceListData { id: string; name: string; hardwareDiscountPct: number | null; effectiveFrom: string; effectiveTo: string | null; inForce: boolean; items: { productId: string; wholesalePrice: number | null; monthlyServiceFee: number | null; monthlyRentalFee: number | null }[] }
export interface ProductData { id: string; name: string; sku: string; active: boolean; listPrice: number; listMonthly: number; listPlatformAnnual: number }
export interface NoteData { id: string; kind: string; body: string; author: string; createdAt: string }
export interface DealData { id: string; reference: string; title: string; endUser: string | null; stage: string; stageTone: 'positive' | 'negative' | 'caution' | 'neutral'; owner: string; structure: 'SALE' | 'RENTAL' | 'CUSTOM' | null; hardware: number; mrr: number; tcv: number; modelled: boolean; updatedAt: string }
export interface AgreementData { templateName: string | null; fields: { key: string; label: string; missing: boolean; filled: boolean }[] }

export interface ProfileProps {
  tab: 'performance' | 'details' | 'prices' | 'documents' | 'deals' | 'notes';
  period: PeriodKey;
  editable: boolean;
  canAssign: boolean;
  canSendToDraftSmith: boolean;
  mockDraftSmith: boolean;
  reseller: ResellerData;
  contacts: ContactData[];
  documents: DocumentData[];
  priceLists: PriceListData[];
  products: ProductData[];
  notes: NoteData[];
  users: { id: string; name: string }[];
  perf: PerfRow;
  deals: DealData[];
  agreement: AgreementData;
}
