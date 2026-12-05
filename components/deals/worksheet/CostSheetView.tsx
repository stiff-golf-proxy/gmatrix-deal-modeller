'use client';

import { Download, Plus } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { NumberField } from '@/components/ui/NumberField';
import { cn } from '@/components/ui/cn';
import { formatNumber, formatPercent, formatRand } from '@/lib/format';
import type { ScenarioDraft } from '@/lib/deals/scenario';
import { costSheet, fxSensitivity, scaleBands, usesUsd, type CostSheet, type SheetGroup, type SheetRow, type Totals } from '@/lib/deals/worksheet';
import { RemoveButton, Section, selectCls } from './controls';

type Update = (patch: Partial<ScenarioDraft> | ((d: ScenarioDraft) => Partial<ScenarioDraft>)) => void;

const GROUP_LABEL: Record<SheetGroup, string> = { HARDWARE: 'Hardware', ONCE_OFF: 'Once-off services', RECURRING: 'Recurring services — per year' };
const th = 'px-3 py-2 text-right font-medium whitespace-nowrap';
const td = 'num px-3 py-2 text-right whitespace-nowrap';

/** The internal cost & margin sheet: what each line costs and earns, capital vs recurring, programme totals, bands and FX risk. */
export function CostSheetView({ d, update, editable }: { d: ScenarioDraft; update: Update; editable: boolean }) {
  const sheet = costSheet(d);
  const rental = d.type === 'RENTAL';
  return (
    <div className="min-w-0 space-y-7">
      <p className="rounded-[var(--radius-control)] bg-caution-soft px-4 py-2.5 text-footnote">
        Internal — carries cost, landed cost and margin. Never share this view with a customer or supplier.
        {rental ? ' Sell values are the capital-route prices; this scenario bills the rental fee and subscription instead.' : ''}
      </p>
      <Tiles sheet={sheet} />
      <SheetTable sheet={sheet} d={d} />
      <Programme sheet={sheet} />
      {sheet.subscription ? <SubscriptionCompare sheet={sheet} /> : null}
      <Bands d={d} update={update} editable={editable} />
      {usesUsd(d) ? <FxRisk d={d} /> : null}
    </div>
  );
}

function Tiles({ sheet }: { sheet: CostSheet }) {
  const y3 = sheet.programme.find((p) => p.years === 3);
  const tiles: { label: string; t: Totals; note?: string }[] = [
    { label: 'Capital, once', t: sheet.capital, note: sheet.perDriver ? `${formatRand(sheet.perDriver.capital)} per ${singular(sheet.perDriver.label)}` : `${formatNumber(sheet.devices)} devices` },
    { label: 'Recurring, per year', t: sheet.recurring, note: sheet.perDriver ? `${formatRand(sheet.perDriver.recurringYear)} per ${singular(sheet.perDriver.label)} a year` : undefined },
    ...(y3 ? [{ label: 'Three-year programme', t: y3 as Totals }] : []),
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {tiles.map(({ label, t, note }) => (
        <div key={label} className="rounded-[var(--radius-card)] bg-surface p-4 shadow-card">
          <div className="text-footnote font-medium text-label-2">{label}</div>
          <div className="num text-title-3 font-semibold">{formatRand(t.sell)}</div>
          <div className="num text-footnote text-label-2">
            GP <span className={cn('font-medium', t.gp < 0 ? 'text-negative' : 'text-label')}>{formatRand(t.gp)}</span> · {formatPercent(t.gm)}
          </div>
          {note ? <div className="num mt-0.5 text-footnote text-label-2">{note}</div> : null}
        </div>
      ))}
    </div>
  );
}

