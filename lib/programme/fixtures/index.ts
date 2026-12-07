import type { ProgrammeDraft } from '../schema';
import { AMADLOZI } from './amadlozi';
import { FIDELITY } from './fidelity';
import { NETSTREAM } from './netstream';
import { PECANWOOD } from './pecanwood';
import { PRODIGY } from './prodigy';

export interface OpportunityRecord {
  /** Stable import key: re-importing updates the same deal. */
  key: string;
  customer: { companyName: string; registrationNo?: string; vatNo?: string; contactPerson?: string; email?: string; phone?: string; physicalAddress?: string };
  deal: {
    title: string;
    stage: 'LEAD' | 'QUALIFIED' | 'MODELLING' | 'PROPOSED' | 'NEGOTIATION';
    reference: string;
    stageChangedAt: string;
    expectedCloseDate: string | null;
    endUserReference?: string;
    nextAction: string | null;
    notes: string;
  };
  programme: ProgrammeDraft;
}

/** The opportunities in the GMatrix folder (December 2026). */
export const ALL_PROGRAMMES: Record<string, OpportunityRecord> = {
  amadlozi: {
    key: 'gmx-amadlozi-tipping',
    customer: { companyName: 'aMadlozi', registrationNo: '2021/875979/07', vatNo: '4700314893', contactPerson: 'Pierre Conradie (Director)', email: 'pierre@alpha-group.co.za', phone: '+27 83 265 1905', physicalAddress: '2 Old Main Road, Hluhluwe, 3960' },
    deal: {
      title: 'RAMAC Tipping Control: portal, truck kits and SA exclusivity',
      stage: 'PROPOSED',
      reference: 'GMS-AMAD-2026-01 Rev 2.0',
      stageChangedAt: '2026-12-05',
      expectedCloseDate: '2027-01-04',
      endUserReference: 'Alpha Group',
      nextAction: 'Decide R278 vs R227 rental; confirm AT2, AT2-IO, Sigfox and hosting costs; agree suretyship and cession.',
      notes: 'Proposal Rev 2.0 issued 5 Dec 2026, valid to 4 Jan 2027. Rental dropped from R278 (Rev 1.0) to R227.',
    },
    programme: AMADLOZI,
  },
  netstream: {
    key: 'gmx-netstream-cylinders',
    customer: { companyName: 'Netstream Integrated Solutions', contactPerson: 'Chloé Stanley (Operations)', physicalAddress: 'Derby Downs Office Park, Westville, KwaZulu-Natal' },
    deal: {
      title: 'RAMAC HOP smart cylinder tracking (60,000 cylinders)',
      stage: 'PROPOSED',
      reference: 'GMS-2026-NIS-003 Rev 1.0',
      stageChangedAt: '2026-12-04',
      expectedCloseDate: '2027-01-03',
      nextAction: 'Client to choose capital or subscription; quote own-tag development and installation before Phase 0; confirm hazardous areas.',
      notes: 'Bluetooth basis; replaces the ultrasonic LPG work. Valid 30 days from 4 Dec 2026.',
    },
    programme: NETSTREAM,
  },
  pecanwood: {
    key: 'gmx-pecanwood-p1u',
    customer: { companyName: 'Bidvest Protea Coin' },
    deal: {
      title: 'RAMAC P1 Ultra estate safety service: Pecanwood Estate',
      stage: 'PROPOSED',
      reference: 'Pecanwood P1U proposal (17 Nov 2026)',
      stageChangedAt: '2026-11-17',
      expectedCloseDate: '2026-12-17',
      endUserReference: 'Pecanwood Estate',
      nextAction: 'Confirm quantity (min 2,000), plan mix and 12-month vs 3-year term before the 17 Dec validity date.',
      notes: 'Residents buy from Bidvest Protea Coin; G-Matrix invoices Bidvest Protea Coin only. Interactive mock-ups shared.',
    },
    programme: PECANWOOD,
  },
  prodigy: {
    key: 'gmx-prodigy-md1l',
    customer: { companyName: 'Prodigy Digital', contactPerson: 'Aleshan Maistry (Founder and CEO)', email: 'aleshan@prodigydigital.co.za', physicalAddress: 'Johannesburg, Gauteng' },
    deal: {
      title: 'RAMAC MD1L underground cable network: preferred supplier MOU',
      stage: 'QUALIFIED',
      reference: 'GMS-PRD-2611-03 (MOU draft)',
      stageChangedAt: '2026-12-01',
      expectedCloseDate: null,
      nextAction: 'Send programme pricing addendum GMS-PRD-2611-02; get MOU comments and signature (Stage 1 R100k).',
      notes: 'Draft MOU sent 1 Dec 2026. Proposal GMS-PRD-2611-01 submitted 25 Nov 2026.',
    },
    programme: PRODIGY,
  },
  fidelity: {
    key: 'gmx-fidelity-p1u-enclosure',
    customer: { companyName: 'Fidelity ADT (Fidelity Security Group)' },
    deal: {
      title: 'RAMAC P1 Ultra in a co-branded Fidelity ADT enclosure',
      stage: 'LEAD',
      reference: 'P1U Enclosure Concepts (Realise Product Design, 8 Nov 2026)',
      stageChangedAt: '2026-11-08',
      expectedCloseDate: null,
      nextAction: 'Quote 5,000 a month: agree term, price tier and plan mix; confirm supply capacity; get the enclosure concept choice (1–4) and a tooling quote from Realise.',
      notes: 'Four enclosure concepts drawn by Realise Product Design (R Vorster, 8 Nov 2026), Fidelity and ADT logos on the face, P1 Ultra board inside. Concept 1 detailed: spark-eroded finish, silicone membrane, side button pivoting on a centre rib. Fidelity ADT is looking to acquire 5,000 units a month. Prices in the model are the Standard 2026_06 list at that volume; no quote yet.',
    },
    programme: FIDELITY,
  },
};
