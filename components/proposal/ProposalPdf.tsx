import path from 'node:path';
import { Document, Font, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { formatMonths, formatNumber, formatPercent, formatRand } from '@/lib/format';
import type { ProposalModel, ProposalOption } from '@/lib/proposal/model';
import { describeQuantity, OFFER_GROUP_LABEL, type ProgrammeOffer } from '@/lib/proposal/programme';

/**
 * The proposal as a printed document (React-PDF). Same content model as the screen, set in Inter
 * with the app's colours and spacing, so it reads as a considered document rather than an export.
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
Font.registerHyphenationCallback((w) => [w]); // never hyphenate names or amounts

const C = { label: '#1D1D1F', label2: '#6E6E73', sep: '#E3E3E8', fill: '#F5F5F7', accent: '#0066CC', hardware: '#C25700', positive: '#1B7F3B' };

const s = StyleSheet.create({
  page: { fontFamily: 'Inter', fontSize: 9.5, color: C.label, paddingTop: 40, paddingBottom: 50, paddingHorizontal: 48, lineHeight: 1.4 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 22 },
  brand: { flexDirection: 'row', alignItems: 'center' },
  logo: { width: 38, height: 26, marginRight: 8 },
  company: { fontSize: 13, fontWeight: 600 },
  meta: { fontSize: 8.5, color: C.label2, textAlign: 'right' },
  prepared: { fontSize: 10, color: C.label2 },
  title: { fontSize: 22, fontWeight: 700, letterSpacing: -0.4, marginTop: 4, lineHeight: 1.2 },
  intro: { fontSize: 10.5, color: C.label2, marginTop: 8, maxWidth: 420 },
  options: { flexDirection: 'row', marginTop: 18, marginHorizontal: -5 },
  card: { flex: 1, marginHorizontal: 5, padding: 12, borderRadius: 8, borderWidth: 0.75, borderColor: C.sep },
  cardRec: { borderColor: C.accent, borderWidth: 1.5 },
  cardName: { fontSize: 8.5, fontWeight: 600, color: C.label2 },
  cardNameRec: { color: C.accent },
  headline: { fontSize: 17, fontWeight: 600, letterSpacing: -0.3, marginTop: 6, marginBottom: 6, lineHeight: 1.25 },
  unit: { fontSize: 8, color: C.label2 },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  rowLabel: { color: C.label2, fontSize: 8.5 },
  rowValue: { fontSize: 8.5, textAlign: 'right' },
  total: { borderTopWidth: 0.75, borderTopColor: C.sep, marginTop: 8, paddingTop: 6, fontSize: 8.5, color: C.label2 },
  section: { marginTop: 14, padding: 12, borderRadius: 8, backgroundColor: C.fill },
  sectionTitle: { fontSize: 7.5, fontWeight: 600, color: C.label2, letterSpacing: 0.6, textTransform: 'uppercase' },
  figures: { flexDirection: 'row', marginTop: 8 },
  figure: { marginRight: 28 },
  figureValue: { fontSize: 18, fontWeight: 600, letterSpacing: -0.3, lineHeight: 1.25, marginBottom: 2 },
  figureLabel: { fontSize: 8, color: C.label2, lineHeight: 1.3 },
  note: { fontSize: 8, color: C.label2, marginTop: 8 },
  bar: { height: 7, borderRadius: 3.5 },
  table: { marginTop: 14 },
  th: { flexDirection: 'row', borderBottomWidth: 0.75, borderBottomColor: C.sep, paddingBottom: 4 },
  td: { flexDirection: 'row', borderBottomWidth: 0.5, borderBottomColor: C.sep, paddingVertical: 4 },
  terms: { marginTop: 16, borderTopWidth: 0.75, borderTopColor: C.sep, paddingTop: 10 },
  term: { fontSize: 8, color: C.label2, marginTop: 3 },
  footer: { position: 'absolute', bottom: 28, left: 48, right: 48, flexDirection: 'row', justifyContent: 'space-between', fontSize: 7.5, color: C.label2 },
});

export function ProposalPdf({ model: m }: { model: ProposalModel }) {
  const logo = path.join(process.cwd(), 'public', 'brand', 'gmatrix-mark.png');
  return (
    <Document title={`${m.companyName} proposal ${m.reference}`} author={m.companyName} subject={m.title} creator={m.companyName} producer={m.companyName}>
      <Page size="A4" style={s.page}>
        <View style={s.header} fixed>
          <View style={s.brand}>
            {/* eslint-disable-next-line jsx-a11y/alt-text */}
            <Image src={logo} style={s.logo} />
            <Text style={s.company}>{m.companyName}</Text>
          </View>
          <Text style={s.meta}>
            Proposal {m.reference}
            {'\n'}
            {m.issuedOn} · valid until {m.validUntil}
          </Text>
        </View>

        <Text style={s.prepared}>Prepared for {m.customer.name}</Text>
        <Text style={s.title}>{m.title}</Text>
        {m.intro ? <Text style={s.intro}>{m.intro}</Text> : null}

        <View style={s.options}>
          {m.options.map((o) => (
            <OptionCard key={o.id} o={o} />
          ))}
        </View>

        {m.options.length ? <LineTable o={m.options.find((o) => o.recommended) ?? m.options[0]!} /> : null}

        {m.programme ? <OfferPdf o={m.programme} /> : null}

        {m.roi ? (
          <View style={s.section} wrap={false}>
            <Text style={s.sectionTitle}>Your return</Text>
            <View style={s.figures}>
              <Figure value={m.roi.roiPct === null ? '—' : formatPercent(m.roi.roiPct, 0)} label="return on the service" />
              <Figure value={formatRand(m.roi.annualSaving)} label="expected saving a year" />
              <Figure value={m.roi.paybackMonth === null ? 'Beyond term' : `Month ${m.roi.paybackMonth}`} label="payback" />
            </View>
            <Text style={s.note}>
              Based on {formatRand(m.roi.annualTheftCost)} a year of current theft costs ({m.roi.lines.map((l) => l.label.toLowerCase()).join(', ')}) and an assumed {m.roi.reductionPct}% reduction. Over {formatMonths(m.roi.termMonths)} that is a net benefit of {formatRand(m.roi.netBenefit)}.
            </Text>
          </View>
        ) : null}

        {m.tco ? (
          <View style={s.section} wrap={false}>
            <Text style={s.sectionTitle}>Buy vs service over {m.tco.termMonths} months</Text>
            {(
              [
                ['Buy', m.tco.buyTotal, C.hardware],
                ['Service', m.tco.serviceTotal, C.accent],
              ] as const
            ).map(([label, v, colour]) => (
              <View key={label} style={{ flexDirection: 'row', alignItems: 'center', marginTop: 7 }}>
                <Text style={{ width: 48, fontSize: 8.5, color: C.label2 }}>{label}</Text>
                <View style={{ flex: 1, backgroundColor: '#FFFFFF', borderRadius: 3.5 }}>
                  <View style={[s.bar, { width: `${(v / Math.max(m.tco!.buyTotal, m.tco!.serviceTotal, 1)) * 100}%`, backgroundColor: colour }]} />
                </View>
                <Text style={{ width: 80, textAlign: 'right', fontSize: 8.5 }}>{formatRand(v)}</Text>
              </View>
            ))}
            <Text style={s.note}>The service includes {m.tco.serviceIncludes.map((i) => i.toLowerCase()).join(', ')}. Buying covers the devices and platform access only.</Text>
          </View>
        ) : null}

        <View style={s.terms} wrap={false}>
          <Text style={s.sectionTitle}>Key terms</Text>
          {m.keyTerms.map((t) => (
            <Text key={t} style={s.term}>
              {t}
            </Text>
          ))}
        </View>

        <View style={s.footer} fixed>
          <Text>
            {m.companyName} · {m.reference}
          </Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