function SheetTable({ sheet, d }: { sheet: CostSheet; d: ScenarioDraft }) {
  const groups: SheetGroup[] = ['HARDWARE', 'ONCE_OFF', 'RECURRING'];
  const anyUsd = sheet.rows.some((r) => r.usd !== null);
  const cols = anyUsd ? 9 : 8;
  const subtotal = (key: string, label: string, t: Totals, strong = false) => (
    <tr key={key} className={cn('border-t border-separator', strong ? 'font-semibold' : 'font-medium')}>
      <td className="px-3 py-2 text-left" colSpan={anyUsd ? 5 : 4}>
        {label}
      </td>
      <td className={td}>{formatNumber(t.cost)}</td>
      <td className={td}>{formatNumber(t.sell)}</td>
      <td className={cn(td, t.gp < 0 && 'text-negative')}>{formatNumber(t.gp)}</td>
      <td className={td}>{formatPercent(t.gm)}</td>
    </tr>
  );
  const download = () => {
    const blob = new Blob([sheetCsv(d.name, sheet)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${d.name.replace(/[^\w-]+/g, '-')}-cost-sheet.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <Section
      title="Cost & margin"
      action={
        <Button variant="plain" onClick={download} className="min-h-9 px-2 text-footnote">
          <Download className="size-3.5" aria-hidden /> CSV
        </Button>
      }
      footer={`Rand excl. VAT. Dollar costs at R ${formatNumber(d.worksheet.fxRate, 2)}${d.worksheet.landedFactor > 1 ? `, hardware landed ×${d.worksheet.landedFactor}` : ''}.`}
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-subhead">
          <caption className="sr-only">Cost, sell and gross profit per line</caption>
          <thead>
            <tr className="text-footnote text-label-2">
              <th scope="col" className="px-3 py-2 text-left font-medium">
                Item
              </th>
              <th scope="col" className={th}>
                Qty
              </th>
              {anyUsd ? (
                <th scope="col" className={th}>
                  USD ea
                </th>
              ) : null}
              <th scope="col" className={th}>
                Cost R
              </th>
              <th scope="col" className={th}>
                Sell R
              </th>
              <th scope="col" className={th}>
                Cost ext
              </th>
              <th scope="col" className={th}>
                Sell ext
              </th>
              <th scope="col" className={th}>
                GP ext
              </th>
              <th scope="col" className={th}>
                GM
              </th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => {
              const rows = sheet.rows.filter((r) => r.group === g);
              if (!rows.length) return null;
              return [
                <tr key={`${g}-h`} className="border-t border-separator bg-surface-2/60">
                  <th scope="rowgroup" colSpan={cols} className="px-3 py-1.5 text-left text-footnote font-semibold uppercase tracking-[0.02em] text-label-2">
                    {GROUP_LABEL[g]}
                  </th>
                </tr>,
                ...rows.map((r) => <Row key={r.key} r={r} anyUsd={anyUsd} />),
                ...(g === 'RECURRING'
                  ? [subtotal('r-sub', 'Recurring, per year', sheet.recurring, true)]
                  : g === 'ONCE_OFF'
                    ? [subtotal('o-sub', 'Once-off services', sheet.onceOff), subtotal('c-sub', 'Capital — hardware + once-off', sheet.capital, true)]
                    : sheet.rows.some((x) => x.group === 'ONCE_OFF')
                      ? [subtotal('h-sub', 'Hardware', sheet.hardware)]
                      : [subtotal('c-sub', 'Capital — hardware', sheet.capital, true)]),
              ];
            })}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

function Row({ r, anyUsd }: { r: SheetRow; anyUsd: boolean }) {
  if (r.tbc)
    return (
      <tr className="border-t border-separator text-label-2">
        <th scope="row" className="px-3 py-2 text-left font-normal">
          {r.description}
        </th>
        <td className={td}>{formatNumber(r.quantity)}</td>
        <td className="px-3 py-2 text-right italic" colSpan={anyUsd ? 7 : 6}>
          Quoted later — not in the figures
        </td>
      </tr>
    );
  return (
    <tr className="border-t border-separator">
      <th scope="row" className="max-w-56 truncate px-3 py-2 text-left font-normal">
        {r.description}
      </th>
      <td className={td}>{formatNumber(r.quantity)}</td>
      {anyUsd ? <td className={td}>{r.usd === null ? '—' : formatNumber(r.usd, 2)}</td> : null}
      <td className={td}>{formatNumber(r.unitCost, r.unitCost < 100 ? 2 : 0)}</td>
      <td className={td}>{formatNumber(r.unitPrice, r.unitPrice % 1 ? 2 : 0)}</td>
      <td className={td}>{formatNumber(r.costExt)}</td>
      <td className={td}>{formatNumber(r.sellExt)}</td>
      <td className={cn(td, r.gp < 0 && 'text-negative')}>{formatNumber(r.gp)}</td>
      <td className={td}>{formatPercent(r.gm)}</td>
    </tr>
  );
}

function Programme({ sheet }: { sheet: CostSheet }) {
  return (
    <Section title="Programme totals" footer="Capital plus recurring × years, at today’s prices — before escalation and payment timing. The live results panel carries the timing, NPV and cash need.">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] text-subhead">
          <thead>
            <tr className="text-footnote text-label-2">
              <th scope="col" className="px-3 py-2 text-left font-medium">
                Period
              </th>
              <th scope="col" className={th}>
                Cost
              </th>
              <th scope="col" className={th}>
                Sell
              </th>
              <th scope="col" className={th}>
                GP
              </th>
              <th scope="col" className={th}>
                GM
              </th>
            </tr>
          </thead>
          <tbody>
            {[{ years: 0, ...sheet.capital }, ...sheet.programme].map((p) => (
              <tr key={p.years} className="border-t border-separator">
                <th scope="row" className="px-3 py-2 text-left font-normal">
                  {p.years === 0 ? 'Capital only' : `${formatNumber(p.years, p.years % 1 ? 1 : 0)}-year programme`}
                </th>
                <td className={td}>{formatRand(p.cost)}</td>
                <td className={td}>{formatRand(p.sell)}</td>
                <td className={cn(td, 'font-medium')}>{formatRand(p.gp)}</td>
                <td className={td}>{formatPercent(p.gm)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sheet.recurring.gp > 0 && sheet.capital.gp > 0 ? (
        <p className="px-4 py-3 text-footnote text-label-2">
          Recurring gross profit passes the once-off capital profit after <span className="font-medium text-label">{formatNumber(sheet.capital.gp / sheet.recurring.gp, 1)} years</span>.
        </p>
      ) : null}
    </Section>
  );
}

function SubscriptionCompare({ sheet }: { sheet: CostSheet }) {
  const s = sheet.subscription!;
  return (
    <Section title="Subscription vs capital route" footer="What the rental fees recover against selling the same programme outright. The uplift is what you earn for carrying the hardware on your balance sheet — compare it with a real funding cost.">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-subhead">
          <thead>
            <tr className="text-footnote text-label-2">
              <th scope="col" className="px-3 py-2 text-left font-medium">
                Period
              </th>
              <th scope="col" className={th}>
                Recovered
              </th>
              <th scope="col" className={th}>
                Capital route
              </th>
              <th scope="col" className={th}>
                Uplift
              </th>
              <th scope="col" className={th}>
                GP
              </th>
            </tr>
          </thead>
          <tbody>
            {s.programme.map((p) => (
              <tr key={p.years} className="border-t border-separator">
                <th scope="row" className="px-3 py-2 text-left font-normal">
                  {formatNumber(p.years, p.years % 1 ? 1 : 0)} years
                </th>
                <td className={td}>{formatRand(p.recovered)}</td>
                <td className={td}>{formatRand(p.capitalRoute)}</td>
                <td className={cn(td, p.recovered < p.capitalRoute && 'text-negative')}>{formatRand(p.recovered - p.capitalRoute)}</td>
                <td className={td}>
                  {formatRand(p.recovered - p.cost)} · {formatPercent(p.recovered ? (p.recovered - p.cost) / p.recovered : null)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="num px-4 py-3 text-footnote text-label-2">
        Cash out on day one: <span className="font-medium text-label">{formatRand(sheet.capital.cost)}</span> of hardware and commissioning before the first fee.
      </p>
    </Section>
  );
}

function Bands({ d, update, editable }: { d: ScenarioDraft; update: Update; editable: boolean }) {
  const b = d.worksheet.bands;
  const drivers = d.worksheet.drivers;
  const setBands = (patch: Partial<typeof b>) => update((s) => ({ worksheet: { ...s.worksheet, bands: { ...s.worksheet.bands, ...patch } } }));
  const results = scaleBands(d);
  const driver = drivers.find((x) => x.key === b.driver);
  if (!drivers.length)
    return (
      <Section title="Volume bands">
        <p className="px-4 py-3.5 text-subhead text-label-2">Add a sizing count (e.g. cylinders) on the Inputs tab to price this deal at other volumes and margins.</p>
      </Section>
    );
  const seed = () => {
    const key = b.driver ?? drivers[0]!.key;
    const base = drivers.find((x) => x.key === key)!.value || 1000;
    const m = d.worksheet.targetMarginPct;
    setBands({ driver: key, rows: [{ value: Math.round(base / 3), marginPct: Math.min(95, m + 15) }, { value: Math.round((base * 2) / 3), marginPct: Math.min(95, m + 7.5) }, { value: base, marginPct: m }] });
  };
  return (
    <Section title="Volume bands" footer="Each band sets the count and the target margin; lines priced from the target margin re-price, everything else holds. Read the GP columns before agreeing a lower margin — a lower percentage on more units can still be more rand.">
      <div className="flex flex-wrap items-end gap-3 px-4 py-3.5">
        <div className="w-48">
          <label htmlFor="band-driver" className="mb-1 block px-1 text-footnote font-medium text-label-2">
            Band by
          </label>
          <select id="band-driver" className={selectCls} value={b.driver ?? ''} onChange={(e) => setBands({ driver: e.target.value || null })} disabled={!editable}>
            <option value="">Choose…</option>
            {drivers.map((x) => (
              <option key={x.key} value={x.key}>
                {x.label}
              </option>
            ))}
          </select>
        </div>
        {editable && b.rows.length === 0 ? (
          <Button variant="secondary" onClick={seed}>
            Suggest three bands
          </Button>
        ) : null}
      </div>
      {b.rows.length ? (
        <div className="space-y-2 px-4 py-3.5">
          {b.rows.map((r, i) => (
            <div key={i} className="flex items-end gap-2">
              <NumberField label={driver?.label ?? 'Count'} integer max={10_000_000} value={r.value} onChange={(value) => setBands({ rows: b.rows.map((x, j) => (j === i ? { ...x, value } : x)) })} className="w-36" />
              <NumberField label="Target margin" suffix="%" max={95} value={r.marginPct} onChange={(marginPct) => setBands({ rows: b.rows.map((x, j) => (j === i ? { ...x, marginPct } : x)) })} className="w-32" />
              {editable ? <RemoveButton label={`Remove band ${i + 1}`} onClick={() => setBands({ rows: b.rows.filter((_, j) => j !== i) })} /> : null}
            </div>
          ))}
          {editable && b.rows.length < 8 ? (
            <button type="button" onClick={() => setBands({ rows: [...b.rows, { value: driver?.value ?? 0, marginPct: d.worksheet.targetMarginPct }] })} className="flex min-h-11 items-center gap-2 text-body text-accent">
              <Plus className="size-4" aria-hidden /> Add band
            </button>
          ) : null}
        </div>
      ) : null}
      {results.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-subhead">
            <caption className="sr-only">Volume bands</caption>
            <thead>
              <tr className="text-footnote text-label-2">
                <th scope="col" className="px-3 py-2 text-left font-medium">
                  {driver?.label}
                </th>
                <th scope="col" className={th}>
                  GM
                </th>
                <th scope="col" className={th}>
                  Devices
                </th>
                <th scope="col" className={th}>
                  Capital sell
                </th>
                <th scope="col" className={th}>
                  Per unit
                </th>
                <th scope="col" className={th}>
                  Capital GP
                </th>
                <th scope="col" className={th}>
                  Annual GP
                </th>
                <th scope="col" className={th}>
                  3-yr GP
                </th>
                <th scope="col" className={th}>
                  5-yr GP
                </th>
              </tr>
            </thead>
            <tbody>
              {results.map((r, i) => (
                <tr key={i} className="border-t border-separator">
                  <th scope="row" className="num px-3 py-2 text-left font-medium">
                    {formatNumber(r.value)}
                  </th>
                  <td className={td}>{formatNumber(r.marginPct, r.marginPct % 1 ? 1 : 0)}%</td>
                  <td className={td}>{formatNumber(r.devices)}</td>
                  <td className={td}>{formatNumber(r.capital.sell)}</td>
                  <td className={td}>{r.capitalPerUnit === null ? '—' : formatNumber(r.capitalPerUnit)}</td>
                  <td className={td}>{formatNumber(r.capital.gp)}</td>
                  <td className={td}>{formatNumber(r.recurring.gp)}</td>
                  <td className={cn(td, 'font-medium')}>{formatNumber(r.programme.find((p) => p.years === 3)?.gp ?? 0)}</td>
                  <td className={cn(td, 'font-medium')}>{formatNumber(r.programme.find((p) => p.years === 5)?.gp ?? 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </Section>
  );
}

function FxRisk({ d }: { d: ScenarioDraft }) {
  const rows = fxSensitivity(d);
  return (
    <Section title="Exchange-rate risk" footer="Prices held where they are today; dollar costs move with the rand. Shows what a fixed rand price does to margin if the rate moves before you buy.">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-subhead">
          <thead>
            <tr className="text-footnote text-label-2">
              <th scope="col" className="px-3 py-2 text-left font-medium">
                R / $
              </th>
              <th scope="col" className={th}>
                Capital cost
              </th>
              <th scope="col" className={th}>
                Capital GP
              </th>
              <th scope="col" className={th}>
                Capital GM
              </th>
              <th scope="col" className={th}>
                3-yr GP
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.deltaPct} className={cn('border-t border-separator', r.deltaPct === 0 && 'font-semibold')}>
                <th scope="row" className="num px-3 py-2 text-left font-normal">
                  {formatNumber(r.fxRate, 2)} <span className="text-label-2">{r.deltaPct ? `(${r.deltaPct > 0 ? '+' : ''}${r.deltaPct}%)` : '(as quoted)'}</span>
                </th>
                <td className={td}>{formatRand(r.capital.cost)}</td>
                <td className={cn(td, r.capital.gp < 0 && 'text-negative')}>{formatRand(r.capital.gp)}</td>
                <td className={td}>{formatPercent(r.capital.gm)}</td>
                <td className={td}>{formatRand(r.programme.gp)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

const singular = (label: string) => label.toLowerCase().replace(/ies$/, 'y').replace(/s$/, '');

export function sheetCsv(name: string, s: CostSheet): string {
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const n = (v: number) => v.toFixed(2);
  const lines = [esc(`${name} — cost & margin sheet (ZAR excl. VAT, INTERNAL)`), 'Group,Item,Qty,USD ea,Unit cost,Unit sell,Cost ext,Sell ext,GP ext,GM %'];
  for (const r of s.rows) lines.push([GROUP_LABEL[r.group], esc(r.description), r.quantity, r.usd ?? '', n(r.unitCost), n(r.unitPrice), r.tbc ? 'TBC' : n(r.costExt), r.tbc ? 'TBC' : n(r.sellExt), r.tbc ? '' : n(r.gp), r.gm === null || r.tbc ? '' : (r.gm * 100).toFixed(1)].join(','));
  lines.push('');
  for (const [label, t] of [['Capital', s.capital], ['Recurring per year', s.recurring], ...s.programme.map((p) => [`${p.years}-year programme`, p] as const)] as const) lines.push([esc(label), '', '', '', '', '', n(t.cost), n(t.sell), n(t.gp), t.gm === null ? '' : (t.gm * 100).toFixed(1)].join(','));
  return lines.join('\n');
}
