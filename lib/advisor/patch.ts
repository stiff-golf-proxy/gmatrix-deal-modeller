import { z } from 'zod';
import { autoScenarioName, fillMissingPrices, isDefaultTiming, lineFromProduct, type CatalogueProduct, type ScenarioDraft } from '@/lib/deals/scenario';
import { resolveDraft } from '@/lib/deals/worksheet';

/**
 * A chat edit to a scenario (brief §11.2). Applied to the saved draft and then saved through the same
 * `saveScenario` action the Deal Builder uses, which re-validates everything server-side.
 */
const money = z.number().finite().min(0).max(1e10);
export const scenarioPatchSchema = z.object({
  name: z.string().trim().min(1).max(60).optional().describe('Rename the scenario.'),
  type: z.enum(['SALE', 'RENTAL', 'CUSTOM']).optional(),
  termMonths: z.number().int().min(1).max(120).optional(),
  installationFee: money.optional(),
  escalationPct: z.number().min(0).max(50).optional(),
  platformFeeAnnual: money.optional().describe('Sale only: platform fee per unit per year.'),
  discountRatePct: z.number().min(0).max(100).optional(),
  billingTiming: z.enum(['ADVANCE', 'ARREARS']).optional(),
  salePaymentMonth: z.number().int().min(0).max(12).optional(),
  lines: z
    .array(
      z.object({
        product: z.string().describe('Product id, SKU or name from the catalogue. A product already on the scenario is changed; a new one is added.'),
        quantity: z.number().int().min(0).max(1_000_000).optional(),
        unitSalePrice: money.optional().describe('Hardware price per unit (sale / custom).'),
        monthlyFee: money.optional().describe('Monthly fee per unit (rental, custom, or a reseller sale’s service fee).'),
        unitCost: money.optional(),
        remove: z.boolean().optional(),
      }),
    )
    .max(20)
    .optional(),
  custom: z
    .object({
      depositPct: z.number().min(0).max(100).optional(),
      instalments: z.number().int().min(0).max(120).optional(),
      frequencyMonths: z.number().int().min(1).max(12).optional(),
      annualRatePct: z.number().min(0).max(100).optional(),
      deferredStartMonths: z.number().int().min(0).max(24).optional(),
    })
    .optional()
    .describe('Custom / instalment schedule.'),
  funding: z
    .object({
      type: z.enum(['OWN_CASH', 'FUNDER']),
      fundedPct: z.number().min(0).max(100).optional(),
      depositPct: z.number().min(0).max(100).optional(),
      annualRatePct: z.number().min(0).max(100).optional(),
      termMonths: z.number().int().min(1).max(120).optional(),
      balloonPct: z.number().min(0).max(100).optional(),
      upfrontFee: money.optional(),
    })
    .optional()
    .describe('Hardware funding (rental and custom only).'),
  addCosts: z
    .array(z.object({ label: z.string().trim().min(1).max(120), amount: money, frequency: z.enum(['ONCE_OFF', 'MONTHLY', 'ANNUAL']), basis: z.enum(['PER_UNIT', 'PER_DEAL']), classification: z.enum(['HARDWARE', 'ANNUITY']) }))
    .max(10)
    .optional(),
  removeCosts: z.array(z.string()).max(10).optional().describe('Labels of additional costs to remove.'),
  drivers: z
    .array(z.object({ label: z.string().trim().min(1).max(40).describe('Sizing count name, e.g. Cylinders. A new name adds a count.'), value: z.number().int().min(0).max(10_000_000) }))
    .max(12)
    .optional()
    .describe('Sizing counts (cylinders, sites, vehicles). Quantities that follow a count update with it.'),
  fxRate: z.number().min(0.01).max(1000).optional().describe('Rand per US dollar for costs entered in dollars.'),
  targetMarginPct: z.number().min(0).max(95).optional().describe('Target gross margin on selling price; re-prices lines priced from the target margin.'),
  subscriptionRate: money.optional().describe('Rental only: subscription fee per counted unit per month.'),
  rollout: z
    .object({
      enabled: z.boolean().optional(),
      activationLagMonths: z.number().int().min(0).max(24).optional().describe('Months from ordering a wave to go-live.'),
      waves: z.array(z.object({ label: z.string().trim().max(40), month: z.number().int().min(0).max(120), pct: z.number().min(0).max(100) })).max(24).optional().describe('Replaces all waves. Shares must total 100.'),
      timing: z
        .array(
          z.object({
            item: z.string().trim().min(1).describe('Hardware line or service name, or "subscription" for a rental’s all-in fee.'),
            mode: z.enum(['WAVES', 'FIRST']).describe('WAVES: a share with every wave. FIRST: all with the first wave (e.g. gateways, relays, backhaul).'),
            leadMonths: z.number().int().min(-24).max(24).describe('Months ahead of the waves; negative = later.'),
            lagMonths: z.number().int().min(0).max(24).optional().describe('Months from ordering to go-live for this item; omit to use the rollout’s go-live lag.'),
          }),
        )
        .max(50)
        .optional()
        .describe('Per-line rollout timing, e.g. infrastructure in ahead of the devices.'),
    })
    .optional()
    .describe('Phased deployment: waves ordered in a month, live after the lag; recurring charges start at go-live.'),
});
export type ScenarioPatch = z.infer<typeof scenarioPatchSchema>;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function findProduct(catalogue: CatalogueProduct[], ref: string): CatalogueProduct | null {
  const r = norm(ref);
  return catalogue.find((p) => p.id === ref) ?? catalogue.find((p) => norm(p.sku) === r) ?? catalogue.find((p) => norm(p.name) === r) ?? catalogue.find((p) => norm(p.name).includes(r) || r.includes(norm(p.name))) ?? null;
}

