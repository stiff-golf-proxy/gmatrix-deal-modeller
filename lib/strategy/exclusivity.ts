import { z } from 'zod';

/**
 * Exclusivity map: who has been promised (or offered) exclusive rights to which product, in which
 * sector and territory; where those promises overlap; and whether the linked deal's modelled rollout
 * meets the minimums that keep each one alive.
 */

export const EXCLUSIVITY_STATUSES = { PROPOSED: 'Proposed', AGREED: 'Agreed', LAPSED: 'Lapsed' } as const;
export type ExclusivityStatus = keyof typeof EXCLUSIVITY_STATUSES;

/** Wildcards: an exclusivity written this way covers every product, sector or territory. */
export const ALL_PRODUCTS = 'All products';
export const ALL_SECTORS = 'All sectors';
export const WORLDWIDE = 'Worldwide';

export const TERRITORIES: Record<string, string> = { ZA: 'South Africa', SADC: 'SADC', MU: 'Mauritius', US: 'United States', GB: 'United Kingdom', [WORLDWIDE]: WORLDWIDE };
export const territoryLabel = (t: string) => TERRITORIES[t] ?? t;

export interface Minimum {
  year: number;
  units: number;
}
export interface Trigger {
  units: number;
  label: string;
}

export interface Exclusivity {
  id: string;
  holder: string;
  entityId: string | null;
  dealId: string | null;
  product: string;
  sector: string;
  territory: string;
  status: ExclusivityStatus;
  /** ISO date (yyyy-mm-dd) or null when not fixed yet. */
  startDate: string | null;
  termMonths: number | null;
  /** Programme month the exclusivity starts, for the volume check. Null = month 1. */
  fromMonth: number | null;
  unitLabel: string | null;
  minimums: Minimum[];
  triggers: Trigger[];
  carveOuts: string | null;
  notes: string | null;
}

const optText = (max: number) => z.string().trim().max(max).optional().nullable();
const optInt = (min: number, max: number) => z.number().int().min(min).max(max).optional().nullable();

export const exclusivityInput = z.object({
  id: z.string().optional(),
  holder: z.string().trim().min(2, 'Say who holds the exclusivity.').max(120),
  entityId: z.string().optional().nullable(),
  dealId: z.string().optional().nullable(),
  product: z.string().trim().min(2, 'Name the product.').max(120),
  sector: z.string().trim().min(2, 'Name the sector.').max(120),
  territory: z.string().trim().min(2, 'Choose a territory.').max(60),
  status: z.enum(['PROPOSED', 'AGREED', 'LAPSED']),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a full date.').optional().nullable(),
  termMonths: optInt(1, 600),
  fromMonth: optInt(1, 240),
  unitLabel: optText(40),
  minimums: z
    .array(z.object({ year: z.number().int().min(1).max(50), units: z.number().min(0).max(1e9) }))
    .max(20)
    .refine((m) => new Set(m.map((x) => x.year)).size === m.length, 'Each contract year can only have one minimum.'),
  triggers: z.array(z.object({ units: z.number().min(0).max(1e9), label: z.string().trim().min(2, 'Describe what each threshold unlocks.').max(160) })).max(10),
  carveOuts: optText(1000),
  notes: optText(1000),
});
export type ExclusivityInput = z.infer<typeof exclusivityInput>;

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
const isWild = (v: string, wild: string) => norm(v) === norm(wild);

/** Whether two values overlap, given the wildcard for that dimension. Returns the narrower value, or null. */
function overlap(a: string, b: string, wild: string): string | null {
  if (norm(a) === norm(b)) return a;
  if (isWild(a, wild)) return b;
  if (isWild(b, wild)) return a;
  return null;
}

function addMonths(iso: string, months: number): number {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.getTime();
}

/** [start, end) in ms; open ends when the date or term isn't fixed. */
export function period(e: Pick<Exclusivity, 'startDate' | 'termMonths'>): [number, number] {
  if (!e.startDate) return [-Infinity, Infinity];
  const start = new Date(`${e.startDate}T00:00:00Z`).getTime();
  return [start, e.termMonths ? addMonths(e.startDate, e.termMonths) : Infinity];
}

export function endDate(e: Pick<Exclusivity, 'startDate' | 'termMonths'>): string | null {
  if (!e.startDate || !e.termMonths) return null;
  return new Date(addMonths(e.startDate, e.termMonths)).toISOString().slice(0, 10);
}

export interface Clash {
  a: string;
  b: string;
  /** CONFLICT: two agreed exclusivities overlap. POTENTIAL: at least one is only proposed. */
  severity: 'CONFLICT' | 'POTENTIAL';
  product: string;
  sector: string;
  territory: string;
}

/** Pairs of live exclusivities, held by different parties, that cover the same product, sector, territory and time. */
export function clashes(list: Exclusivity[]): Clash[] {
  const live = list.filter((e) => e.status !== 'LAPSED');
  const out: Clash[] = [];
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const a = live[i]!;
      const b = live[j]!;
      if (norm(a.holder) === norm(b.holder)) continue;
      const product = overlap(a.product, b.product, ALL_PRODUCTS);
      const sector = overlap(a.sector, b.sector, ALL_SECTORS);
      const territory = overlap(a.territory, b.territory, WORLDWIDE);
      if (!product || !sector || !territory) continue;
      const [as, ae] = period(a);
      const [bs, be] = period(b);
      if (as >= be || bs >= ae) continue;
      out.push({ a: a.id, b: b.id, severity: a.status === 'AGREED' && b.status === 'AGREED' ? 'CONFLICT' : 'POTENTIAL', product, sector, territory });
    }
  }
  return out;
}

