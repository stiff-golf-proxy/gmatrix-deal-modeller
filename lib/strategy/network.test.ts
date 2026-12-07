import { describe, expect, it } from 'vitest';
import { alpha2FromNumeric, countryName, isCountryCode } from '@/lib/geo/countries';
import { byCountry, networkTotals, placeLabel, type NetworkReseller } from './network';
import { STARTING_RESELLERS } from './networkSeed';

const r = (o: Partial<NetworkReseller>): NetworkReseller => ({
  id: Math.random().toString(36), name: 'R', status: 'PROSPECT', country: null, region: null, city: null, latitude: null, longitude: null,
  territory: null, exclusivity: false, accountManager: null, openDeals: 0, wonDeals: 0, ...o,
});

describe('reseller network', () => {
  it('groups by country, ranking active above prospect', () => {
    const rows = [r({ country: 'US', status: 'PROSPECT', openDeals: 2 }), r({ country: 'US', status: 'ACTIVE', wonDeals: 1, exclusivity: true }), r({ country: 'ZA' }), r({})];
    const [us, za] = byCountry(rows);
    expect(us).toMatchObject({ country: 'US', resellers: 2, status: 'ACTIVE', active: 1, prospects: 1, openDeals: 2, wonDeals: 1, exclusive: true });
    expect(za).toMatchObject({ country: 'ZA', resellers: 1, status: 'PROSPECT' });
    expect(byCountry(rows)).toHaveLength(2); // the reseller with no country is left off the map
  });

  it('counts totals, including resellers not yet placed', () => {
    const t = networkTotals([r({ country: 'US', status: 'ACTIVE', openDeals: 3 }), r({ country: 'US' }), r({})]);
    expect(t).toEqual({ countries: 1, resellers: 3, active: 1, prospects: 2, unplaced: 1, openDeals: 3, wonDeals: 0 });
  });

  it('labels a place from the most specific parts known', () => {
    expect(placeLabel({ city: null, region: 'Florida' }, 'United States')).toBe('Florida, United States');
    expect(placeLabel({ city: 'Orlando', region: 'Florida' }, 'United States')).toBe('Orlando, Florida, United States');
  });

  it('maps the world atlas ids to ISO codes and names', () => {
    expect(alpha2FromNumeric('840')).toBe('US');
    expect(alpha2FromNumeric('710')).toBe('ZA');
    expect(alpha2FromNumeric(76)).toBe('BR');
    expect(countryName('US')).toBe('United States');
    expect(isCountryCode('US')).toBe(true);
    expect(isCountryCode('XX')).toBe(false);
  });

  it('starts with George Spencer in Boca Raton, Florida', () => {
    const g = STARTING_RESELLERS.find((s) => s.registeredName === 'George Spencer');
    expect(g).toMatchObject({ country: 'US', region: 'Florida', city: 'Boca Raton', status: 'PROSPECT' });
    // Inside Florida's bounding box.
    expect(g!.latitude).toBeGreaterThan(24.5);
    expect(g!.latitude).toBeLessThan(31);
    expect(g!.longitude).toBeGreaterThan(-87.6);
    expect(g!.longitude).toBeLessThan(-80);
  });
});