function OptionCard({ o }: { o: ProposalOption }) {
  const head =
    o.monthly && o.headlineUnitMonthly !== null
      ? [formatRand(o.headlineUnitMonthly, o.headlineUnitMonthly % 1 ? 2 : 0), ' / unit / month']
      : o.monthly
        ? [formatRand(o.monthly.excl), ' / month']
        : [formatRand(o.upfront.excl), ' once off'];
  return (
    <View style={o.recommended ? [s.card, s.cardRec] : s.card} wrap={false}>
      <Text style={o.recommended ? [s.cardName, s.cardNameRec] : s.cardName}>
        {o.name}
        {o.recommended ? ' · recommended' : ''}
      </Text>
      <Text style={s.headline}>
        {head[0]}
        <Text style={s.unit}>{head[1]}</Text>
      </Text>
      {o.monthly ? <Row label={`Monthly, ${o.units} units`} value={`${formatRand(o.monthly.excl)}\n${formatRand(o.monthly.incl)} incl. VAT`} /> : null}
      {o.upfront.excl > 0 ? <Row label={o.monthly ? 'Once-off, on delivery' : 'Price'} value={`${formatRand(o.upfront.excl)}\n${formatRand(o.upfront.incl)} incl. VAT`} /> : null}
      {o.platformFeeAnnualPerUnit ? <Row label="Platform access" value={`${formatRand(o.platformFeeAnnualPerUnit)} / unit / yr`} /> : null}
      {o.escalationPct ? <Row label="Annual increase" value={`${o.escalationPct}%`} /> : null}
      {o.schedule ? <Text style={[s.rowLabel, { marginTop: 4 }]}>{o.schedule}</Text> : null}
      <Text style={s.total}>
        Total over {o.termMonths} months: <Text style={{ color: C.label }}>{formatRand(o.totalOverTerm.excl)}</Text> excl. VAT
      </Text>
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.row}>
      <Text style={s.rowLabel}>{label}</Text>
      <Text style={s.rowValue}>{value}</Text>
    </View>
  );
}

