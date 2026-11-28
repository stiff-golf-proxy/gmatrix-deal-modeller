'use server';

import { Prisma } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { prisma } from '@/lib/db';
import { requirePermission } from '@/lib/session';
import { customerSchema, fieldErrors, productSchema } from '@/lib/validation/catalogue';
import type { FormState } from './auth';

type Result = FormState & { id?: string };

const PRODUCT_FIELDS = ['unitCost', 'defaultSalePrice', 'defaultMonthlyFee', 'defaultPlatformFee'] as const;

function productSnapshot(p: { sku: string; name: string; active: boolean } & Record<(typeof PRODUCT_FIELDS)[number], Prisma.Decimal | number>) {
  return { sku: p.sku, name: p.name, active: p.active, ...Object.fromEntries(PRODUCT_FIELDS.map((k) => [k, Number(p[k])])) };
}

/** Create or update a catalogue product (Admin). Existing deals keep their snapshotted cost. */
export async function saveProduct(_prev: Result, form: FormData): Promise<Result> {
  const user = await requirePermission('products.edit');
  const id = String(form.get('id') ?? '') || null;
  const parsed = productSchema.safeParse({ ...Object.fromEntries(form), active: form.get('active') === 'on' });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };
  const data = parsed.data;

  const clash = await prisma.product.findUnique({ where: { sku: data.sku } });
  if (clash && clash.id !== id) return { fieldErrors: { sku: `${clash.name} already uses this SKU.` } };

  if (id) {
    const before = await prisma.product.findUniqueOrThrow({ where: { id } });
    const after = await prisma.product.update({ where: { id }, data });
    const changed = PRODUCT_FIELDS.filter((k) => Number(before[k]) !== Number(after[k]));
    await audit({
      actorId: user.id,
      actorLabel: user.email,
      action: 'product.updated',
      entityType: 'Product',
      entityId: id,
      summary: changed.length ? `Changed prices on ${after.name}: ${changed.join(', ')}` : `Updated ${after.name}`,
      before: productSnapshot(before),
      after: productSnapshot(after),
    });
    revalidatePath('/products');
    return { ok: true, id, message: 'Saved. Existing deals keep the cost they were modelled with.' };
  }

  const created = await prisma.product.create({ data });
  await audit({ actorId: user.id, actorLabel: user.email, action: 'product.created', entityType: 'Product', entityId: created.id, summary: `Added ${created.name} (${created.sku})`, after: productSnapshot(created) });
  revalidatePath('/products');
  return { ok: true, id: created.id, message: `${created.name} added.` };
}

/** Create or update a customer (any internal role). */
export async function saveCustomer(_prev: Result, form: FormData): Promise<Result> {
  const user = await requirePermission('customers.edit');
  const id = String(form.get('id') ?? '') || null;
  const parsed = customerSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };
  const data = parsed.data;

  const dup = await prisma.customer.findFirst({ where: { companyName: { equals: data.companyName, mode: 'insensitive' }, NOT: id ? { id } : undefined } });
  if (dup) return { fieldErrors: { companyName: `${dup.companyName} is already a customer.` } };
  if (data.registrationNo) {
    const dupReg = await prisma.customer.findFirst({ where: { registrationNo: data.registrationNo, NOT: id ? { id } : undefined } });
    if (dupReg) return { fieldErrors: { registrationNo: `This registration number belongs to ${dupReg.companyName}.` } };
  }

  if (id) {
    const before = await prisma.customer.findUniqueOrThrow({ where: { id } });
    const after = await prisma.customer.update({ where: { id }, data });
    await audit({ actorId: user.id, actorLabel: user.email, action: 'customer.updated', entityType: 'Customer', entityId: id, summary: `Updated ${after.companyName}`, before, after });
    revalidatePath('/customers');
    revalidatePath(`/customers/${id}`);
    return { ok: true, id, message: 'Saved.' };
  }
  const created = await prisma.customer.create({ data });
  await audit({ actorId: user.id, actorLabel: user.email, action: 'customer.created', entityType: 'Customer', entityId: created.id, summary: `Added customer ${created.companyName}`, after: created });
  revalidatePath('/customers');
  return { ok: true, id: created.id, message: `${created.companyName} added.` };
}
