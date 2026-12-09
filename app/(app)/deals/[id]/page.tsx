import { notFound } from "next/navigation";
import { DealWorkspace } from "@/components/deals/DealWorkspace";
import { parseOptionsModel } from "@/lib/deals/options";
import { COUNTRY_OPTIONS } from "@/lib/geo/countries";
import { loadSegments } from "@/lib/strategy/loadSegments";
import { parseAllocation, segmentTree } from "@/lib/strategy/segments";
import {
  canEditDeal,
  canViewDeal,
  listVersions,
  LOCKED_STAGES,
  loadDeal,
  scenarioToDraft,
} from "@/lib/deals/repo";
import { selectedMrr } from "@/lib/customers";
import { prisma } from "@/lib/db";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/session";
import { getSetting } from "@/lib/settings";
import { STAGE_LABEL, stageTone } from "@/lib/stages";
import { OPEN_STAGES } from "@/lib/insights/data";
import { loadCatalogue } from "@/lib/deals/catalogue";
import { canChangeOwner } from "@/lib/deals/ownership";
import { parseProgramme, runProgramme, summarise } from "@/lib/programme";
import { ROLE_LABEL } from "@/lib/auth/permissions";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requireUser();
  const d = await prisma.deal.findUnique({
    where: { id },
    select: {
      reference: true,
      ownerId: true,
      customer: { select: { companyName: true } },
    },
  });
  return {
    title:
      d && canViewDeal(user, d)
        ? `${d.customer?.companyName ?? "Deal"} · ${d.reference}`
        : "Deal",
  };
}