function Figure({ value, label }: { value: string; label: string }) {
  return (
    <View style={s.figure}>
      <Text style={s.figureValue}>{value}</Text>
      <Text style={s.figureLabel}>{label}</Text>
    </View>
  );
}

function LineTable({ o }: { o: ProposalOption }) {
  const monthly = o.lines.some((l) => l.unitMonthly !== null);
  const price = o.lines.some((l) => l.unitPrice !== null);
  const annual = o.lines.some((l) => l.unitAnnual != null);
  return (
    <View style={s.table} wrap={false}>
      <Text style={[s.sectionTitle, { marginBottom: 6 }]}>What’s included — {o.name}</Text>
      <View style={s.th}>
        <Text style={{ flex: 3, fontSize: 8, color: C.label2 }}>Item</Text>
        <Text style={{ flex: 1, fontSize: 8, color: C.label2, textAlign: 'right' }}>Quantity</Text>
        {price ? <Text style={{ flex: 1.3, fontSize: 8, color: C.label2, textAlign: 'right' }}>Unit price</Text> : null}
        {monthly ? <Text style={{ flex: 1.3, fontSize: 8, color: C.label2, textAlign: 'right' }}>Per unit / month</Text> : null}
        {annual ? <Text style={{ flex: 1.3, fontSize: 8, color: C.label2, textAlign: 'right' }}>Per unit / year</Text> : null}
      </View>
      {o.lines.map((l, i) => (
        <View key={i} style={s.td}>
          <Text style={{ flex: 3, fontSize: 9 }}>{l.description}</Text>
          <Text style={{ flex: 1, fontSize: 9, textAlign: 'right' }}>{formatNumber(l.quantity)}</Text>
          {price ? <Text style={{ flex: 1.3, fontSize: 9, textAlign: 'right' }}>{l.unitPrice === null ? '—' : formatRand(l.unitPrice, 2)}</Text> : null}
          {monthly ? <Text style={{ flex: 1.3, fontSize: 9, textAlign: 'right' }}>{l.unitMonthly === null ? '—' : formatRand(l.unitMonthly, 2)}</Text> : null}
          {annual ? <Text style={{ flex: 1.3, fontSize: 9, textAlign: 'right' }}>{l.unitAnnual == null ? '—' : formatRand(l.unitAnnual, 2)}</Text> : null}
        </View>
      ))}
    </View>
  );
}

