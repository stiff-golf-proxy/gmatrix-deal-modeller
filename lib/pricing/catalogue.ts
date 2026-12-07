import type { PriceList } from './pricelist';

/**
 * Catalogue products derived from a price list. Sale price is the list (1–99 / up to 100) price;
 * the volume tiers are in the description and on the Price list page. Costs are not on the list:
 * they are set at COST_SHARE of the list price (the rule the opportunity models use) and flagged
 * in the description until someone enters the real storeroom cost.
 */
export const COST_SHARE = 0.45;

export interface CatalogueSeed {
  sku: string;
  name: string;
  description: string;
  aliases: string[];
  unitCost: number;
  defaultSalePrice: number;
  defaultMonthlyFee: number;
  defaultPlatformFee: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const rand = (n: number) => `R${n.toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** "P1 Ultra" → "P1-ULTRA", "USB-C cable" → "USB-C-CABLE". */
export const skuFor = (code: string) =>
  code
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export function priceListProducts(list: PriceList): CatalogueSeed[] {
  const src = `${list.tier} price list ${list.version}`;
  const costNote = `Cost assumed at ${Math.round(COST_SHARE * 100)}% of list: replace with the storeroom cost.`;
  const out: CatalogueSeed[] = [];

  for (const i of list.devices.items) {
    const tiers = list.devices.tiers.map((t, j) => `${t.label} ${rand(i.prices[j] ?? 0)}`).join(' · ');
    out.push({
      sku: skuFor(i.code),
      name: i.name.replace(/ \(launching soon\)$/, ''),
      description: `${i.category}. ${src}: ${tiers}. ${costNote}`,
      aliases: [...new Set([i.code, `${i.code} ${i.name}`])],
      unitCost: round2((i.prices[0] ?? 0) * COST_SHARE),
      defaultSalePrice: i.prices[0] ?? 0,
      defaultMonthlyFee: 0,
      defaultPlatformFee: 0,
    });
  }

  for (const s of list.baseStations.items) {
    out.push({
      sku: skuFor(s.code),
      name: s.name,
      description: `${s.detail ? `${s.detail}. ` : ''}${src}, single price. ${costNote}`,
      aliases: [s.code],
      unitCost: round2(s.price * COST_SHARE),
      defaultSalePrice: s.price,
      defaultMonthlyFee: 0,
      defaultPlatformFee: 0,
    });
  }

  for (const p of list.subscriptions.items) {
    const annual = p.prices[0] ?? 0;
    const tiers = list.subscriptions.tiers.map((t, j) => `${t.label} ${rand(p.prices[j] ?? 0)}`).join(' · ');
    out.push({
      sku: skuFor(p.code),
      name: `Sigfox ${p.name}`,
      description: `Connectivity subscription, ${list.subscriptions.unit}; the monthly fee is the annual price ÷ 12. ${src}: ${tiers}. 12-month minimum from activation. ${costNote}`,
      aliases: [p.code, `Sigfox ${p.name.split(' –')[0]}`],
      unitCost: round2(annual * COST_SHARE),
      defaultSalePrice: 0,
      defaultMonthlyFee: round2(annual / 12),
      defaultPlatformFee: 0,
    });
  }

  for (const f of list.subscriptions.flat) {
    out.push({
      sku: skuFor(f.code),
      name: `Sigfox ${f.name.toLowerCase()}`,
      description: `${src}, one-off per device. ${costNote}`,
      aliases: [f.code],
      unitCost: round2(f.price * COST_SHARE),
      defaultSalePrice: f.price,
      defaultMonthlyFee: 0,
      defaultPlatformFee: 0,
    });
  }
  return out;
}
