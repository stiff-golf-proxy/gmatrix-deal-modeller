import "server-only";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";

/**
 * One-off loading of real business data (pipeline, order book, overheads, opening book, catalogue)
 * from the documents management already has. Idempotent: each record carries an import key, so
 * running the same payload twice updates instead of duplicating. Everything stays editable in the app.
 */

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const money = z.number().finite().min(0).max(1e10);
const MARK = (key: string) => `[import:${key}]`;

export const importSchema = z.object({
  source: z.string().max(300),
  products: z
    .array(
      z.object({
        sku: z.string().min(2).max(40),
        name: z.string().min(2).max(120),
        description: z.string().max(500).optional(),
        aliases: z.array(z.string().max(60)).max(10).default([]),
        unitCost: money,
        defaultSalePrice: money,
        defaultMonthlyFee: money,
        defaultPlatformFee: money,
        active: z.boolean(),
      }),
    )
    .max(50)
    .default([]),
  deactivateSkus: z.array(z.string()).max(50).default([]),
  overheads: z
    .array(
      z.object({
        label: z.string().min(2).max(120),
        monthlyAmount: money,
        effectiveFrom: date,
      }),
    )
    .max(50)
    .optional(),
  openingBook: z
    .object({
      monthlyContribution: money,
      asAt: date,
      status: z.enum(["ESTIMATE", "CONFIRMED"]),
      basisNote: z.string().max(500),
    })
    .optional(),
  customers: z
    .array(
      z.object({
        companyName: z.string().min(2).max(160),
        physicalAddress: z.string().max(300).optional(),
      }),
    )
    .max(200)
    .default([]),
  deals: z
    .array(
      z.object({
        key: z.string().min(2).max(60),
        customer: z.string().min(2).max(160),
        title: z.string().min(2).max(120),
        stage: z.enum([
          "LEAD",
          "QUALIFIED",
          "MODELLING",
          "PROPOSED",
          "NEGOTIATION",
          "SIGNED",
        ]),
        probabilityPct: z.number().min(0).max(100).nullable(),
        estUnits: z.number().int().min(0).nullable(),
        estHardwareValue: money.nullable(),
        estMrr: money.nullable(),
        stageChangedAt: date,
        expectedCloseDate: date.nullable(),
        contractStartDate: date.nullable(),
        nextAction: z.string().max(200).nullable(),
        notes: z.string().max(4000),
      }),
    )
    .max(300)
    .default([]),
});
export type ImportPayload = z.infer<typeof importSchema>;

const d = (s: string) => new Date(`${s}T00:00:00Z`);

async function nextReference() {
  const year = new Date().getFullYear();
  const last = await prisma.deal.findFirst({
    where: { reference: { startsWith: `GM-${year}-` } },
    orderBy: { reference: "desc" },
    select: { reference: true },
  });
  return `GM-${year}-${String(last ? Number(last.reference.split("-")[2]) + 1 : 1).padStart(4, "0")}`;
}

export async function applyImport(p: ImportPayload) {
  const owner = await prisma.user.findFirst({
    where: { role: "ADMIN", active: true },
    orderBy: { createdAt: "asc" },
  });
  if (!owner) throw new Error("No active Admin to own the imported deals.");
  const out = {
    products: 0,
    deactivated: 0,
    overheads: 0,
    openingBook: false,
    customers: 0,
    dealsCreated: 0,
    dealsUpdated: 0,
  };

  for (const pr of p.products) {
    await prisma.product.upsert({
      where: { sku: pr.sku },
      create: pr,
      update: {
        name: pr.name,
        description: pr.description,
        aliases: pr.aliases,
        defaultSalePrice: pr.defaultSalePrice,
        defaultMonthlyFee: pr.defaultMonthlyFee,
        defaultPlatformFee: pr.defaultPlatformFee,
      },
    });
    out.products++;
  }
  if (p.deactivateSkus.length)
    out.deactivated = (
      await prisma.product.updateMany({
        where: { sku: { in: p.deactivateSkus } },
        data: { active: false },
      })
    ).count;

  if (p.overheads) {
    // Same label + effective date = same line: update its amount instead of adding a duplicate.
    for (const o of p.overheads) {
      const existing = await prisma.overheadLine.findFirst({
        where: { label: o.label, effectiveFrom: d(o.effectiveFrom) },
      });
      if (existing)
        await prisma.overheadLine.update({
          where: { id: existing.id },
          data: { monthlyAmount: o.monthlyAmount },
        });
      else
        await prisma.overheadLine.create({
          data: {
            label: o.label,
            monthlyAmount: o.monthlyAmount,
            effectiveFrom: d(o.effectiveFrom),
          },
        });
    }
    out.overheads = p.overheads.length;
  }
  if (p.openingBook) {
    const existing = await prisma.openingAnnuityBook.findFirst({
      orderBy: { updatedAt: "desc" },
    });
    const data = {
      monthlyContribution: p.openingBook.monthlyContribution,
      asAt: d(p.openingBook.asAt),
      status: p.openingBook.status,
      basisNote: p.openingBook.basisNote,
    };
    if (existing)
      await prisma.openingAnnuityBook.update({
        where: { id: existing.id },
        data,
      });
    else await prisma.openingAnnuityBook.create({ data });
    out.openingBook = true;
  }

  const customerId = new Map<string, string>();
  for (const c of p.customers) {
    const found = await prisma.customer.findFirst({
      where: { companyName: { equals: c.companyName, mode: "insensitive" } },
    });
    const row = found ?? (await prisma.customer.create({ data: c }));
    if (!found) out.customers++;
    customerId.set(c.companyName.toLowerCase(), row.id);
  }

  for (const x of p.deals) {
    const cid =
      customerId.get(x.customer.toLowerCase()) ??
      (
        await prisma.customer.findFirst({
          where: { companyName: { equals: x.customer, mode: "insensitive" } },
        })
      )?.id;
    if (!cid)
      throw new Error(`Customer “${x.customer}” is not in the payload.`);
    const data = {
      title: x.title,
      customerId: cid,
      stage: x.stage,
      stageChangedAt: d(x.stageChangedAt),
      probabilityPct: x.probabilityPct,
      estUnits: x.estUnits,
      estHardwareValue: x.estHardwareValue,
      estMrr: x.estMrr,
      expectedCloseDate: x.expectedCloseDate ? d(x.expectedCloseDate) : null,
      contractStartDate: x.contractStartDate ? d(x.contractStartDate) : null,
      nextAction: x.nextAction,
      notes: `${MARK(x.key)} ${x.notes}`,
    };
    const existing = await prisma.deal.findFirst({
      where: { notes: { startsWith: MARK(x.key) }, isCurrentVersion: true },
    });
    if (existing) {
      await prisma.deal.update({ where: { id: existing.id }, data });
      out.dealsUpdated++;
    } else {
      await prisma.deal.create({
        data: {
          ...data,
          reference: await nextReference(),
          ownerId: owner.id,
          versionLockedAt: ["PROPOSED", "NEGOTIATION", "SIGNED"].includes(
            x.stage,
          )
            ? new Date()
            : null,
          stageHistory: {
            create: {
              toStage: x.stage,
              changedBy: "import",
              changedAt: d(x.stageChangedAt),
            },
          },
        },
      });
      out.dealsCreated++;
    }
  }
  await audit({
    actorLabel: "data import",
    action: "data.imported",
    summary: `Imported live data from ${p.source}: ${out.dealsCreated} deals created, ${out.dealsUpdated} updated, ${out.customers} customers, ${out.overheads} overhead lines, ${out.products} products`,
    after: out,
  });
  return out;
}