export interface YearCheck {
  year: number;
  minimum: number;
  /** Units the deal's rollout puts in that contract year. */
  modelled: number;
  /** The contract year runs past the end of the model, so `modelled` is only part of it. */
  partial: boolean;
  shortfall: number;
}
export interface TriggerCheck extends Trigger {
  /** First programme month the cumulative rollout reaches the threshold; null if it never does. */
  month: number | null;
}

/**
 * Compare a monthly rollout curve (programme month 1 = index 0) with an exclusivity's minimums.
 * Contract year n covers programme months fromMonth + 12(n−1) … fromMonth + 12n − 1; anything
 * deployed before the exclusivity starts (a pilot) counts towards year 1.
 */
export function volumeCheck(curve: number[], e: Pick<Exclusivity, 'fromMonth' | 'minimums' | 'triggers'>): { years: YearCheck[]; triggers: TriggerCheck[] } {
  const from = e.fromMonth ?? 1;
  const sum = (a: number, b: number) => curve.slice(Math.max(0, a - 1), Math.max(0, b)).reduce((s, x) => s + x, 0);
  const years = [...e.minimums]
    .sort((x, y) => x.year - y.year)
    .map(({ year, units }) => {
      const start = year === 1 ? 1 : from + 12 * (year - 1);
      const end = from + 12 * year - 1;
      const modelled = Math.round(sum(start, end) * 100) / 100;
      return { year, minimum: units, modelled, partial: end > curve.length, shortfall: Math.max(0, Math.round((units - modelled) * 100) / 100) };
    });
  const triggers = [...e.triggers]
    .sort((x, y) => x.units - y.units)
    .map((t) => {
      let cum = 0;
      let month: number | null = null;
      for (let m = 0; m < curve.length; m++) {
        cum += curve[m]!;
        if (cum >= t.units - 1e-6) {
          month = m + 1;
          break;
        }
      }
      return { ...t, month };
    });
  return { years, triggers };
}

/** Product × sector grid for one territory (wildcard territories show everywhere). */
export function matrix(list: Exclusivity[], territory: string | null) {
  const shown = list.filter((e) => !territory || norm(e.territory) === norm(territory) || isWild(e.territory, WORLDWIDE));
  const uniq = (vals: string[], wild: string) => {
    const seen = new Map<string, string>();
    for (const v of vals) if (!seen.has(norm(v))) seen.set(norm(v), v);
    return [...seen.values()].sort((a, b) => (isWild(a, wild) ? -1 : isWild(b, wild) ? 1 : a.localeCompare(b)));
  };
  const products = uniq(shown.map((e) => e.product), ALL_PRODUCTS);
  const sectors = uniq(shown.map((e) => e.sector), ALL_SECTORS);
  const cell = (p: string, s: string) => shown.filter((e) => norm(e.product) === norm(p) && norm(e.sector) === norm(s));
  return { products, sectors, cell, shown };
}

/** Fidelity's year-1 minimum is its stated intent, not an agreed figure. */
export const FIDELITY_NOTE = 'Year 1 minimum is Fidelity ADT’s stated 5,000 buttons a month (60,000 from month 7, when monthly supply starts). Not agreed yet: scope, term and later years still to settle.';

/**
 * Starting exclusivities, from the proposals and the strategy discussion. Units only where a document
 * gives them; thresholds that aren't agreed are left blank rather than guessed.
 */
export const STARTING_EXCLUSIVITIES: (Omit<Exclusivity, 'id' | 'entityId' | 'dealId'> & { entityName?: string; dealKey?: string })[] = [
  {
    holder: 'aMadlozi (Alpha Group)',
    dealKey: 'gmx-amadlozi-tipping',
    product: 'RAMAC Tipping Control (AT2)',
    sector: ALL_SECTORS,
    territory: 'ZA',
    status: 'PROPOSED',
    startDate: null,
    termMonths: 36,
    fromMonth: 7,
    unitLabel: 'trucks',
    minimums: [
      { year: 1, units: 150 },
      { year: 2, units: 300 },
      { year: 3, units: 500 },
    ],
    triggers: [],
    carveOuts: null,
    notes: 'Exclusive reseller in South Africa for 36 months from pilot acceptance, with a R10,000 monthly exclusivity fee. Lapses if a yearly minimum is missed (year 1 includes the pilot). Proposal GMS-AMAD-2026-01 Rev 2.0.',
  },
  {
    holder: 'Fidelity JV IP Co',
    entityName: 'Fidelity JV IP Co',
    dealKey: 'gmx-fidelity-p1u-enclosure',
    product: 'RAMAC P1 Ultra (Fidelity ADT enclosure)',
    sector: 'Security and armed response',
    territory: 'ZA',
    status: 'PROPOSED',
    startDate: null,
    termMonths: null,
    fromMonth: 7,
    unitLabel: 'buttons',
    minimums: [{ year: 1, units: 60_000 }],
    triggers: [],
    carveOuts: 'Bidvest Protea Coin (Pecanwood Estate) is buying the standard P1 Ultra for estate security. Check the scope doesn’t cut across it.',
    notes: FIDELITY_NOTE,
  },
  {
    holder: 'Harambe JV IP Co',
    entityName: 'Harambe JV IP Co',
    product: 'Underground sensor (new JV PCB)',
    sector: 'Municipal',
    territory: 'ZA',
    status: 'PROPOSED',
    startDate: null,
    termMonths: null,
    fromMonth: null,
    unitLabel: 'sensors',
    minimums: [],
    triggers: [],
    carveOuts: null,
    notes: 'G-Matrix develops a new PCB, owned by the JV IP Co, once Harambe reaches the volume threshold; municipal-sector exclusivity on that product. Threshold and the municipal-sector definition still to agree. Separate from Prodigy Digital.',
  },
];
