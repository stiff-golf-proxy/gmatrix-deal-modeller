/**
 * Starting reseller network for the Strategy map. Create-only: a reseller that already exists (by
 * registered or trading name) is never overwritten — only a missing location is filled in.
 */
export const STARTING_RESELLERS = [
  {
    registeredName: 'George Spencer',
    region: 'Florida',
    country: 'US',
    // Approximate centre of Florida: the pin marks the state, not an address. Replace with the real
    // town on the reseller's Details tab.
    latitude: 27.99,
    longitude: -81.76,
    status: 'PROSPECT' as const,
    territory: 'Florida, USA',
  },
];
