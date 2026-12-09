'use client';

import { useState, type ReactNode } from 'react';
import { NumberField } from '@/components/ui/NumberField';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Slider } from '@/components/ui/Slider';
import { cn } from '@/components/ui/cn';
import {
  costRecoveryFee,
  rentalFeeOf,
  rentalHardwareMargin,
  saleMarginOf,
  salePriceOf,
  sliderRanges,
  unitsOf,
  usesSubscription,
  withRentalFee,
  withSaleMargin,
  withSalePrice,
  withUnits,
  type Patch,
  type Structure,
} from '@/lib/deals/cockpit';
import type { ScenarioDraft } from '@/lib/deals/scenario';
import { formatNumber, formatPercent, formatRand } from '@/lib/format';

const TERMS = [12, 24, 36, 60] as const;

/** A control group: a titled card that glows when the advisor changes something inside it. */
export function Group({ title, tag, flash, children }: { title: string; tag?: string; flash?: boolean; children: ReactNode }) {
  return (
    <section className={cn('space-y-4 rounded-[var(--radius-card)] bg-surface p-4 shadow-card ring-2 ring-transparent transition-[box-shadow,--tw-ring-color] duration-700', flash && 'ring-accent')}>
      <h2 className="flex items-center gap-2 text-subhead font-semibold text-label">
        {title}
        {tag ? <span className="rounded-full bg-surface-2 px-2 py-0.5 text-caption font-medium text-label-2">{tag}</span> : null}
      </h2>
      {children}
    </section>
  );
}

export interface ControlsProps {
  structure: Structure;
  onStructure: (s: Structure) => void;
  /** Structures that can be shown (a missing sale or rental is created on demand when editable). */
  canPick: Record<Structure, boolean>;
  sale: ScenarioDraft | null;
  rental: ScenarioDraft | null;
  custom: ScenarioDraft | null;
  editable: boolean;
  busy: boolean;
  hl: (...areas: string[]) => boolean;
  /** Apply to every structure on screen (quantity, term, escalation). */
  updateShown: (patch: Patch) => void;
  /** Apply to one scenario. */
  updateOne: (id: string, patch: Patch) => void;
}

export function CockpitControls({ structure, onStructure, canPick, sale, rental, custom, editable, busy, hl, updateShown, updateOne }: ControlsProps) {
  const shown = structure === 'BOTH' ? [sale, rental] : structure === 'SALE' ? [sale] : structure === 'RENTAL' ? [rental] : [custom];
  const primary = (structure === 'SALE' ? sale : structure === 'CUSTOM' ? custom : rental) ?? shown.find(Boolean) ?? null;
  const showSale = (structure === 'SALE' || structure === 'BOTH') && sale;
  const showRental = (structure === 'RENTAL' || structure === 'BOTH') && rental;
  const both = structure === 'BOTH' && sale && rental;

  const structures: { value: Structure; label: string; description: string }[] = [
    { value: 'SALE', label: 'Sale', description: 'Buys outright' },
    { value: 'RENTAL', label: 'Rental', description: 'Monthly fee' },
    { value: 'BOTH', label: 'Both', description: 'Side by side' },
  ];
  if (custom) structures.push({ value: 'CUSTOM', label: 'Custom', description: 'Own schedule' });

  return (
    <fieldset disabled={!editable} className="min-w-0 space-y-4">
      <legend className="sr-only">Deal controls</legend>

      <Group title="Structure" flash={hl('type', 'scenarios')}>
        <SegmentedControl
          variant="cards"
          label="Structure"
          value={structure}
          onChange={(s) => (canPick[s] ? onStructure(s) : undefined)}
          disabled={busy}
          segments={structures.filter((s) => canPick[s.value] || s.value === structure)}
          className={cn(structures.length > 3 ? 'grid-flow-row grid-cols-2' : '')}
        />
        {!editable && (!sale || !rental) ? <p className="text-footnote text-label-2">Only the structures already modelled can be shown on a read-only deal.</p> : null}
      </Group>

      {primary ? <SharedControls d={primary} both={!!both} other={both ? (primary.id === sale!.id ? rental : sale) : null} hl={hl} update={updateShown} disabled={!editable} /> : null}

      {showRental && rental ? <RentalControls d={rental} hl={hl} update={(p) => updateOne(rental.id, p)} tag={both ? 'Rental only' : undefined} disabled={!editable} /> : null}
      {showSale && sale ? <SaleControls d={sale} hl={hl} update={(p) => updateOne(sale.id, p)} tag={both ? 'Sale only' : undefined} disabled={!editable} /> : null}
      {structure === 'CUSTOM' && custom ? (
        <Group title="Custom schedule" flash={hl('custom')}>
          <p className="text-footnote text-label-2">
            {custom.custom.depositPct}% deposit, then {custom.custom.instalments} payments every {custom.custom.frequencyMonths} month{custom.custom.frequencyMonths === 1 ? '' : 's'}. Change the schedule under Advanced.
          </p>
        </Group>
      ) : null}
    </fieldset>
  );
}

