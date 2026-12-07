/**
 * Starting reseller network for the Strategy map. Create-only: a reseller that already exists (by
 * registered or trading name) is never overwritten — only a missing location is filled in.
 */
export const STARTING_RESELLERS = [
  {
    registeredName: 'George Spencer',
    city: 'Boca Raton',
    region: 'Florida',
    country: 'US',
    // Boca Raton city centre (the pin marks the town, not an address).
    latitude: 26.3683,
    longitude: -80.1289,
    status: 'PROSPECT' as const,
    territory: 'Florida, USA',
    // The first deploy placed him at the centre of Florida with no town. A record still exactly like
    // that is moved to Boca Raton; anything edited since is left alone.
    replaces: { latitude: 27.99, longitude: -81.76 },
  },
];
