import { z } from 'zod';
import { prisma } from './db';

/** Typed settings with defaults (brief §3.1). Values live in the Setting table as JSON. */

const stageProbabilities = z.object({
  LEAD: z.number(), QUALIFIED: z.number(), MODELLING: z.number(), PROPOSED: z.number(), NEGOTIATION: z.number(),
  AWAITING_APPROVAL: z.number(), APPROVED: z.number(), SENT_TO_DRAFTSMITH: z.number(), SIGNED: z.number(),
});

export const SETTINGS = {
  approvalRules: {
    schema: z.object({ minGrossMarginPct: z.number().nullable(), maxPeakCash: z.number().nullable(), tcvThreshold: z.number().nullable(), autoSendOnApproval: z.boolean() }),
    // Placeholder limits — Admin should set real ones before go-live.
    defaults: { minGrossMarginPct: 35, maxPeakCash: 500_000, tcvThreshold: 2_000_000, autoSendOnApproval: false },
  },
  assumptions: {
    schema: z.object({ discountRatePct: z.number(), vatRatePct: z.number(), escalationPct: z.number(), platformFeeAnnual: z.number(), stalledDealDays: z.number().int(), stageProbabilities, proposalValidityDays: z.number().int() }),
    defaults: {
      discountRatePct: 12,
      vatRatePct: 15,
      escalationPct: 0,
      platformFeeAnnual: 300,
      stalledDealDays: 30,
      proposalValidityDays: 30,
      stageProbabilities: { LEAD: 5, QUALIFIED: 15, MODELLING: 25, PROPOSED: 40, NEGOTIATION: 60, AWAITING_APPROVAL: 75, APPROVED: 85, SENT_TO_DRAFTSMITH: 90, SIGNED: 100 },
    },
  },
  security: {
    schema: z.object({ require2faForAdminAndManagement: z.boolean(), sessionIdleHours: z.number() }),
    defaults: { require2faForAdminAndManagement: false, sessionIdleHours: 8 },
  },
  branding: {
    schema: z.object({ companyName: z.string(), accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/), logoKey: z.string().nullable() }),
    defaults: { companyName: 'G Matrix', accentColor: '#0066CC', logoKey: null },
  },
  coverage: {
    schema: z.object({ targetDate: z.string().nullable() }),
    defaults: { targetDate: null },
  },
  research: {
    // Market research (Strategy → Markets). Weights are percent and must total 100 (lib/research).
    schema: z.object({
      weights: z.object({ severity: z.number(), easeOfEntry: z.number(), network: z.number(), abilityToPay: z.number() }),
      fitWeights: z.object({ fitSectors: z.number(), fitInstall: z.number(), fitFinance: z.number(), fitNetwork: z.number() }),
      /** Spend cap per AI research run, in rand. */
      maxRunCostZar: z.number().positive(),
    }),
    defaults: {
      weights: { severity: 40, easeOfEntry: 30, network: 20, abilityToPay: 10 },
      fitWeights: { fitSectors: 25, fitInstall: 25, fitFinance: 25, fitNetwork: 25 },
      maxRunCostZar: 60,
    },
  },
  advisor: {
    schema: z.object({
      model: z.enum(['claude-sonnet-5-5', 'claude-opus-5-5']),
      monthlyBudgetZar: z.number().min(0),
      usdToZar: z.number().positive(),
      businessContext: z.string().max(6000),
      enabled: z.boolean(),
    }),
    defaults: {
      // Brief §11.5: the latest Sonnet for speed and cost; Admin can switch to Opus for deeper analysis.
      model: 'claude-sonnet-5-5' as 'claude-sonnet-5-5' | 'claude-opus-5-5',
      monthlyBudgetZar: 2000,
      usdToZar: 18.5,
      enabled: true,
      businessContext:
        'G Matrix sells cable-theft tracking devices (trackers, gateways, installation kits) with a monitoring platform, to mines, utilities, rail and municipalities in South Africa, directly and through resellers. The company is moving from once-off hardware sales to annuity revenue: rentals and monitored services whose recurring income covers overheads. Prefer structures that build the annuity book where they suit the customer, but respect what the customer wants and build the best version of it. Deals outside the approval limits go to Management for approval — never look for a way around a limit. Be concise, commercially sharp and plain-English. Quote amounts in rand excluding VAT.',
    },
  },
} as const;

export type SettingKey = keyof typeof SETTINGS;
export type SettingValue<K extends SettingKey> = z.infer<(typeof SETTINGS)[K]['schema']>;

export async function getSetting<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
  const def = SETTINGS[key];
  const row = await prisma.setting.findUnique({ where: { key } });
  const merged = { ...def.defaults, ...((row?.value as object) ?? {}) };
  const parsed = def.schema.safeParse(merged);
  return (parsed.success ? parsed.data : def.defaults) as SettingValue<K>;
}

export async function setSetting<K extends SettingKey>(key: K, value: SettingValue<K>, userId: string) {
  const parsed = SETTINGS[key].schema.parse(value);
  await prisma.setting.upsert({ where: { key }, create: { key, value: parsed, updatedBy: userId }, update: { value: parsed, updatedBy: userId } });
  return parsed;
}