const fmt = (n: number) => `R ${Math.round(n * 100) / 100}`;

/** Apply a patch; returns the new draft and plain-language change lines ("Quantity of Tracker Pro 150 → 200"). */
export function applyScenarioPatch(d: ScenarioDraft, patch: ScenarioPatch, catalogue: CatalogueProduct[]): { draft: ScenarioDraft; changes: string[] } {
  const changes: string[] = [];
  let next: ScenarioDraft = { ...d, lines: d.lines.map((l) => ({ ...l })), additionalCosts: d.additionalCosts.map((c) => ({ ...c })), funder: { ...d.funder }, custom: { ...d.custom } };
  const set = <K extends keyof ScenarioDraft>(k: K, v: ScenarioDraft[K] | undefined, label: string, show: (x: ScenarioDraft[K]) => string = String) => {
    if (v === undefined || v === next[k]) return;
    changes.push(`${label} ${show(next[k])} → ${show(v)}`);
    next = { ...next, [k]: v };
  };
  if (patch.type && patch.type !== next.type) {
    changes.push(`Structure ${next.type.toLowerCase()} → ${patch.type.toLowerCase()}`);
    next = { ...next, type: patch.type, escalationPct: patch.type === 'SALE' ? 0 : next.escalationPct, lines: fillMissingPrices(next.lines, patch.type, catalogue) };
  }
  set('termMonths', patch.termMonths, 'Term', (x) => `${x} months`);
  set('installationFee', patch.installationFee, 'Installation fee', (x) => fmt(x as number));
  set('escalationPct', patch.escalationPct, 'Escalation', (x) => `${x}%`);
  set('platformFeeAnnual', patch.platformFeeAnnual, 'Platform fee per unit / year', (x) => fmt(x as number));
  set('discountRatePct', patch.discountRatePct, 'Discount rate', (x) => `${x}%`);
  set('billingTiming', patch.billingTiming, 'Billing', (x) => String(x).toLowerCase());
  set('salePaymentMonth', patch.salePaymentMonth, 'Sale payment month', String);

  for (const lp of patch.lines ?? []) {
    const p = findProduct(catalogue, lp.product);
    const idx = next.lines.findIndex((l) => (p && l.productId === p.id) || norm(l.description) === norm(lp.product));
    const label = p?.name ?? lp.product;
    if (lp.remove) {
      if (idx >= 0) {
        next.lines.splice(idx, 1);
        changes.push(`Removed ${label}`);
      }
      continue;
    }
    if (idx < 0) {
      if (!p) throw new Error(`“${lp.product}” isn’t in the catalogue.`);
      const line = { ...lineFromProduct(p, lp.quantity ?? 1, next.type), ...(lp.unitSalePrice !== undefined ? { unitSalePrice: lp.unitSalePrice } : {}), ...(lp.monthlyFee !== undefined ? { monthlyFee: lp.monthlyFee } : {}), ...(lp.unitCost !== undefined ? { unitCost: lp.unitCost } : {}) };
      next.lines.push(line);
      changes.push(`Added ${line.quantity} × ${label}`);
      continue;
    }
    const l = next.lines[idx]!;
    if (lp.quantity !== undefined && lp.quantity !== l.quantity) changes.push(`Quantity of ${label} ${l.quantity} → ${lp.quantity}`);
    if (lp.unitSalePrice !== undefined && lp.unitSalePrice !== l.unitSalePrice) changes.push(`Price of ${label} ${fmt(l.unitSalePrice)} → ${fmt(lp.unitSalePrice)}`);
    if (lp.monthlyFee !== undefined && lp.monthlyFee !== l.monthlyFee) changes.push(`Monthly fee of ${label} ${fmt(l.monthlyFee)} → ${fmt(lp.monthlyFee)}`);
    if (lp.unitCost !== undefined && lp.unitCost !== l.unitCost) changes.push(`Unit cost of ${label} ${fmt(l.unitCost)} → ${fmt(lp.unitCost)}`);
    // A value set directly replaces the rule that derived it (sizing count, dollar cost, margin price).
    next.lines[idx] = {
      ...l,
      ...(lp.quantity !== undefined ? { quantity: lp.quantity, qty: { mode: 'FIXED' as const } } : {}),
      ...(lp.unitSalePrice !== undefined ? { unitSalePrice: lp.unitSalePrice, price: { mode: 'MANUAL' as const } } : {}),
      ...(lp.monthlyFee !== undefined ? { monthlyFee: lp.monthlyFee } : {}),
      ...(lp.unitCost !== undefined ? { unitCost: lp.unitCost, ...(l.cost ? { cost: { ...l.cost, currency: 'ZAR' as const } } : {}) } : {}),
    };
  }

  if (patch.custom) {
    const before = next.custom;
    next.custom = { ...before, ...Object.fromEntries(Object.entries(patch.custom).filter(([, v]) => v !== undefined)) };
    for (const [k, v] of Object.entries(patch.custom)) if (v !== undefined && before[k as keyof typeof before] !== v) changes.push(`Schedule ${k.replace(/([A-Z])/g, ' $1').toLowerCase()} ${before[k as keyof typeof before]} → ${v}`);
  }
  if (patch.funding) {
    if (next.type === 'SALE') throw new Error('Hardware funding applies to rental and custom scenarios only — on a sale the customer pays for the hardware.');
    const { type, ...rest } = patch.funding;
    if (type !== next.fundingType) changes.push(`Funding ${next.fundingType === 'FUNDER' ? 'funder' : 'own cash'} → ${type === 'FUNDER' ? 'funder' : 'own cash'}`);
    next.fundingType = type;
    const before = next.funder;
    next.funder = { ...before, ...Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)) };
    for (const [k, v] of Object.entries(rest)) if (v !== undefined && before[k as keyof typeof before] !== v) changes.push(`Funder ${k.replace(/([A-Z])/g, ' $1').toLowerCase()} ${before[k as keyof typeof before]} → ${v}`);
  }
  for (const c of patch.addCosts ?? []) {
    next.additionalCosts.push(c);
    changes.push(`Added cost “${c.label}” ${fmt(c.amount)} ${c.frequency === 'MONTHLY' ? 'a month' : c.frequency === 'ANNUAL' ? 'a year' : 'once off'}${c.basis === 'PER_UNIT' ? ' per unit' : ''}`);
  }
  for (const label of patch.removeCosts ?? []) {
    const i = next.additionalCosts.findIndex((c) => norm(c.label) === norm(label));
    if (i >= 0) {
      next.additionalCosts.splice(i, 1);
      changes.push(`Removed cost “${label}”`);
    }
  }
  for (const dp of patch.drivers ?? []) {
    const drivers = next.worksheet.drivers;
    const i = drivers.findIndex((x) => norm(x.label) === norm(dp.label));
    if (i >= 0) {
      if (drivers[i]!.value !== dp.value) changes.push(`${drivers[i]!.label} ${drivers[i]!.value} → ${dp.value}`);
      next = { ...next, worksheet: { ...next.worksheet, drivers: drivers.map((x, j) => (j === i ? { ...x, value: dp.value } : x)) } };
    } else {
      changes.push(`Added sizing count ${dp.label} = ${dp.value}`);
      next = { ...next, worksheet: { ...next.worksheet, drivers: [...drivers, { key: Math.random().toString(36).slice(2, 10), label: dp.label, value: dp.value }] } };
    }
  }
  if (patch.fxRate !== undefined && patch.fxRate !== next.worksheet.fxRate) {
    changes.push(`FX rate R ${next.worksheet.fxRate} → R ${patch.fxRate} per $`);
    next = { ...next, worksheet: { ...next.worksheet, fxRate: patch.fxRate } };
  }
  if (patch.targetMarginPct !== undefined && patch.targetMarginPct !== next.worksheet.targetMarginPct) {
    changes.push(`Target margin ${next.worksheet.targetMarginPct}% → ${patch.targetMarginPct}%`);
    next = { ...next, worksheet: { ...next.worksheet, targetMarginPct: patch.targetMarginPct } };
  }
  if (patch.subscriptionRate !== undefined) {
    if (next.type !== 'RENTAL') throw new Error('A subscription fee applies to rental scenarios only.');
    if (patch.subscriptionRate !== next.subscription.monthlyRate || !next.subscription.enabled) changes.push(`Subscription ${fmt(next.subscription.monthlyRate)} → ${fmt(patch.subscriptionRate)} per unit a month`);
    next = { ...next, subscription: { ...next.subscription, enabled: true, monthlyRate: patch.subscriptionRate } };
  }
  if (patch.rollout) {
    const before = next.rollout;
    const after = { ...before, ...Object.fromEntries(Object.entries(patch.rollout).filter(([, v]) => v !== undefined)) } as typeof before;
    if (patch.rollout.waves && !patch.rollout.enabled && patch.rollout.enabled !== false) after.enabled = true;
    if (after.enabled !== before.enabled) changes.push(after.enabled ? 'Rollout switched on' : 'Rollout switched off');
    if (after.activationLagMonths !== before.activationLagMonths) changes.push(`Go-live lag ${before.activationLagMonths} → ${after.activationLagMonths} months`);
    if (patch.rollout.waves) changes.push(`Rollout waves: ${after.waves.map((w) => `${w.label || 'wave'} ${w.pct}% at month ${w.month}`).join(', ')}`);
    delete (after as Record<string, unknown>).timing;
    next = { ...next, rollout: after };
    for (const tp of patch.rollout.timing ?? []) {
      const raw = { mode: tp.mode, leadMonths: tp.leadMonths, ...(tp.lagMonths !== undefined && tp.lagMonths !== next.rollout.activationLagMonths ? { lagMonths: tp.lagMonths } : {}) };
      const t = isDefaultTiming(raw) ? undefined : raw;
      const what = t
        ? (t.mode === 'FIRST' ? 'all with the first wave' : 'with each wave') + (t.leadMonths ? `, ${Math.abs(t.leadMonths)} months ${t.leadMonths > 0 ? 'ahead' : 'later'}` : '') + (t.lagMonths !== undefined ? `, live ${t.lagMonths} months after ordering` : '')
        : 'with each wave';
      const li = next.lines.findIndex((l) => norm(l.description) === norm(tp.item));
      const si = li < 0 ? next.services.findIndex((sv) => norm(sv.description) === norm(tp.item)) : -1;
      const isSub = li < 0 && si < 0 && next.type === 'RENTAL' && next.subscription.enabled && ['subscription', norm(next.subscription.label)].includes(norm(tp.item));
      if (isSub) next = { ...next, subscription: { ...next.subscription, timing: t } };
      else if (li >= 0) next.lines[li] = { ...next.lines[li]!, timing: t };
      else if (si >= 0) next = { ...next, services: next.services.map((sv, j) => (j === si ? { ...sv, timing: t } : sv)) };
      else throw new Error(`No hardware line or service called “${tp.item}” on this scenario.`);
      changes.push(`${tp.item} rolls out ${what}`);
    }
  }
  next = resolveDraft(next);

  if (patch.name && patch.name !== next.name) {
    changes.push(`Renamed “${next.name}” → “${patch.name}”`);
    next = { ...next, name: patch.name, autoName: false };
  } else if (next.autoName) next = { ...next, name: autoScenarioName(next) };
  return { draft: next, changes };
}

/** Which parts of the Deal Builder to highlight after a change. */
export function changedAreas(patch: ScenarioPatch): string[] {
  const a = new Set<string>();
  if (patch.type) a.add('type');
  if (patch.lines) a.add('lines');
  if (patch.termMonths !== undefined || patch.installationFee !== undefined || patch.platformFeeAnnual !== undefined) a.add('deal');
  if (patch.escalationPct !== undefined || patch.discountRatePct !== undefined || patch.billingTiming !== undefined || patch.salePaymentMonth !== undefined) a.add('more');
  if (patch.funding) a.add('funding');
  if (patch.custom) a.add('custom');
  if (patch.addCosts || patch.removeCosts) a.add('costs');
  if (patch.drivers) a.add('sizing');
  if (patch.fxRate !== undefined || patch.targetMarginPct !== undefined) a.add('pricing');
  if (patch.subscriptionRate !== undefined) a.add('subscription');
  if (patch.rollout) a.add('rollout');
  a.add('results');
  return [...a];
}