function SharedControls({ d, both, other, hl, update, disabled }: { d: ScenarioDraft; both: boolean; other: ScenarioDraft | null; hl: ControlsProps['hl']; update: (p: Patch) => void; disabled: boolean }) {
  const r = sliderRanges(d);
  const units = unitsOf(d);
  const isCustomTerm = !(TERMS as readonly number[]).includes(d.termMonths);
  const termMismatch = other && other.termMonths !== d.termMonths;
  return (
    <Group title={both ? 'Shared by both' : 'Deal'} flash={hl('lines', 'sizing', 'deal', 'more')}>
      <Slider
        label="Quantity (units)"
        value={units}
        min={r.quantity.min}
        max={r.quantity.max}
        step={r.quantity.step}
        display={formatNumber(units)}
        onChange={(v) => update((s) => withUnits(s, v))}
        field={{ integer: true, suffix: 'units', max: 1_000_000 }}
        detail={d.lines.length > 1 ? `${d.lines.length} hardware lines keep their mix.` : undefined}
        disabled={disabled || !d.lines.length}
      />

      <div className="space-y-1.5">
        <div className="text-footnote font-medium text-label-2" id="term-label">
          Term
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl
            label="Term in months"
            value={isCustomTerm ? 'custom' : String(d.termMonths)}
            onChange={(v) => update(v === 'custom' ? { termMonths: isCustomTerm ? d.termMonths : 48 } : { termMonths: Number(v) })}
            segments={[...TERMS.map((t) => ({ value: String(t), label: String(t) })), { value: 'custom', label: 'Custom' }]}
            disabled={disabled}
            className="w-full [&_button]:min-w-0 [&_button]:px-1"
          />
          {isCustomTerm ? <NumberField label="Term in months" hideLabel integer min={1} max={120} suffix="months" value={d.termMonths} onChange={(termMonths) => update({ termMonths })} className="w-36" disabled={disabled} /> : null}
        </div>
        {termMismatch ? <p className="text-caption text-caution">The {other!.type === 'SALE' ? 'sale' : 'rental'} is on {other!.termMonths} months. Pick a term to put both on the same one.</p> : null}
      </div>

      {/* G Matrix doesn't charge installation (Dec 2026). Shown only to clear an old non-zero fee. */}
      {d.installationFee > 0 ? <NumberField label="Old once-off fee — set to 0" prefix="R" value={d.installationFee} onChange={(installationFee) => update({ installationFee })} disabled={disabled} hint="We don’t charge installation. Clear this to remove it from the deal." /> : null}

      <Slider
        label="Escalation a year"
        value={d.escalationPct}
        min={r.escalationPct.min}
        max={r.escalationPct.max}
        step={r.escalationPct.step}
        display={`${d.escalationPct}%`}
        onChange={(escalationPct) => update({ escalationPct })}
        field={{ suffix: '%', max: 50, decimals: 2 }}
        detail={both ? 'On rental fees and the sale’s platform fee, each anniversary.' : d.type === 'SALE' ? 'On the platform fee, each anniversary.' : 'On monthly fees, each anniversary.'}
        disabled={disabled}
      />
    </Group>
  );
}

