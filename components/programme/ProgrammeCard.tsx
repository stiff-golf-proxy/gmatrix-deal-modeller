"use client";

import { Layers } from "lucide-react";
import Link from "next/link";
import { formatPercent, formatRand } from "@/lib/format";
import type { ProgrammeSummary } from "@/lib/programme";
import { CashChart } from "./charts";

export interface ProgrammeBrief {
  headline: string;
  summary: ProgrammeSummary;
  cumulative: number[];
}

/** The opportunity model's headline figures on the deal page, with a way into the full model. */
export function ProgrammeCard({
  dealId,
  brief,
}: {
  dealId: string;
  brief: ProgrammeBrief;
}) {
  const s = brief.summary;
  const stats: [string, string, string?][] = [
    [
      `Revenue over ${s.horizon} months`,
      formatRand(s.revenue),
      `GM ${formatPercent(s.gm)}`,
    ],
    [
      "Cash profit",
      formatRand(s.cashProfit),
      s.breakevenMonth
        ? `Payback month ${s.breakevenMonth}`
        : s.peakFunding > 0
          ? "No payback in horizon"
          : "Never negative",
    ],
    [
      "Peak funding needed",
      s.peakFunding > 0 ? formatRand(s.peakFunding) : "None",
      s.peakMonth && s.peakFunding > 0
        ? `Month ${s.peakMonth}`
        : "Self-funding",
    ],
    [
      "NPV",
      formatRand(s.npv),
      s.probability < 1
        ? `Risk-weighted ${formatRand(s.riskNpv)} · ${formatPercent(s.probability, 0)} chance`
        : undefined,
    ],
  ];
  return (
    <section className="rounded-[var(--radius-card)] bg-surface p-5 shadow-card md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 max-w-3xl">
          <h2 className="text-title-3 font-semibold">Opportunity model</h2>
          {brief.headline ? (
            <p className="mt-1 text-subhead text-label-2">{brief.headline}</p>
          ) : null}
        </div>
        <Link
          href={`/deals/${dealId}/programme`}
          className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] bg-accent px-4 text-subhead font-semibold text-accent-text hover:bg-accent-hover"
        >
          <Layers className="size-4" aria-hidden /> Open opportunity model
        </Link>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-4 md:grid-cols-4">
        {stats.map(([label, value, detail]) => (
          <div key={label}>
            <div className="text-footnote text-label-2">{label}</div>
            <div className="num mt-0.5 text-title-3 font-semibold">{value}</div>
            {detail ? (
              <div className="num text-footnote text-label-2">{detail}</div>
            ) : null}
          </div>
        ))}
      </div>
      <div className="mt-5">
        <CashChart
          height={200}
          lines={[
            {
              id: "base",
              name: "Cumulative cash, base case",
              colour: "var(--accent)",
              values: brief.cumulative,
              emphasis: true,
            },
          ]}
        />
      </div>
      <p className="mt-2 text-footnote text-label-2">
        {formatPercent(s.costConfirmed, 0)} of direct cost confirmed. Cases,
        gates, sensitivity and assumptions are in the full model.
      </p>
    </section>
  );
}