function OfferPdf({ o }: { o: ProgrammeOffer }) {
  const groups = [...new Set(o.lines.map((l) => l.group))];
  const units = o.rollout.reduce((t, r) => t + r.units, 0);
  const head = { fontSize: 8, color: C.label2 };
  return (
    <View>
      <View style={s.section} wrap={false}>
        <View style={[s.figures, { marginTop: 0 }]}>
          <Figure value={formatRand(o.totalValue)} label={`indicative value over ${o.horizonMonths} months, excl. VAT`} />
          <Figure value={formatRand(o.firstYearValue)} label="invoiced in the first 12 months" />
          {units > 0 ? <Figure value={formatNumber(units)} label={`${o.unitLabel} in the rollout`} /> : null}
        </View>
      </View>
      {groups.map((g) => (
        <View key={g} style={s.table}>
          <Text style={[s.sectionTitle, { marginBottom: 6 }]}>{OFFER_GROUP_LABEL[g]}</Text>
          <View style={s.th}>
            <Text style={[head, { flex: 2.6 }]}>Item</Text>
            <Text style={[head, { flex: 1.3, textAlign: 'right' }]}>Price</Text>
            <Text style={[head, { flex: 0.9, textAlign: 'right' }]}>Quantity</Text>
            <Text style={[head, { flex: 2.6, paddingLeft: 10 }]}>Terms</Text>
          </View>
          {o.lines
            .filter((l) => l.group === g)
            .map((l) => (
              <View key={l.key} style={s.td} wrap={false}>
                <Text style={{ flex: 2.6, fontSize: 9 }}>{l.label}</Text>
                <Text style={{ flex: 1.3, fontSize: 9, textAlign: 'right' }}>
                  {formatRand(l.price, l.price % 1 ? 2 : 0)}
                  {'\n'}
                  <Text style={{ fontSize: 7.5, color: C.label2 }}>{l.basis}</Text>
                </Text>
                <Text style={{ flex: 0.9, fontSize: 9, textAlign: 'right' }}>{describeQuantity(l.quantity)}</Text>
                <Text style={{ flex: 2.6, fontSize: 8, color: C.label2, paddingLeft: 10 }}>{l.terms}</Text>
              </View>
            ))}
        </View>
      ))}
      {o.rollout.length || o.milestones.length ? (
        <View style={{ flexDirection: 'row', marginTop: 14 }} wrap={false}>
          {o.rollout.length ? (
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={[s.sectionTitle, { marginBottom: 4 }]}>Rollout</Text>
              {o.rollout.map((r, i) => (
                <Text key={i} style={s.term}>
                  {r.fromMonth === r.toMonth ? `Month ${r.fromMonth}` : `Months ${r.fromMonth}–${r.toMonth}`} · {r.label}
                  {r.units ? ` · ${formatNumber(r.units)} ${o.unitLabel}` : ''}
                </Text>
              ))}
            </View>
          ) : null}
          {o.milestones.length ? (
            <View style={{ flex: 1 }}>
              <Text style={[s.sectionTitle, { marginBottom: 4 }]}>Milestones</Text>
              {o.milestones.map((m, i) => (
                <Text key={i} style={s.term}>
                  Month {m.month} · {m.label}
                </Text>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
