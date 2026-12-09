"use client";

import {
  AlertCircle,
  ArrowRight,
  Layers,
  Building2,
  Check,
  FileSignature,
  FileText,
  Lock,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/shell/PageHeader";
import { Badge } from "@/components/ui/Badge";
import type { CatalogueProduct, ScenarioDraft } from "@/lib/deals/scenario";
import type { ApprovalRules } from "@/lib/engine";
import { DealCockpit } from "./cockpit/DealCockpit";
import { MoreGroup, MoreMenu } from "./cockpit/MoreMenu";
import {
  CloneButton,
  StageControl,
  VersionHistory,
  type VersionRow,
} from "./DealActions";
import { ApprovalPanel, type ApprovalInfo } from "./ApprovalPanel";
import { PipelineDetails, type PipelineInfo } from "./PipelineDetails";
import { DealConversations } from "@/components/advisor/DealConversations";
import { OwnerControl, type OwnerOption } from "./OwnerControl";
import {
  ProgrammeCard,
  type ProgrammeBrief,
} from "@/components/programme/ProgrammeCard";
import { formatRand } from "@/lib/format";
import type { OptionsModel } from "@/lib/deals/options";
import { OptionsModelView } from "./options/OptionsModelView";
import { StartOptions } from "./options/StartOptions";
import { DetailedModel } from "./options/DetailedModel";
import { AllocationCard } from "./AllocationCard";
import type { Allocation, Pillar } from "@/lib/strategy/segments";

type SaveState = "idle" | "saving" | "saved" | "error";

export interface DealMeta {
  id: string;
  stage: string;
  version: number;
  versionLockedAt: string | null;
  isCurrent: boolean;
  currentId: string;
  currentVersion: number;
  customerId: string | null;
  reference: string;
  title: string;
  customerName: string;
  stageLabel: string;
  stageTone: "positive" | "negative" | "caution" | "neutral";
  ownerName: string;
  /** Set when the viewer may hand the deal to someone else. */
  ownership: {
    ownerId: string;
    options: OwnerOption[];
    reseller: string | null;
  } | null;
  channel: {
    resellerId: string;
    endUser: string | null;
    priceList: string | null;
  } | null;
  pipeline: PipelineInfo | null;
  pipelineEditable: boolean;
}

export function DealWorkspace({
  deal,
  scenarios,
  selectedId,
  catalogue,
  rules,
  editable,
  lockedReason,
  versions,
  customers,
  approval,
  advice = [],
  programme = null,
  optionsModel = null,
  strategy = null,
}: {
  deal: DealMeta;
  scenarios: ScenarioDraft[];
  selectedId: string;
  catalogue: CatalogueProduct[];
  rules: ApprovalRules;
  editable: boolean;
  lockedReason?: string;
  versions: VersionRow[];
  customers: { id: string; name: string }[];
  approval: {
    latest: ApprovalInfo | null;
    canDecide: boolean;
    canWithdraw: boolean;
  };
  advice?: { id: string; title: string; updatedAt: string }[];
  /** Headline figures from the deal's opportunity model, if it has one. */
  programme?: ProgrammeBrief | null;
  /** The deal's three options (lib/deals/options), if it has them. */
  optionsModel?: OptionsModel | null;
  /** Where the deal sits in the strategy (Regional pillars or International countries). */
  strategy?: {
    allocation: Allocation | null;
    pillars: Pillar[];
    countries: { code: string; name: string; market: boolean }[];
  } | null;
}) {
  const [save, setSave] = useState<{ state: SaveState; message?: string }>({
    state: "idle",
  });
  const [version, setVersion] = useState(deal.currentVersion);
  const [lockedAt, setLockedAt] = useState(deal.versionLockedAt);
  const [startedVersion, setStartedVersion] = useState<number | null>(null);
  // Follow the server after a refresh (e.g. a stage change that issues this version).
  useEffect(() => {
    setVersion(deal.currentVersion);
    setLockedAt(deal.versionLockedAt);
    if (deal.versionLockedAt) setStartedVersion(null);
  }, [deal.currentVersion, deal.versionLockedAt]);
  const onSave = useCallback(
    (state: SaveState, message?: string) => setSave({ state, message }),
    [],
  );
  const onVersioned = useCallback((v: number) => {
    setVersion(v);
    setLockedAt(null);
    setStartedVersion(v);
  }, []);
  const cockpit = (
    <DealCockpit
      dealId={deal.id}
      initial={scenarios}
      initialSelectedId={selectedId}
      catalogue={catalogue}
      rules={rules}
      editable={editable}
      onSaveStateChange={onSave}
      onVersioned={onVersioned}
      hasProgramme={Boolean(programme)}
    />
  );
  return (
    <>
      <PageHeader
        width="max-w-7xl"
        back={{ href: "/deals", label: "Deals" }}
        title={deal.customerName}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <MoreMenu>
              <MoreGroup label="This deal">
                <VersionHistory
                  currentVersion={version}
                  currentId={deal.currentId}
                  viewingId={deal.id}
                  versions={versions}
                  label="Version history"
                />
                {editable ? (
                  <StageControl
                    dealId={deal.id}
                    stage={deal.stage}
                    stageLabel={deal.stageLabel}
                    label="Stage"
                  />
                ) : null}
                {deal.ownership ? (
                  <OwnerControl
                    dealId={deal.currentId}
                    ownerId={deal.ownership.ownerId}
                    ownerName={deal.ownerName}
                    options={deal.ownership.options}
                    reseller={deal.ownership.reseller}
                    label="Owner"
                  />
                ) : null}
                {deal.pipeline ? (
                  <PipelineDetails
                    dealId={deal.id}
                    info={deal.pipeline}
                    editable={deal.pipelineEditable}
                    label="Pipeline"
                  />
                ) : null}
                <CloneButton
                  dealId={deal.id}
                  title={deal.title}
                  customerId={deal.customerId}
                  customers={customers}
                />
              </MoreGroup>
              <MoreGroup label="Documents and tools">
                {["APPROVED", "SENT_TO_DRAFTSMITH", "SIGNED"].includes(
                  deal.stage,
                ) ? (
                  <Link href={`/deals/${deal.id}/agreement`}>
                    <FileSignature className="size-4 text-label-2" aria-hidden />
                    {deal.stage === "APPROVED"
                      ? "Convert to agreement"
                      : "Agreements"}
                  </Link>
                ) : null}
                <Link href={`/deals/${deal.id}/programme`}>
                  <Layers className="size-4 text-label-2" aria-hidden />
                  <span className="min-w-0 flex-1">
                    Opportunity model
                    <span className="block text-caption text-label-2">
                      {programme
                        ? `${formatRand(programme.summary.revenue)} over ${programme.summary.horizon} months`
                        : "For multi-site programmes"}
                    </span>
                  </span>
                </Link>
              </MoreGroup>
            </MoreMenu>
            <Link
              href={`/deals/${deal.id}/proposal`}
              className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] bg-accent px-4 text-subhead font-semibold text-accent-text hover:bg-accent-hover"
            >
              <FileText className="size-4" aria-hidden /> Proposal
            </Link>
          </div>
        }
        subtitle={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>
              {deal.title} · {deal.reference} · {deal.ownerName}
            </span>
            {deal.channel ? (
              <Link
                href={`/resellers/${deal.channel.resellerId}`}
                className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-footnote font-medium text-label hover:text-accent"
              >
                <Building2 className="size-3.5 text-label-2" aria-hidden />{" "}
                Reseller
                {deal.channel.endUser
                  ? ` · end user ${deal.channel.endUser}`
                  : ""}
              </Link>
            ) : null}
            <Badge tone={deal.stageTone}>{deal.stageLabel}</Badge>
            <SaveIndicator
              state={save.state}
              message={save.message}
              editable={editable}
              lockedReason={lockedReason}
            />
          </span>
        }
      />
      <div className="mx-auto max-w-7xl">
        {!deal.isCurrent ? (
          <p className="mb-6 rounded-[var(--radius-card)] bg-surface-2 px-4 py-3 text-subhead">
            You’re looking at version {deal.version}, exactly as it was
            {deal.versionLockedAt
              ? ` when issued on ${new Date(deal.versionLockedAt).toLocaleDateString("en-ZA", { day: "numeric", month: "long" })}`
              : ""}
            . It can’t be changed.{" "}
            <Link
              href={`/deals/${deal.currentId}`}
              className="font-medium text-accent"
            >
              Open the current version ({deal.currentVersion})
            </Link>
          </p>
        ) : startedVersion ? (
          <p
            role="status"
            className="mb-6 rounded-[var(--radius-card)] bg-accent-soft px-4 py-3 text-subhead"
          >
            You’re now editing version {startedVersion}. Version{" "}
            {startedVersion - 1} is kept exactly as it was proposed — see
            Version history.
          </p>
        ) : editable && lockedAt ? (
          <p className="mb-6 rounded-[var(--radius-card)] bg-caution-soft px-4 py-3 text-subhead">
            Version {version} was issued to the customer on{" "}
            {new Date(lockedAt).toLocaleDateString("en-ZA", {
              day: "numeric",
              month: "long",
            })}
            . Your next change starts version {version + 1}; version {version}{" "}
            stays as it was.
          </p>
        ) : null}
        {deal.isCurrent && scenarios.length > 0 ? (
          <ApprovalPanel
            dealId={deal.id}
            stage={deal.stage}
            version={version}
            latest={approval.latest}
            canSubmit={
              editable &&
              !["AWAITING_APPROVAL", "APPROVED"].includes(deal.stage)
            }
            canDecide={approval.canDecide}
            canWithdraw={approval.canWithdraw}
          />
        ) : null}
        {deal.channel && editable ? (
          <p className="mb-6 px-1 text-footnote text-label-2">
            {deal.channel.priceList
              ? `New lines use the reseller’s price list “${deal.channel.priceList}”.`
              : "This reseller has no price list in force, so new lines use list prices."}{" "}
            On a sale, the reseller pays a monthly service fee per unit.
          </p>
        ) : null}
        {programme && scenarios.length === 0 ? (
          <ProgrammeCard dealId={deal.id} brief={programme} />
        ) : programme ? (
          <Link
            href={`/deals/${deal.id}/programme`}
            className="mb-6 flex items-center gap-3 rounded-[var(--radius-card)] bg-surface px-4 py-3 shadow-card hover:bg-surface-2"
          >
            <Layers className="size-5 shrink-0 text-accent" aria-hidden />
            <span className="min-w-0 flex-1 text-subhead">
              <span className="font-semibold">Opportunity model</span>
              <span className="text-label-2">
                {" "}
                · {programme.headline} ·{" "}
                {formatRand(programme.summary.revenue)} over{" "}
                {programme.summary.horizon} months
              </span>
            </span>
            <ArrowRight className="size-4 shrink-0 text-label-2" aria-hidden />
          </Link>
        ) : null}
        {strategy && deal.isCurrent ? (
          <AllocationCard
            dealId={deal.id}
            initial={strategy.allocation}
            pillars={strategy.pillars}
            countries={strategy.countries}
            editable={deal.pipelineEditable}
            onSaveStateChange={onSave}
          />
        ) : null}
        {optionsModel ? (
          <>
            <OptionsModelView
              dealId={deal.id}
              initial={optionsModel}
              editable={editable}
              onSaveStateChange={onSave}
            />
            <DetailedModel>{cockpit}</DetailedModel>
          </>
        ) : (
          <>
            {editable && deal.isCurrent ? (
              <StartOptions dealId={deal.id} />
            ) : null}
            {cockpit}
          </>
        )}
        <div className="pb-24 lg:pb-0">
          <DealConversations items={advice} />
        </div>
      </div>
    </>
  );
}

function SaveIndicator({
  state,
  message,
  editable,
  lockedReason,
}: {
  state: SaveState;
  message?: string;
  editable: boolean;
  lockedReason?: string;
}) {
  if (!editable)
    return (
      <span className="inline-flex items-center gap-1 text-footnote text-label-2">
        <Lock className="size-3.5" aria-hidden /> {lockedReason ?? "Read only"}
      </span>
    );
  return (
    <span
      role="status"
      aria-live="polite"
      className="inline-flex items-center gap-1 text-footnote text-label-2"
    >
      {state === "saving" ? "Saving…" : null}
      {state === "saved" ? (
        <>
          <Check className="size-3.5 text-positive" aria-hidden /> Saved
        </>
      ) : null}
      {state === "error" ? (
        <span className="inline-flex items-center gap-1 text-negative">
          <AlertCircle className="size-3.5" aria-hidden /> Not saved: {message}
        </span>
      ) : null}
      {state === "idle" ? "Changes save automatically" : null}
    </span>
  );
}