export default async function DealPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requireUser();
  const deal = await loadDeal(id);
  if (!deal || !canViewDeal(user, deal)) notFound();

  const currentId = deal.isCurrentVersion
    ? deal.id
    : (deal.rootDealId ?? deal.id);
  const [
    rules,
    versionRows,
    current,
    customers,
    latestApproval,
    assumptions,
    advice,
    segments,
    marketCodes,
  ] = await Promise.all([
    getSetting("approvalRules"),
    listVersions(currentId),
    prisma.deal.findUnique({
      where: { id: currentId },
      select: { version: true },
    }),
    prisma.customer.findMany({
      orderBy: { companyName: "asc" },
      select: { id: true, companyName: true },
    }),
    prisma.approval.findFirst({
      where: { dealId: currentId, status: { not: "WITHDRAWN" } },
      orderBy: { requestedAt: "desc" },
      include: { decidedBy: { select: { name: true } } },
    }),
    getSetting("assumptions"),
    prisma.advisorConversation.findMany({
      where: {
        dealId: deal.isCurrentVersion ? deal.id : (deal.rootDealId ?? deal.id),
        userId: user.id,
      },
      orderBy: { updatedAt: "desc" },
      take: 5,
      select: { id: true, title: true, updatedAt: true },
    }),
    loadSegments(),
    prisma.marketCountry.findMany({ select: { countryCode: true } }),
  ]);
  const markets = new Set(marketCodes.map((m) => m.countryCode));
  const strategy = {
    allocation: parseAllocation(deal.allocation),
    pillars: segmentTree(segments),
    countries: COUNTRY_OPTIONS.map((c) => ({ ...c, market: markets.has(c.code) })),
  };
  const requester = latestApproval
    ? await prisma.user.findUnique({
        where: { id: latestApproval.requestedBy },
        select: { name: true },
      })
    : null;
  const versions = versionRows.map((v) => {
    const s = v.scenarios.find((x) => x.selected) ?? v.scenarios[0];
    return {
      id: v.id,
      version: v.version,
      stageLabel: STAGE_LABEL[v.stage],
      issuedAt: v.versionLockedAt?.toISOString() ?? null,
      changedAt: v.createdAt.toISOString(),
      scenarioName: s?.name ?? "—",
      mrr: selectedMrr(v.scenarios),
      tcv: ((s?.results as { tcv?: number } | null)?.tcv ?? 0) as number,
    };
  });
  const { catalogue, priceList } = await loadCatalogue({
    resellerId: deal.channel === "RESELLER" ? deal.resellerId : null,
    activeOnly: true,
  });
  const scenarios = deal.scenarios.map(scenarioToDraft);
  const selected = deal.scenarios.find((s) => s.selected) ?? deal.scenarios[0];
  const editable = canEditDeal(user, deal);
  const ownable = canChangeOwner(user, deal);
  const programme = (() => {
    if (!deal.programme) return null;
    try {
      const p = parseProgramme(deal.programme);
      const r = runProgramme(p);
      return {
        headline: p.headline,
        summary: summarise(r),
        cumulative: r.cumulative,
      };
    } catch {
      return null; // the model page explains what's wrong with it
    }
  })();
  const owners = ownable
    ? await prisma.user.findMany({
        where: { active: true },
        orderBy: { name: "asc" },
        select: { id: true, name: true, role: true },
      })
    : [];
  const lockedReason = !editable
    ? !deal.isCurrentVersion
      ? `Version ${deal.version} — archived`
      : (LOCKED_STAGES as readonly string[]).includes(deal.stage)
        ? `Locked — ${STAGE_LABEL[deal.stage].toLowerCase()}`
        : "View only — owned by " + deal.owner.name
    : undefined;

  const optionsModel = deal.optionsModel ? parseOptionsModel(deal.optionsModel) : null;

  return (
    <DealWorkspace
      versions={versions}
      approval={{
        latest: latestApproval
          ? {
              id: latestApproval.id,
              status: latestApproval.status,
              version: latestApproval.dealVersion,
              reasons: latestApproval.reasons as {
                rule: string;
                message: string;
                actual: number;
                limit: number;
              }[],
              requestedBy: requester?.name ?? "Someone",
              requestedAt: latestApproval.requestedAt.toISOString(),
              decidedBy: latestApproval.decidedBy?.name ?? null,
              decidedAt: latestApproval.decidedAt?.toISOString() ?? null,
              comment: latestApproval.comment,
            }
          : null,
        canDecide:
          can(user.role, "deals.approve") &&
          deal.ownerId !== user.id &&
          latestApproval?.requestedBy !== user.id,
        canWithdraw:
          deal.ownerId === user.id || can(user.role, "deals.viewAll"),
      }}
      customers={customers.map((c) => ({ id: c.id, name: c.companyName }))}
      deal={{
        id: deal.id,
        stage: deal.stage,
        version: deal.version,
        versionLockedAt: deal.versionLockedAt?.toISOString() ?? null,
        isCurrent: deal.isCurrentVersion,
        currentId,
        currentVersion: current?.version ?? deal.version,
        customerId: deal.customerId,
        reference: deal.reference,
        title: deal.title,
        customerName:
          deal.customer?.companyName ??
          (deal.reseller
            ? (deal.reseller.tradingName ?? deal.reseller.registeredName)
            : "No customer"),
        channel: deal.reseller
          ? {
              resellerId: deal.reseller.id,
              endUser: deal.endUserReference,
              priceList: priceList?.name ?? null,
            }
          : null,
        stageLabel: STAGE_LABEL[deal.stage],
        stageTone: stageTone(deal.stage),
        ownerName: deal.owner.name,
        ownership: ownable
          ? {
              ownerId: deal.ownerId,
              options: owners.map((u) => ({
                id: u.id,
                name: u.name,
                roleLabel: ROLE_LABEL[u.role],
              })),
              reseller: deal.reseller
                ? (deal.reseller.tradingName ?? deal.reseller.registeredName)
                : null,
            }
          : null,
        pipeline:
          OPEN_STAGES.includes(deal.stage) && deal.isCurrentVersion
            ? {
                expectedCloseDate:
                  deal.expectedCloseDate?.toISOString() ?? null,
                probabilityPct: deal.probabilityPct,
                stageDefaultPct:
                  assumptions.stageProbabilities[
                    deal.stage as keyof typeof assumptions.stageProbabilities
                  ] ?? 0,
                nextAction: deal.nextAction,
                nextActionDue: deal.nextActionDue?.toISOString() ?? null,
              }
            : null,
        pipelineEditable: deal.ownerId === user.id || user.role !== "SALES",
      }}
      scenarios={scenarios}
      selectedId={selected?.id ?? ""}
      catalogue={catalogue}
      rules={{
        minGrossMarginPct: rules.minGrossMarginPct,
        maxPeakCash: rules.maxPeakCash,
        tcvThreshold: rules.tcvThreshold,
      }}
      editable={editable}
      advice={advice.map((a) => ({
        id: a.id,
        title: a.title ?? "Conversation",
        updatedAt: a.updatedAt.toISOString(),
      }))}
      lockedReason={lockedReason}
      programme={programme}
      optionsModel={optionsModel}
      strategy={strategy}
    />
  );
}
