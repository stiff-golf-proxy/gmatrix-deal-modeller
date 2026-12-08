/**
 * Scripted research replies for local and browser tests (ADVISOR_MODE=mock) — never staging or
 * production. Every claim is labelled "[Mock]" and every source is on example.org.
 */
import { canonicalUrl, type RunType } from './schemas';
import type { PromptContext } from './prompts';

const src = (slug: string) => `https://example.org/mock/${slug}`;

/** A stable number 0–9 from the country code, so mock scores differ by country. */
const seed = (code: string, salt: number) => (code.charCodeAt(0) * 7 + code.charCodeAt(1) * 3 + salt) % 10;

export function mockReply(type: RunType, ctx: PromptContext) {
  const c = ctx.countryName;
  const k = ctx.countryCode;
  const ev = (claim: string, slug: string | null, value?: number, unit?: string) => ({ claim: `[Mock] ${claim}`, value: value ?? null, unit: unit ?? null, sourceUrl: slug ? src(slug) : null, sourceTitle: slug ? `Mock source: ${slug}` : null });
  let body: unknown;
  switch (type) {
    case 'COUNTRY_SCORES':
      body = {
        factors: [
          { factor: 'SEVERITY', suggestedScore: 3 + seed(k, 1) * 0.7, reasoning: `[Mock] Utilities in ${c} report regular cable theft.`, evidence: [ev(`Cable theft incidents reported in ${c}`, `${k}-theft`, 800 + seed(k, 2) * 100, 'incidents/yr'), ev('An unsourced claim (shows as unsourced)', null)] },
          { factor: 'EASE_OF_ENTRY', suggestedScore: 2 + seed(k, 3) * 0.8, reasoning: `[Mock] Integrators exist; type approval takes months.`, evidence: [ev(`Type approval in ${c} takes 3–6 months`, `${k}-approval`)] },
          { factor: 'NETWORK', suggestedScore: 2 + seed(k, 4) * 0.8, reasoning: '[Mock] Large underground distribution network.', evidence: [ev('Underground cable network length', `${k}-network`, 20_000 + seed(k, 5) * 5000, 'km')] },
          { factor: 'ABILITY_TO_PAY', suggestedScore: 3 + seed(k, 6) * 0.6, reasoning: '[Mock] Utilities budget for loss reduction.', evidence: [ev('Utility loss-reduction budget', `${k}-budget`)] },
        ],
      };
      break;
    case 'COUNTRY_PROFILE':
      body = {
        fields: {
          cableOwners: { value: `[Mock] National power utility, incumbent telecoms operator and the state railway in ${c}.`, evidence: [ev('Main cable owners', `${k}-owners`)] },
          targetBuyers: { value: '[Mock] Distribution utilities and telecoms network security teams.', evidence: [ev('Buyers', `${k}-buyers`)] },
          typeApproval: { value: `[Mock] The telecoms regulator in ${c} requires type approval for short-range radio devices; allow 3–6 months.`, evidence: [ev('Type approval rules', `${k}-approval`)] },
          importRules: { value: '[Mock] Import duty about 10% on telemetry devices; no restrictions found.', evidence: [ev('Import duty', `${k}-duty`)] },
          usdPayment: { value: '[Mock] Companies can pay foreign suppliers in USD with bank documentation.', evidence: [ev('Exchange controls', null)] },
          language: { value: '[Mock] English', evidence: [] },
          summary: { value: `[Mock] ${c} has a real cable-theft problem and capable integrators. Type approval is the main lead-time risk.`, evidence: [] },
        },
      };
      break;
    case 'COVERAGE_CHECK':
      body = {
        sigfox: { status: seed(k, 7) > 3 ? 'LIVE' : 'NONE', operator: seed(k, 7) > 3 ? `[Mock] ${c} Sigfox operator` : null, evidence: [ev(`Sigfox coverage in ${c}`, `${k}-sigfox`)] },
        lorawan: { status: 'LIVE', band: 'EU868', evidence: [ev(`Public LoRaWAN network in ${c}`, `${k}-lorawan`)] },
      };
      break;
    case 'FIND_RESELLERS':
      body = {
        candidates: [1, 2, 3].map((i) => ({
          companyName: `[Mock] ${c} Security Integrator ${i}`,
          website: `https://integrator${i}-${k.toLowerCase()}.example.org`,
          category: (['SECURITY_INTEGRATOR', 'IOT_TELEMETRY', 'SIGFOX_PARTNER'] as const)[i - 1],
          sectors: ['Utilities', 'Telecoms'],
          evidence: [ev(`Integrator ${i} lists utility clients`, `${k}-integrator-${i}`)],
        })),
      };
      break;
    case 'CANDIDATE_PROFILE': {
      const name = ctx.candidate?.companyName ?? 'the company';
      body = {
        summary: `${name.startsWith('[Mock]') ? '' : '[Mock] '}${name} installs security systems for utilities and telecoms in ${c}.`,
        introEmail: `Hello,\n\nWe make an underground cable-theft prevention device that reports over Sigfox and LoRaWAN. Given your work with utilities in ${c}, would you be open to a call about reselling it?\n\nRegards,\nG Matrix`,
        contactEmail: 'info@example.org',
        suggestedFit: {
          fitSectors: { score: 8, reasoning: '[Mock] Lists utility clients.' },
          fitInstall: { score: 7, reasoning: '[Mock] Has field installation teams.' },
          fitFinance: { score: 6, reasoning: '[Mock] Mid-sized, established.' },
          fitNetwork: { score: 4, reasoning: '[Mock] Some LoRaWAN projects.' },
        },
        evidence: [ev(`${name} client list`, `${k}-candidate`)],
      };
      break;
    }
  }
  const text = `\`\`\`json\n${JSON.stringify(body)}\n\`\`\``;
  const seen = new Set([...text.matchAll(/https:\/\/example\.org\/mock\/[\w-]+/g)].map((m) => canonicalUrl(m[0])));
  return { text, seen, usage: { input: 0, output: 0, cacheRead: 0, searches: 0 } };
}
