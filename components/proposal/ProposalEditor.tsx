"use client";

import { Download, Plus, Presentation, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { saveProposalSettings } from "@/app/actions/proposal";
import { NumberField } from "@/components/ui/NumberField";
import { cn } from "@/components/ui/cn";
import type { ScenarioDraft } from "@/lib/deals/scenario";
import type { ProgrammeInput } from "@/lib/programme";
import { formatRand } from "@/lib/format";
import {
  buildProposal,
  pickOptions,
  type ProposalModel,
  type ProposalSettings,
} from "@/lib/proposal/model";
import { ProposalView } from "./ProposalView";

type Base = Omit<Parameters<typeof buildProposal>[0], "settings" | "today">;

export function ProposalEditor({
  dealId,
  base,
  initial,
  editable,
}: {
  dealId: string;
  base: Base & {
    scenarios: ScenarioDraft[];
    selectedId: string;
    programme?: ProgrammeInput | null;
  };
  initial: ProposalSettings;
  editable: boolean;
}) {
  const [s, setS] = useState(initial);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">(
    "idle",
  );
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const model: ProposalModel = useMemo(
    () => buildProposal({ ...base, settings: s, today: new Date() }),
    [base, s],
  );
  const shown = pickOptions(base.scenarios, base.selectedId, s.optionIds).map(
    (d) => d.id,
  );

  const update = (patch: Partial<ProposalSettings>) => {
    if (!editable) return;
    const next = { ...s, ...patch };
    setS(next);
    setStatus("idle");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      setStatus("saving");
      const r = await saveProposalSettings(dealId, next);
      setStatus(r.ok ? "saved" : "error");
    }, 700);
  };
  useEffect(
    () => () => void (timer.current && clearTimeout(timer.current)),
    [],
  );

  // Priced by the opportunity model: no quote options, no theft-cost return; choose which lines to show instead.
  const offer = model.programme;
  const offerStreams = base.programme
    ? base.programme.streams.filter((x) => x.enabled && x.billing === "BILLED")
    : [];
  const theftTotal = s.theftCosts.reduce((t, l) => t + l.annualAmount, 0);
  const toggleOption = (id: string) => {
    const set = new Set(shown);
    if (set.has(id)) set.delete(id);
    else set.add(id);
    update({
      optionIds: base.scenarios.filter((d) => set.has(d.id)).map((d) => d.id),
    });
  };

  return (
    <div className="grid gap-8 xl:grid-cols-[380px_minmax(0,1fr)]">
      <fieldset disabled={!editable} className="min-w-0 space-y-7">
        <legend className="sr-only">Proposal settings</legend>
        <div className="flex flex-wrap gap-2">
          <a
            href={`/api/deals/${dealId}/proposal-pdf`}
            className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] bg-accent px-4 text-subhead font-semibold text-accent-text hover:bg-accent-hover"
          >
            <Download className="size-4" aria-hidden /> Download PDF
          </a>
          <Link
            href={`/present/${dealId}`}
            className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] bg-surface-2 px-4 text-subhead font-semibold text-accent hover:bg-separator"
          >
            <Presentation className="size-4" aria-hidden /> Customer mode
          </Link>
          <span
            role="status"
            className="self-center text-footnote text-label-2"
          >
            {status === "saving"
              ? "Saving…"
              : status === "saved"
                ? "Saved"
                : status === "error"
                  ? "Not saved"
                  : ""}
          </span>
        </div>

        {offer ? (
          <section className="space-y-1.5">
            <h2 className="px-4 text-footnote uppercase tracking-[0.02em] text-label-2">
              Lines to include
            </h2>
            <div className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card [&>*+*]:border-t [&>*+*]:border-separator">
              {offerStreams.map((x) => (
                <label
                  key={x.key}
                  className="flex min-h-11 cursor-pointer items-center gap-3 px-4 py-2"
                >
                  <input
                    type="checkbox"
                    checked={!s.hiddenStreams.includes(x.key)}
                    onChange={(e) =>
                      update({
                        hiddenStreams: e.target.checked
                          ? s.hiddenStreams.filter((k) => k !== x.key)
                          : [...s.hiddenStreams, x.key],
                      })
                    }
                    className="size-5 accent-[var(--accent)]"
                  />
                  <span className="flex-1 text-body">{x.label}</span>
                </label>
              ))}
            </div>
            <p className="px-4 text-footnote text-label-2">
              Prices, quantities, the rollout and milestones come from the
              opportunity model. Change them there.
            </p>
          </section>
        ) : (
          <>
            <section className="space-y-1.5">
              <h2 className="px-4 text-footnote uppercase tracking-[0.02em] text-label-2">
                Options to show
              </h2>
              <div className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card [&>*+*]:border-t [&>*+*]:border-separator">
                {base.scenarios.map((d) => (
                  <label
                    key={d.id}
                    className="flex min-h-11 cursor-pointer items-center gap-3 px-4 py-2"
                  >
                    <input
                      type="checkbox"
                      checked={shown.includes(d.id)}
                      onChange={() => toggleOption(d.id)}
                      className="size-5 accent-[var(--accent)]"
                    />
                    <span className="flex-1 text-body">{d.name}</span>
                    {d.id === base.selectedId ? (
                      <span className="text-footnote text-label-2">
                        recommended
                      </span>
                    ) : null}
                  </label>
                ))}
              </div>
              <p className="px-4 text-footnote text-label-2">
                The ★ scenario on the deal is shown as recommended.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="px-4 text-footnote uppercase tracking-[0.02em] text-label-2">
                Customer’s current theft costs (per year)
              </h2>
              <div className="space-y-3 rounded-[var(--radius-card)] bg-surface p-4 shadow-card">
                {s.theftCosts.map((l, i) => (
                  <div key={i} className="flex items-end gap-2">
                    <div className="min-w-0 flex-1">
                      <label
                        htmlFor={`theft-${i}`}
                        className="mb-1 block px-1 text-footnote font-medium text-label-2"
                      >
                        Cost
                      </label>
                      <input
                        id={`theft-${i}`}
                        value={l.label}
                        onChange={(e) =>
                          update({
                            theftCosts: s.theftCosts.map((x, j) =>
                              j === i ? { ...x, label: e.target.value } : x,
                            ),
                          })
                        }
                        className="min-h-11 w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-body"
                      />
                    </div>
                    <NumberField
                      label="Per year"
                      prefix="R"
                      decimals={0}
                      value={l.annualAmount}
                      onChange={(annualAmount) =>
                        update({
                          theftCosts: s.theftCosts.map((x, j) =>
                            j === i ? { ...x, annualAmount } : x,
                          ),
                        })
                      }
                      className="w-36"
                    />
                    <button
                      type="button"
                      aria-label={`Remove ${l.label}`}
                      onClick={() =>
                        update({
                          theftCosts: s.theftCosts.filter((_, j) => j !== i),
                        })
                      }
                      className="flex size-11 items-center justify-center rounded-full text-label-2 hover:bg-negative-soft hover:text-negative"
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    update({
                      theftCosts: [
                        ...s.theftCosts,
                        { label: "Other", annualAmount: 0 },
                      ],
                    })
                  }
                  className="flex min-h-11 items-center gap-2 text-body text-accent"
                >
                  <Plus className="size-4" aria-hidden /> Add a cost
                </button>
                <div className="border-t border-separator pt-3">
                  <div className="mb-1 flex items-baseline justify-between">
                    <label
                      htmlFor="reduction"
                      className="text-subhead font-medium"
                    >
                      Assumed reduction in theft
                    </label>
                    <span className="num text-subhead font-semibold">
                      {s.reductionPct}%
                    </span>
                  </div>
                  <input
                    id="reduction"
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={s.reductionPct}
                    onChange={(e) =>
                      update({ reductionPct: Number(e.target.value) })
                    }
                    className="h-11 w-full accent-[var(--accent)]"
                  />
                </div>
                <p
                  className={cn(
                    "text-footnote",
                    theftTotal ? "text-label-2" : "text-caution",
                  )}
                >
                  {theftTotal
                    ? `${formatRand(theftTotal)} a year in total.`
                    : "Enter at least one amount to include “Your return” in the proposal."}
                </p>
              </div>
            </section>
          </>
        )}

        <section className="space-y-1.5">
          <h2 className="px-4 text-footnote uppercase tracking-[0.02em] text-label-2">
            Wording
          </h2>
          <div className="space-y-4 rounded-[var(--radius-card)] bg-surface p-4 shadow-card">
            <div>
              <label
                htmlFor="intro"
                className="mb-1 block px-1 text-footnote font-medium text-label-2"
              >
                Opening paragraph (optional)
              </label>
              <textarea
                id="intro"
                rows={3}
                maxLength={600}
                value={s.intro}
                onChange={(e) => update({ intro: e.target.value })}
                className="w-full rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 py-2 text-body"
                placeholder="A sentence or two about the customer’s situation."
              />
            </div>
            <NumberField
              label="Valid for (days)"
              integer
              min={1}
              max={180}
              value={s.validityDays}
              onChange={(validityDays) => update({ validityDays })}
              className="max-w-40"
            />
          </div>
        </section>
      </fieldset>

      <div className="min-w-0">
        <ProposalView model={model} />
        <p className="mt-3 px-1 text-footnote text-label-2">
          This is exactly what the customer sees. Cost prices, margins and
          funding are never included.
        </p>
      </div>
    </div>
  );
}
