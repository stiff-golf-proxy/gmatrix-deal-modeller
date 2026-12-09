import path from 'node:path';
import { Document, Font, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { KIND_LABEL, runOption, unitCost, type DealOption, type OptionKind, type OptionResult, type OptionsModel } from '@/lib/deals/options';
import { formatNumber, formatPercent, formatRand } from '@/lib/format';

/**
 * The deal's three options as a document. "internal" adds revenue, costs, gross profit and cash;
 * "customer" shows only what each option costs the customer. Same type and colours as the proposal.
 */

const fontDir = path.join(process.cwd(), 'assets', 'fonts');
Font.register({
  family: 'Inter',
  fonts: [
    { src: path.join(fontDir, 'inter-latin-400-normal.woff'), fontWeight: 400 },
    { src: path.join(fontDir, 'inter-latin-500-normal.woff'), fontWeight: 500 },
    { src: path.join(fontDir, 'inter-latin-600-normal.woff'), fontWeight: 600 },
    { src: path.join(fontDir, 'inter-latin-700-normal.woff'), fontWeight: 700 },
  ],
});
Font.registerHyphenationCallback((w) => [w]);

const C = { label: '#1D1D1F', label2: '#6E6E73', sep: '#E3E3E8', fill: '#F5F5F7', accent: '#0066CC', accentSoft: '#EAF2FC', positive: '#1B7F3B', negative: '#C4281C', caution: '#9A5B00' };

const CUSTOMER_DESCRIPTION: Record<OptionKind, string> = {
  SERVICE: 'One monthly fee covers the units and the service. Nothing to pay upfront.',
  SALE: 'Buy the units outright, then a monthly service fee.',
  COMBINED: 'A reduced price for the units, then one monthly fee for the service.',
};

const s = StyleSheet.create({
  page: { fontFamily: 'Inter', fontSize: 9, color: C.label, paddingTop: 30, paddingBottom: 44, paddingHorizontal: 44, lineHeight: 1.3 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 },
  brand: { flexDirection: 'row', alignItems: 'center' },
  logo: { width: 36, height: 25, marginRight: 8 },
  company: { fontSize: 12.5, fontWeight: 600 },
  meta: { fontSize: 8, color: C.label2, textAlign: 'right' },
  tag: { marginTop: 4, alignSelf: 'flex-end', fontSize: 7, fontWeight: 600, color: C.caution, backgroundColor: '#FFF4E0', paddingVertical: 2, paddingHorizontal: 6, borderRadius: 3, letterSpacing: 0.4 },
  prepared: { fontSize: 9.5, color: C.label2 },
  title: { fontSize: 18, fontWeight: 700, letterSpacing: -0.4, marginTop: 3, lineHeight: 1.2 },
  intro: { fontSize: 9, color: C.label2, marginTop: 4, maxWidth: 440 },
  cards: { flexDirection: 'row', marginTop: 12, marginHorizontal: -4 },
  card: { flex: 1, marginHorizontal: 4, borderRadius: 8, borderWidth: 0.75, borderColor: C.sep, overflow: 'hidden' },
  cardStar: { borderColor: C.accent, borderWidth: 1.5 },
  cardHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 7, borderBottomWidth: 0.75, borderBottomColor: C.sep },
  cardHeadCombined: { backgroundColor: C.accentSoft, borderBottomColor: C.accentSoft },
  letter: { width: 18, height: 18, borderRadius: 9, backgroundColor: C.fill, color: C.label, fontSize: 9, fontWeight: 600, textAlign: 'center', paddingTop: 3.5, marginRight: 6 },
  letterCombined: { backgroundColor: C.accent, color: '#FFFFFF' },
  cardName: { fontSize: 9.5, fontWeight: 600 },
  cardKind: { fontSize: 7.5, color: C.label2 },
  cardBody: { padding: 10 },
  desc: { fontSize: 7.5, color: C.label2, minHeight: 0 },
  star: { fontSize: 6.5, fontWeight: 600, color: C.accent, letterSpacing: 0.5, marginBottom: 2 },
  price: { fontSize: 14, fontWeight: 600, letterSpacing: -0.3, marginTop: 4, lineHeight: 1.2 },
  priceUnit: { fontSize: 7.5, fontWeight: 400, color: C.label2 },
  small: { fontSize: 7.5, color: C.label2 },
  part: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 1.5 },
  gpRow: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 0.75, borderTopColor: C.sep, marginTop: 8, paddingTop: 5 },
  section: { marginTop: 12 },
  sectionTitle: { fontSize: 7, fontWeight: 600, color: C.label2, letterSpacing: 0.6, textTransform: 'uppercase', marginBottom: 4 },
  tr: { flexDirection: 'row', borderTopWidth: 0.5, borderTopColor: C.sep, paddingVertical: 1.5 },
  th: { flexDirection: 'row', paddingBottom: 4 },
  group: { flexDirection: 'row', paddingTop: 5, paddingBottom: 1 },
  cellLabel: { width: '31%', color: C.label2 },
  cell: { flex: 1, textAlign: 'right', paddingHorizontal: 4 },
  barTrack: { flexDirection: 'row', height: 6, borderRadius: 3, backgroundColor: C.fill, marginTop: 3, overflow: 'hidden' },
  box: { marginTop: 10, padding: 9, borderRadius: 8, backgroundColor: C.fill },
  costGrid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 4 },
  cost: { width: '16.66%', marginTop: 4, paddingRight: 4 },
  costValue: { fontSize: 9.5, fontWeight: 600 },
  note: { fontSize: 7.5, color: C.label2, marginTop: 3 },
  footer: { position: 'absolute', bottom: 24, left: 44, right: 44, flexDirection: 'row', justifyContent: 'space-between', fontSize: 7, color: C.label2 },
});