function RentalControls({ d, hl, update, tag, disabled }: { d: ScenarioDraft; hl: ControlsProps['hl']; update: (p: Patch) => void; tag?: string; disabled: boolean }) {
  const r = sliderRanges(d);
  const fee = rentalFeeOf(d);
  const margin = rentalHardwareMargin(d);
  const recovery = costRecoveryFee(d);
  const months = fee > 0 && recovery > 0 ? Math.ceil((recovery * d.termMonths) / fee) : null;
  const sub = usesSubscription(d);
  return (
    <Group title="Rental" tag={tag} flash={hl('lines', 'subscription', 'funding')}>
      <Slider
        label={sub ? `${d.subscription.label} / month` : 'Monthly fee per unit'}
        value={fee}
        min={r.rentalFee.min}
        max={r.rentalFee.max}
        step={r.rentalFee.step}
        display={formatRand(fee, 2)}
        onChange={(v) => update((s) => withRentalFee(s, v))}
        field={{ prefix: 'R' }}
        disabled={disabled}
      />
      <p className="-mt-2 text-caption text-label-2">
        {margin === null ? 'Set a fee to see the margin on the hardware.' : `${formatPercent(margin, 0)} margin on the hardware over the term`}
        {months !== null ? ` · fees cover the hardware cost in ${months} month${months === 1 ? '' : 's'}` : ''}
        {recovery > 0 ? ` · break-even fee ${formatRand(recovery, 2)}` : ''}
      </p>

      <div className="space-y-3">
        <SegmentedControl
          label="Funding"
          value={d.fundingType}
          onChange={(fundingType) => update({ fundingType })}
          segments={[
            { value: 'OWN_CASH', label: 'Own cash' },
            { value: 'FUNDER', label: 'Funder' },
          ]}
          disabled={disabled}
          className="w-full"
        />
        {d.fundingType === 'FUNDER' ? (
          <>
            <Slider label="Funded share of the hardware" value={d.funder.fundedPct} min={0} max={100} step={r.fundedPct.step} display={`${d.funder.fundedPct}%`} onChange={(v) => update((s) => ({ funder: { ...s.funder, fundedPct: v } }))} field={{ suffix: '%', max: 100, decimals: 1 }} disabled={disabled} />
            <Slider label="Interest rate a year" value={d.funder.annualRatePct} min={r.interestPct.min} max={r.interestPct.max} step={r.interestPct.step} display={`${d.funder.annualRatePct}%`} onChange={(v) => update((s) => ({ funder: { ...s.funder, annualRatePct: v } }))} field={{ suffix: '%', max: 100, decimals: 2 }} disabled={disabled} />
            <NumberField label="Funding term" suffix="months" integer min={1} max={120} value={d.funder.termMonths} onChange={(v) => update((s) => ({ funder: { ...s.funder, termMonths: v } }))} disabled={disabled} />
          </>
        ) : (
          <p className="text-caption text-label-2">G Matrix pays for the devices upfront. Choose Funder to see what a funder does to cash need and margin.</p>
        )}
      </div>
    </Group>
  );
}

function SaleControls({ d, hl, update, tag, disabled }: { d: ScenarioDraft; hl: ControlsProps['hl']; update: (p: Patch) => void; tag?: string; disabled: boolean }) {
  const r = sliderRanges(d);
  const price = salePriceOf(d);
  const margin = saleMarginOf(d);
  const fromMargin = d.lines.length > 0 && d.lines.every((l) => l.price?.mode === 'MARGIN');
  const [mode, setMode] = useState<'PRICE' | 'MARGIN'>(fromMargin ? 'MARGIN' : 'PRICE');
  const marginPct = margin === null ? 0 : Math.round(margin * 1000) / 10;
  return (
    <Group title="Sale" tag={tag} flash={hl('lines', 'pricing', 'deal')}>
      <div className="space-y-2">
        <SegmentedControl
          label="Set the sale by"
          value={mode}
          onChange={setMode}
          segments={[
            { value: 'PRICE', label: 'Price' },
            { value: 'MARGIN', label: 'Margin %' },
          ]}
          disabled={disabled}
          className="w-full"
        />
        {mode === 'PRICE' ? (
          <Slider label="Sale price per unit" value={price} min={r.salePrice.min} max={r.salePrice.max} step={r.salePrice.step} display={formatRand(price)} onChange={(v) => update((s) => withSalePrice(s, v))} field={{ prefix: 'R' }} detail={`${formatPercent(margin)} margin on the device cost`} disabled={disabled || !d.lines.length} />
        ) : (
          <Slider label="Margin on device cost" value={marginPct} min={r.saleMarginPct.min} max={r.saleMarginPct.max} step={r.saleMarginPct.step} display={`${marginPct}%`} onChange={(v) => update((s) => withSaleMargin(s, v))} field={{ suffix: '%', max: 95, decimals: 1 }} detail={`Sale price ${formatRand(price)} per unit`} disabled={disabled || !d.lines.length} />
        )}
      </div>
      <Slider
        label="Platform fee per unit / year"
        value={d.platformFeeAnnual}
        min={r.platformFee.min}
        max={r.platformFee.max}
        step={r.platformFee.step}
        display={formatRand(d.platformFeeAnnual)}
        onChange={(platformFeeAnnual) => update({ platformFeeAnnual })}
        field={{ prefix: 'R' }}
        disabled={disabled}
      />
    </Group>
  );
}
