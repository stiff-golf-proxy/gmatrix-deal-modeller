/**
 * G-Matrix Standard price list, version 2026_06 (QMS-DOC-PL-002), effective 17 June 2026.
 * Transcribed from gmatrix-pricelist-standard-default-2026_06.pdf. ZAR excluding VAT, indicative and
 * subject to formal quotation. A new list version is a new constant: keep old ones for reference.
 */

export interface Tier {
  /** Smallest quantity the tier applies to. */
  min: number;
  label: string;
}

export interface TieredItem {
  code: string;
  name: string;
  category: string;
  /** One price per tier, in the order of the section's tiers. */
  prices: number[];
}

export interface FlatItem {
  code: string;
  name: string;
  detail?: string;
  price: number;
}

export interface PriceList {
  id: string;
  title: string;
  document: string;
  version: string;
  tier: string;
  effective: string;
  currency: string;
  basis: string;
  devices: { tiers: Tier[]; items: TieredItem[] };
  baseStations: { note: string; items: FlatItem[] };
  subscriptions: { tiers: Tier[]; unit: string; note: string; items: TieredItem[]; flat: FlatItem[] };
  terms: { heading: string; text: string }[];
  controllingDocuments: string[];
}

export const STANDARD_2026_06: PriceList = {
  id: 'standard-2026_06',
  title: 'Standard price list',
  document: 'QMS-DOC-PL-002',
  version: '2026_06',
  tier: 'Standard',
  effective: '2026-06-17',
  currency: 'ZAR',
  basis: 'Excl. VAT · indicative, subject to formal quotation',
  devices: {
    tiers: [
      { min: 1, label: '1–99' },
      { min: 100, label: '100+' },
      { min: 1_000, label: '1,000+' },
      { min: 5_000, label: '5,000+' },
      { min: 10_000, label: '10,000+' },
    ],
    items: [
      { code: 'AT1', name: 'Asset Tracker', category: 'Tracking', prices: [1688.22, 1654.46, 1637.58, 1620.69, 1603.81] },
      { code: 'AT1L', name: 'Asset Tracker Lite – low cost, no BLE', category: 'Tracking', prices: [946.43, 927.5, 918.03, 908.57, 899.11] },
      { code: 'AT2', name: 'Asset Tracker with battery backup', category: 'Tracking', prices: [1909.36, 1871.17, 1852.07, 1832.98, 1813.89] },
      { code: 'P1', name: 'Smart Button – V1', category: 'Tracking', prices: [1426.67, 1398.13, 1383.87, 1369.6, 1355.33] },
      { code: 'P1 Ultra', name: 'Smarter Button (launching soon)', category: 'Tracking', prices: [1497.99, 1468.03, 1453.05, 1438.07, 1423.09] },
      { code: 'SB1', name: 'Standalone Button', category: 'Tracking', prices: [1015.31, 995.0, 984.85, 974.7, 964.55] },
      { code: 'CTK1', name: 'Capacitive Touch Keypad', category: 'Monitoring', prices: [2905.64, 2847.53, 2818.48, 2789.42, 2760.36] },
      { code: 'DS1', name: 'Temperature Sensor', category: 'Monitoring', prices: [1395.76, 1367.84, 1353.88, 1339.93, 1325.97] },
      { code: 'MD1', name: 'Motion Detection Sensor', category: 'Monitoring', prices: [1146.09, 1123.17, 1111.71, 1100.25, 1088.78] },
      { code: 'MD1L', name: 'Motion Detection Sensor – low cost, no BLE', category: 'Monitoring', prices: [801.31, 785.28, 777.27, 769.26, 761.25] },
      { code: 'PM1', name: 'Power Monitor', category: 'Monitoring', prices: [1431.42, 1402.79, 1388.48, 1374.17, 1359.85] },
      { code: 'POTENZA', name: 'Power Monitoring Unit', category: 'Monitoring', prices: [3847.24, 3770.3, 3731.83, 3693.35, 3654.88] },
      { code: 'ENC1', name: 'Enclosure Sensor', category: 'Early detection', prices: [1027.2, 1006.66, 996.38, 986.11, 975.84] },
      { code: 'TMST1', name: 'Intrusion Perimeter Sensor', category: 'Early detection', prices: [3847.24, 3770.3, 3731.83, 3693.35, 3654.88] },
      { code: 'Lite Activation', name: 'RAMAC Lite Activation', category: 'Addition', prices: [1945.02, 1906.12, 1886.67, 1867.22, 1847.77] },
      { code: 'Battery P1', name: 'Replacement battery for RAMAC P1 (single)', category: 'Replacement', prices: [71.33, 69.91, 69.19, 68.48, 67.77] },
      { code: 'USB-C cable', name: 'USB-C charging cable for P1 and P1 Ultra', category: 'Replacement', prices: [35.67, 34.95, 34.6, 34.24, 33.88] },
    ],
  },
  baseStations: {
    note: 'Single price, not tiered.',
    items: [
      { code: 'Mini BS', name: 'Sigfox Mini base station – new', detail: '30 W, 12 V DC, about 20 km range', price: 39121.88 },
      { code: 'Mini BS (refurb.)', name: 'Sigfox Mini base station – refurbished', detail: '30 W, 12 V DC, about 20 km range', price: 19560.94 },
      { code: 'Micro BS', name: 'Sigfox Micro base station', detail: '2.3 W, 11–26 V DC, passive PoE', price: 12465.5 },
      { code: 'Antenna ext.', name: 'Antenna extension', price: 2073.13 },
    ],
  },
  subscriptions: {
    tiers: [
      { min: 1, label: 'Up to 100' },
      { min: 101, label: 'Up to 5,000' },
      { min: 5_001, label: 'Up to 20,000' },
      { min: 20_001, label: 'Up to 50,000' },
      { min: 50_001, label: 'Up to 100,000' },
    ],
    unit: 'per device per year',
    note: 'Sigfox connectivity, priced per device per year by the number of devices.',
    items: [
      { code: 'SF_ULTRA', name: 'Ultra – 140 messages a day', category: 'Sigfox', prices: [768.14, 727.96, 647.56, 540.4, 526.99] },
      { code: 'SF_PLUS', name: 'Plus – 70 messages a day', category: 'Sigfox', prices: [510.27, 487.16, 441.22, 395.57, 372.46] },
      { code: 'SF_INTERMEDIATE', name: 'Intermediate – 15 messages a day', category: 'Sigfox', prices: [401.54, 387.27, 358.74, 330.2, 315.94] },
      { code: 'SF_BASIC', name: 'Basic – 2 messages a day', category: 'Sigfox', prices: [307.4, 297.98, 279.15, 260.32, 250.9] },
    ],
    flat: [{ code: 'SF_RESTART', name: 'Contract restart', detail: 'Any quantity', price: 190.22 }],
  },
  terms: [
    { heading: 'Recurring services', text: '12-month minimum term from activation, then month to month with 60 days’ notice.' },
    { heading: 'Sigfox commitment', text: 'The minimum commitment applies once a device is activated.' },
    { heading: 'Hardware warranty', text: '6 months. Report rejections within 5 business days of delivery.' },
    { heading: 'Price changes', text: 'Prices may move with exchange rates, supplier, regulatory or network changes, at most once in 12 months.' },
    { heading: 'Liability', text: 'Capped at 12 months’ fees. Not for life-safety use.' },
    { heading: 'Status', text: 'Indicative. A formal quotation governs.' },
  ],
  controllingDocuments: ['Terms and Conditions v5 (19 May 2026)', 'End User Licence Agreement v5', 'Channel Partner Agreement v5', 'Sigfox SA SLA / OLA'],
};

/** Index of the tier that applies to a quantity (the highest tier whose minimum it reaches). */
export function tierIndex(tiers: Tier[], qty: number): number {
  let i = 0;
  tiers.forEach((t, j) => {
    if (qty >= t.min) i = j;
  });
  return i;
}
