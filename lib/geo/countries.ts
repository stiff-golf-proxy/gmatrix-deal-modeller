import countries from 'i18n-iso-countries';
import en from 'i18n-iso-countries/langs/en.json';

/**
 * Countries by ISO 3166-1 code. Names come from Intl ("United States", "South Africa"), falling back
 * to the ISO list. The world map's shapes are keyed by the numeric code, so map ↔ data goes through
 * `alpha2FromNumeric`.
 */
countries.registerLocale(en);

let display: Intl.DisplayNames | null = null;
try {
  display = new Intl.DisplayNames(['en'], { type: 'region' });
} catch {
  display = null;
}

/** Names where Node's and the browser's ICU disagree; fixed here so server and client render the same text. */
const FIXED: Record<string, string> = { FK: 'Falkland Islands', HK: 'Hong Kong', MO: 'Macao', PS: 'Palestine' };

export function countryName(code: string | null | undefined): string {
  if (!code) return '';
  const c = code.toUpperCase();
  if (FIXED[c]) return FIXED[c];
  try {
    const n = display?.of(c);
    if (n && n !== c) return n;
  } catch {
    /* fall through */
  }
  return countries.getName(c, 'en') ?? c;
}

/** Every country, A–Z by name, for pickers. */
export const COUNTRY_OPTIONS: { code: string; name: string }[] = Object.keys(countries.getAlpha2Codes())
  .map((code) => ({ code, name: countryName(code) }))
  .sort((a, b) => a.name.localeCompare(b.name));

export const isCountryCode = (code: string) => countries.isValid(code.toUpperCase());

/** World-atlas shapes use ISO numeric ids ("840"); returns "US", or null if unknown. */
export function alpha2FromNumeric(id: string | number | undefined): string | null {
  if (id === undefined || id === null || id === '') return null;
  return countries.numericToAlpha2(String(id).padStart(3, '0')) ?? null;
}