export interface OptionsPdfProps {
  audience: 'internal' | 'customer';
  model: OptionsModel;
  companyName: string;
  reference: string;
  version: number;
  title: string;
  customerName: string;
  issuedOn: string;
  validUntil: string;
  vatRatePct: number;
}

const Rm = (v: number) => `${v < 0 ? '−' : ''}R ${(Math.abs(v) / 1e6).toFixed(1)}m`;
const pct = (v: number | null) => (v === null ? '—' : formatPercent(v));

export function OptionsPdf(p: OptionsPdfProps) {
  const m = p.model;
  const internal = p.audience === 'internal';
  const rows = m.options.map((o) => ({ o, r: runOption(m, o) }));
  const bestId = rows.reduce((b, x) => (x.r.gp.total > b.r.gp.total ? x : b), rows[0]!).o.id;
  const logo = path.join(process.cwd(), 'public', 'brand', 'gmatrix-mark.png');
  const docTitle = `${p.companyName} ${internal ? 'internal options' : 'options'} ${p.reference}`;
  return (
    <Document title={docTitle} author={p.companyName} subject={p.title} creator={p.companyName} producer={p.companyName}>
      <Page size="A4" style={s.page}>
        <View style={s.header} fixed>
          <View style={s.brand}>
            {/* eslint-disable-next-line jsx-a11y/alt-text */}
            <Image src={logo} style={s.logo} />
            <Text style={s.company}>{p.companyName}</Text>
          </View>
          <View>
            <Text style={s.meta}>
              {internal ? 'Deal options' : 'Options'} {p.reference} · version {p.version}
              {'\n'}
              {internal ? p.issuedOn : `${p.issuedOn} · valid until ${p.validUntil}`}
            </Text>
            {internal ? <Text style={s.tag}>INTERNAL · COSTS AND MARGINS</Text> : null}
          </View>
        </View>

        <Text style={s.prepared}>{internal ? p.customerName : `Prepared for ${p.customerName}`}</Text>
        <Text style={s.title}>{p.title}</Text>
        <Text style={s.intro}>
          {internal
            ? `Three ways to structure the deal for ${formatNumber(m.units)} units on one set of costs. Gross profit is split into hardware and service. Excluding VAT.`
            : `Three ways to take ${formatNumber(m.units)} units. Prices are per unit and exclude VAT.`}
        </Text>

        <View style={s.cards}>
          {rows.map(({ o, r }) => (
            <Card key={o.id} o={o} r={r} internal={internal} starred={m.starredId === o.id} best={o.id === bestId} />
          ))}
        </View>

        {internal ? <InternalTable m={m} rows={rows} bestId={bestId} /> : <CustomerTable m={m} rows={rows} vatRatePct={p.vatRatePct} />}

        {internal ? (
          <View style={s.box} wrap={false}>
            <Text style={s.sectionTitle}>Costs, shared by all three</Text>
            <View style={s.costGrid}>
              <Cost value={formatRand(m.costs.hardwareUnit, 2)} label="Hardware a unit" />
              <Cost value={formatRand(m.costs.developmentTotal)} label="Development, total" />
              <Cost value={formatRand(unitCost(m), 2)} label="Cost a unit, all-in" />
              <Cost value={formatRand(m.costs.serveMonthly, 2)} label="Cost to serve a month" />
              <Cost value={`${formatNumber(m.costs.capitalPct, 1)}%`} label="Cost of capital a year" />
              <Cost value={formatRand(m.costs.hardwareUnit * m.units + m.costs.developmentTotal)} label="Hardware outlay, whole deal" />
            </View>
            <Text style={s.note}>
              {m.costNote ? `${m.costNote} ` : ''}Hardware and service are priced separately, each with its own margin. No installation; escalation not modelled; cost of capital on the average funded hardware balance.
            </Text>
          </View>
        ) : (
          <View style={[s.section, { borderTopWidth: 0.75, borderTopColor: C.sep, paddingTop: 8 }]} wrap={false}>
            <Text style={s.sectionTitle}>Notes</Text>
            <Text style={s.note}>All prices exclude VAT at {formatNumber(p.vatRatePct, 0)}%. Monthly fees run for the term shown, per unit, from delivery.</Text>
            <Text style={s.note}>Based on {formatNumber(m.units)} units. Prices are valid until {p.validUntil} and are subject to a signed agreement.</Text>
          </View>
        )}

        <View style={s.footer} fixed>
          <Text>
            {p.companyName} · {p.reference}
            {internal ? ' · internal' : ''}
          </Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

function Card({ o, r, internal, starred, best }: { o: DealOption; r: OptionResult; internal: boolean; starred: boolean; best: boolean }) {
  const combined = o.kind === 'COMBINED';
  const price = { upfront: r.upfront, monthly: r.monthly };
  const letter = o.label.replace(/^Option\s+/i, '').slice(0, 2);
  return (
    <View style={starred ? [s.card, s.cardStar] : s.card} wrap={false}>
      <View style={combined ? [s.cardHead, s.cardHeadCombined] : s.cardHead}>
        <Text style={combined ? [s.letter, s.letterCombined] : s.letter}>{letter}</Text>
        <View>
          <Text style={s.cardName}>{o.label}</Text>
          <Text style={s.cardKind}>
            {KIND_LABEL[o.kind]} · {o.termMonths} months
          </Text>
        </View>
      </View>
      <View style={s.cardBody}>
        {starred ? <Text style={s.star}>{internal ? 'PUT FORWARD' : 'RECOMMENDED'}</Text> : null}
        {internal ? null : <Text style={s.desc}>{CUSTOMER_DESCRIPTION[o.kind]}</Text>}
        <Text style={s.price}>
          {price.upfront ? `${formatRand(price.upfront)} + ` : ''}
          {formatRand(price.monthly)}
          <Text style={s.priceUnit}> a month</Text>
        </Text>
        {internal ? null : <Text style={s.small}>{price.upfront ? 'per unit: on delivery, then monthly' : 'per unit, nothing upfront'}</Text>}
        {internal ? (
          <View style={{ marginTop: 5 }}>
            <View style={s.part}>
              <Text style={s.small}>{o.kind === 'SERVICE' ? `Hardware rental ${formatRand(o.hardwarePrice)}/month` : `Hardware ${formatRand(o.hardwarePrice)}`}</Text>
              <Text style={s.small}>{pct(r.margin.hardware)}</Text>
            </View>
            <View style={s.part}>
              <Text style={s.small}>Service {formatRand(o.serviceFee)}/month</Text>
              <Text style={s.small}>{pct(r.margin.service)}</Text>
            </View>
          </View>
        ) : null}
        {internal ? (
          <View style={s.gpRow}>
            <Text style={s.small}>Gross profit</Text>
            <Text style={{ fontSize: 8.5, fontWeight: 600, color: r.gp.total < 0 ? C.negative : best ? C.positive : C.label }}>
              {Rm(r.gp.total)} · {pct(r.margin.total)}
            </Text>
          </View>
        ) : (
          <View style={s.gpRow}>
            <Text style={s.small}>Total per unit over {o.termMonths} months</Text>
            <Text style={{ fontSize: 8.5, fontWeight: 600 }}>{formatRand(price.upfront + price.monthly * o.termMonths)}</Text>
          </View>
        )}
      </View>
    </View>
  );
}

type Row = { o: DealOption; r: OptionResult };

function TableHead({ rows, bars, maxGp }: { rows: Row[]; bars?: boolean; maxGp?: number }) {
  return (
    <View style={s.th}>
      <Text style={s.cellLabel} />
      {rows.map(({ o, r }) => (
        <View key={o.id} style={[s.cell, o.kind === 'COMBINED' ? { backgroundColor: C.accentSoft, borderRadius: 3, paddingTop: 3 } : {}]}>
          <Text style={{ fontWeight: 600, textAlign: 'right' }}>{o.label}</Text>
          <Text style={[s.small, { textAlign: 'right' }]}>
            {KIND_LABEL[o.kind]} · {o.termMonths}m
          </Text>
          {bars && maxGp ? (
            <View style={s.barTrack}>
              <View style={{ width: `${(Math.max(0, r.gp.hardware) / maxGp) * 100}%`, backgroundColor: C.accent }} />
              <View style={{ width: `${(Math.max(0, r.gp.service) / maxGp) * 100}%`, backgroundColor: C.positive }} />
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
}

function TRow({ label, rows, get, strong, colour }: { label: string; rows: Row[]; get: (x: Row) => string; strong?: boolean; colour?: (x: Row) => string | undefined }) {
  return (
    <View style={s.tr} wrap={false}>
      <Text style={[s.cellLabel, strong ? { color: C.label, fontWeight: 600 } : {}]}>{label}</Text>
      {rows.map((x) => (
        <Text key={x.o.id} style={[s.cell, strong ? { fontWeight: 600 } : {}, colour?.(x) ? { color: colour(x) } : {}, x.o.kind === 'COMBINED' ? { backgroundColor: C.accentSoft } : {}]}>
          {get(x)}
        </Text>
      ))}
    </View>
  );
}

const Group = ({ title }: { title: string }) => (
  <View style={s.group} minPresenceAhead={40}>
    <Text style={[s.sectionTitle, { marginBottom: 0 }]}>{title}</Text>
  </View>
);

function InternalTable({ m, rows, bestId }: { m: OptionsModel; rows: Row[]; bestId: string }) {
  const maxGp = Math.max(1, ...rows.map(({ r }) => Math.max(0, r.gp.hardware) + Math.max(0, r.gp.service)));
  const gp = (v: number, mg: number | null) => `${formatRand(v)}  ${pct(mg)}`;
  const red = (v: number) => (v < 0 ? C.negative : undefined);
  return (
    <View style={s.section}>
      <Text style={s.sectionTitle}>Compare the three · whole deal, {formatNumber(m.units)} units</Text>
      <TableHead rows={rows} bars maxGp={maxGp} />
      <Group title="Revenue" />
      <TRow label="Hardware" rows={rows} get={({ r }) => formatRand(r.revenue.hardware)} />
      <TRow label="Service" rows={rows} get={({ r }) => formatRand(r.revenue.service)} />
      <TRow label="Contract value" rows={rows} get={({ r }) => formatRand(r.revenue.total)} strong />
      <Group title="Costs" />
      <TRow label="Hardware" rows={rows} get={({ r }) => formatRand(r.costs.hardware)} />
      <TRow label="Development" rows={rows} get={({ r }) => formatRand(r.costs.development)} />
      <TRow label="Cost of capital" rows={rows} get={({ r }) => (r.costs.capital ? formatRand(r.costs.capital) : '—')} />
      <TRow label="Cost to serve" rows={rows} get={({ r }) => formatRand(r.costs.serve)} />
      <TRow label="Total costs" rows={rows} get={({ r }) => formatRand(r.costs.total)} strong />
      <Group title="Gross profit" />
      <TRow label="Hardware" rows={rows} get={({ r }) => gp(r.gp.hardware, r.margin.hardware)} colour={({ r }) => red(r.gp.hardware)} />
      <TRow label="Service" rows={rows} get={({ r }) => gp(r.gp.service, r.margin.service)} colour={({ r }) => red(r.gp.service)} />
      <TRow label="Total" rows={rows} get={({ r }) => gp(r.gp.total, r.margin.total)} strong colour={({ o, r }) => red(r.gp.total) ?? (o.id === bestId ? C.positive : undefined)} />
      <Group title="Cash" />
      <TRow label="Cash out before payback" rows={rows} get={({ r }) => (r.peakCash ? formatRand(r.peakCash) : 'None')} />
      <TRow label="Payback" rows={rows} get={({ r }) => (r.paybackMonth === 0 ? 'On delivery' : r.paybackMonth ? `Month ${r.paybackMonth}` : 'Not within term')} />
      <View style={{ flexDirection: 'row', marginTop: 5 }}>
        <View style={{ width: 7, height: 7, borderRadius: 1.5, backgroundColor: C.accent, marginRight: 4, marginTop: 1 }} />
        <Text style={[s.small, { marginRight: 12 }]}>Hardware GP</Text>
        <View style={{ width: 7, height: 7, borderRadius: 1.5, backgroundColor: C.positive, marginRight: 4, marginTop: 1 }} />
        <Text style={s.small}>Service GP</Text>
      </View>
    </View>
  );
}

function CustomerTable({ m, rows, vatRatePct }: { m: OptionsModel; rows: Row[]; vatRatePct: number }) {
  const total = ({ o, r }: Row) => r.upfront + r.monthly * o.termMonths;
  const vat = 1 + vatRatePct / 100;
  return (
    <View style={s.section}>
      <Text style={s.sectionTitle}>The three side by side</Text>
      <TableHead rows={rows} />
      <Group title="Per unit" />
      <TRow label="On delivery" rows={rows} get={({ r }) => (r.upfront ? formatRand(r.upfront) : 'Nothing')} />
      <TRow label="Monthly" rows={rows} get={({ r }) => formatRand(r.monthly)} />
      <TRow label="Term" rows={rows} get={({ o }) => `${o.termMonths} months`} />
      <TRow label="Total over the term" rows={rows} get={(x) => formatRand(total(x))} strong />
      <Group title={`For ${formatNumber(m.units)} units`} />
      <TRow label="On delivery" rows={rows} get={({ r }) => (r.upfront ? formatRand(r.upfront * m.units) : 'Nothing')} />
      <TRow label="Monthly" rows={rows} get={({ r }) => formatRand(r.monthly * m.units)} />
      <TRow label="Total over the term" rows={rows} get={(x) => formatRand(total(x) * m.units)} strong />
      <TRow label="Including VAT" rows={rows} get={(x) => formatRand(total(x) * m.units * vat)} />
    </View>
  );
}

function Cost({ value, label }: { value: string; label: string }) {
  return (
    <View style={s.cost}>
      <Text style={s.costValue}>{value}</Text>
      <Text style={s.small}>{label}</Text>
    </View>
  );
}
