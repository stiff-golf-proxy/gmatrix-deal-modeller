import { z } from 'zod';

/** Shared validation for products and customers — used by server actions and unit tests. */

const money = (label: string) =>
  z
    .string()
    .trim()
    .transform((s) => s.replace(/[\s\u00A0,]/g, '').replace(/^R/i, '') || '0') // blank = R 0
    .pipe(z.string().regex(/^\d+(\.\d{1,4})?$/, `${label} must be an amount in rand, e.g. 1 850 or 1850.50.`))
    .transform(Number);

const optionalText = (max = 200) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => (s === '' ? null : s));

export const productSchema = z.object({
  sku: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9][A-Z0-9-]{1,39}$/, 'SKU uses letters, numbers and dashes, e.g. GM-TRK-PRO.'),
  name: z.string().trim().min(2, 'Enter the product name.').max(120),
  description: optionalText(500),
  aliases: z
    .string()
    .trim()
    .transform((s) => [...new Set(s.split(',').map((a) => a.trim()).filter(Boolean))]),
  unitCost: money('Cost price'),
  defaultSalePrice: money('Sale price'),
  defaultMonthlyFee: money('Monthly fee'),
  defaultPlatformFee: money('Platform fee'),
  active: z.boolean(),
});

export type ProductInput = z.output<typeof productSchema>;

// South African formats: company registration YYYY/NNNNNN/NN, VAT number 10 digits starting with 4.
export const customerSchema = z.object({
  companyName: z.string().trim().min(2, 'Enter the company name.').max(160),
  registrationNo: optionalText(20).refine((v) => v === null || /^\d{4}\/\d{6}\/\d{2}$/.test(v), 'Registration numbers look like 2011/004512/07.'),
  vatNo: optionalText(20)
    .transform((v) => (v ? v.replace(/\s/g, '') : v))
    .refine((v) => v === null || /^4\d{9}$/.test(v), 'SA VAT numbers are 10 digits and start with 4.'),
  contactPerson: optionalText(120),
  email: optionalText(160).refine((v) => v === null || z.string().email().safeParse(v).success, 'Enter a valid email address.'),
  phone: optionalText(30).refine((v) => v === null || /^[+\d][\d\s()-]{6,}$/.test(v), 'Enter a valid phone number.'),
  physicalAddress: optionalText(400),
});

export type CustomerInput = z.output<typeof customerSchema>;

/** Turn zod issues into { field: message } for inline display. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of error.issues) {
    const k = String(i.path[0] ?? 'form');
    out[k] ??= i.message;
  }
  return out;
}

/** Commercial hints shown next to a product (internal only). */
export function productHints(p: { unitCost: number; defaultSalePrice: number; defaultMonthlyFee: number }) {
  const saleMargin = p.defaultSalePrice > 0 ? (p.defaultSalePrice - p.unitCost) / p.defaultSalePrice : null;
  const rentalPaybackMonths = p.defaultMonthlyFee > 0 ? Math.ceil(p.unitCost / p.defaultMonthlyFee) : null;
  return { saleMargin, rentalPaybackMonths };
}
