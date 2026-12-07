/**
 * Reseller network: where G-Matrix sells through partners. Pure helpers for the Strategy map — the
 * loader (loadNetwork.ts) reads the database, the map component draws it.
 */

export type ResellerStatus = 'PROSPECT' | 'ACTIVE' | 'SUSPENDED' | 'TERMINATED';

export interface NetworkReseller {
  id: string;
  name: string;
  status: ResellerStatus;
  /** ISO alpha-2, e.g. "US". Without one the reseller is listed but not on the map. */
  country: string | null;
  region: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  territory: string | null;
  exclusivity: boolean;
  accountManager: string | null;
  openDeals: number;
  wonDeals: number;
}

export interface CountrySummary {
  country: string;
  resellers: number;
  /** The strongest status in the country: an active partner outranks a prospect. */
  status: ResellerStatus;
  active: number;
  prospects: number;
  openDeals: number;
  wonDeals: number;
  exclusive: boolean;
}

/** Which status colours a country when it has several resellers. */
export const STATUS_RANK: Record<ResellerStatus, number> = { ACTIVE: 4, PROSPECT: 3, SUSPENDED: 2, TERMINATED: 1 };

export function byCountry(rows: NetworkReseller[]): CountrySummary[] {
  const map = new Map<string, CountrySummary>();
  for (const r of rows) {
    if (!r.country) continue;
    const c = map.get(r.country) ?? { country: r.country, resellers: 0, status: r.status, active: 0, prospects: 0, openDeals: 0, wonDeals: 0, exclusive: false };
    c.resellers += 1;
    if (STATUS_RANK[r.status] > STATUS_RANK[c.status]) c.status = r.status;
    if (r.status === 'ACTIVE') c.active += 1;
    if (r.status === 'PROSPECT') c.prospects += 1;
    c.openDeals += r.openDeals;
    c.wonDeals += r.wonDeals;
    c.exclusive ||= r.exclusivity;
    map.set(r.country, c);
  }
  return [...map.values()].sort((a, b) => STATUS_RANK[b.status] - STATUS_RANK[a.status] || b.resellers - a.resellers || a.country.localeCompare(b.country));
}

export interface NetworkTotals {
  countries: number;
  resellers: number;
  active: number;
  prospects: number;
  unplaced: number;
  openDeals: number;
  wonDeals: number;
}

export function networkTotals(rows: NetworkReseller[]): NetworkTotals {
  return {
    countries: new Set(rows.map((r) => r.country).filter(Boolean)).size,
    resellers: rows.length,
    active: rows.filter((r) => r.status === 'ACTIVE').length,
    prospects: rows.filter((r) => r.status === 'PROSPECT').length,
    unplaced: rows.filter((r) => !r.country).length,
    openDeals: rows.reduce((t, r) => t + r.openDeals, 0),
    wonDeals: rows.reduce((t, r) => t + r.wonDeals, 0),
  };
}

/** "Orlando, Florida, United States" — the most specific location we know. */
export function placeLabel(r: Pick<NetworkReseller, 'city' | 'region'>, countryName: string): string {
  return [r.city, r.region, countryName].filter(Boolean).join(', ');
}
