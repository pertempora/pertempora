/**
 * Restated earnings (fictional company): quarterly revenue in euros, a fourth
 * quarter first estimated and then reported, a second quarter found wrong and
 * corrected the next spring, a subsidiary reporting in dollars, and a customer
 * credit rating carried over to a new rating scale.
 *
 * Note on words: what accountants call restating earnings (fixing an error) is
 * a correction here. pertempora's "restatement" is re-expressing the same claim
 * under a later definition, which is what the rating scale change is.
 */
import {
  aggregate, calendar, excludedRecords, interval, knownAt, point, seriesOf,
  type Dataset, type ObservationRecord, type TemporalRecord, type TypeDefinition,
} from '../../implementations/typescript/src/index.ts';
import { classify, describe, ofType, type Example } from '../example.ts';

const ns = 'org.example.ledger';
const v = '1.0.0';
const t = (name: string, version = v) => ({ id: `${ns}.${name}`, version });
const day = calendar;
const finance = { assertedBy: 'fernhill-finance' };

const revenueSemantics = { valueKinds: ['money' as const], unit: 'EUR', seriesType: 'delta' as const, subject: { types: [`${ns}.company`] } };
const definitions: TypeDefinition[] = [
  { id: `${ns}.company`, version: v, kind: 'entity' },
  // Revenue earned over a period: a delta series in euros.
  { id: `${ns}.revenue`, version: v, kind: 'observation', semantics: revenueSemantics },
  {
    id: `${ns}.credit-rating`, version: v, kind: 'observation',
    semantics: { valueKinds: ['category'], seriesType: 'state', concurrentMax: 1, categories: { closed: true, codes: { hi: {}, med: {}, lo: {}, watch: {} } }, subject: { types: [`${ns}.company`] } },
  },
  {
    // The new scale spells the codes out and drops "watch", which is now a separate flag.
    id: `${ns}.credit-rating`, version: '2.0.0', kind: 'observation',
    semantics: { valueKinds: ['category'], seriesType: 'state', concurrentMax: 1, categories: { closed: true, codes: { high: {}, medium: {}, low: {} } }, subject: { types: [`${ns}.company`] } },
    revises: { version: '1.0.0', codes: { hi: 'high', med: 'medium', lo: 'low', watch: null } },
  },
];

const eur = (value: string) => ({ kind: 'money' as const, value, currency: 'EUR' });
const quarter = (q: 1 | 2 | 3 | 4) => interval(day(`2025-${String(q * 3 - 2).padStart(2, '0')}-01`), day(q === 4 ? '2026-01-01' : `2025-${String(q * 3 + 1).padStart(2, '0')}-01`));
const revenue = (id: string, q: 1 | 2 | 3 | 4, value: string, recorded: string, extra: Partial<ObservationRecord> = {}) =>
  describe('fernhill', t('revenue'), eur(value), { id, time: quarter(q), provenance: finance, recordedAt: day(recorded), ...extra });
const rating = (id: string, version: string, code: string, extra: Partial<ObservationRecord> = {}) =>
  describe('harbour', t('credit-rating', version), { kind: 'category', value: code }, {
    id, time: interval(day('2024-07-01'), { kind: 'unknown', includes: day('2026-03-31') }), provenance: finance, ...extra,
  });

const records: TemporalRecord[] = [
  { id: 'fernhill', kind: 'entity', basis: 'reported', label: 'Fernhill Tools' },
  classify('fernhill', t('company')),
  { id: 'harbour', kind: 'entity', basis: 'reported', label: 'Harbour & Co (a customer)' },
  classify('harbour', t('company')),

  revenue('rev-2025-q1', 1, '1200000.00', '2025-04-20'),
  revenue('rev-2025-q2', 2, '1350000.00', '2025-07-20'),
  revenue('rev-2025-q3', 3, '1280000.00', '2025-10-20'),
  // Q4: an estimate at year end, then the reported figure. Different bases, both kept.
  revenue('rev-2025-q4-estimate', 4, '1400000.00', '2026-01-10', { basis: 'estimated', provenance: { ...finance, method: 'management estimate from December orders' } }),
  revenue('rev-2025-q4', 4, '1460000.00', '2026-02-20'),
  // An audit finds Q2 double-counted a shipment. The company corrects its own figure.
  revenue('rev-2025-q2-corrected', 2, '1310000.00', '2026-03-30', { lineage: [{ recordId: 'rev-2025-q2', relation: 'corrects' }] }),

  rating('harbour-rating', '1.0.0', 'hi'),
  // The same claim re-expressed under the new scale, not a change of opinion.
  rating('harbour-rating-v2', '2.0.0', 'high', { lineage: [{ recordId: 'harbour-rating', relation: 'restates' }] }),
];

/** Reported revenue the company still asserts: no estimates, nothing it has corrected or restated. */
const reportedRevenue = (d: Dataset) => {
  const excluded = excludedRecords(d.records);
  return ofType(d, 'observation', `${ns}.revenue`).filter(o => o.basis === 'reported' && !excluded.has(o.id));
};
const amount = (o: TemporalRecord) => (o as ObservationRecord).value.kind === 'money' ? ((o as ObservationRecord).value as { value: string }).value : '?';

export const example: Example = {
  name: 'restated-earnings',
  summary: 'Quarterly revenue with an estimate, a corrected quarter, a dollar figure that cannot be added to euros, and a rating carried over to a new scale.',
  definitions,
  records,
  invalid: [
    {
      description: 'a subsidiary\'s revenue in dollars under a euro revenue type',
      code: 'incompatible-currency',
      records: [revenue('rev-2025-q3', 3, '1400000.00', '2025-10-20', { value: { kind: 'money', value: '1400000.00', currency: 'USD' } })],
    },
    {
      description: 'a restatement that changes the rating (hi re-expressed as medium)',
      code: 'restatement-mismatch',
      records: [rating('harbour-rating-v2', '2.0.0', 'medium', { lineage: [{ recordId: 'harbour-rating', relation: 'restates' }] })],
    },
    {
      description: 'restating a "watch" rating, which the new scale does not carry',
      code: 'restatement-loss', severity: 'warning',
      records: [rating('harbour-rating', '1.0.0', 'watch'), rating('harbour-rating-v2', '2.0.0', 'low', { lineage: [{ recordId: 'harbour-rating', relation: 'restates' }] })],
    },
  ],
  queries: [
    {
      question: 'What was Q2 2025 revenue, as on record in August 2025 and in April 2026?',
      run: d => Object.fromEntries(['2025-08-01', '2026-04-01'].map(date => [date, ofType(d, 'observation', `${ns}.revenue`)
        .filter(o => o.basis === 'reported' && o.id.startsWith('rev-2025-q2') && knownAt(o, day(date), d.records).result === 'definite').map(amount)])),
      expected: { '2025-08-01': ['1350000.00'], '2026-04-01': ['1310000.00'] },
    },
    {
      question: 'Q4 2025: the estimate and the reported figure',
      run: d => Object.fromEntries(ofType(d, 'observation', `${ns}.revenue`).filter(o => o.id.startsWith('rev-2025-q4')).map(o => [o.basis, amount(o)])),
      expected: { estimated: '1400000.00', reported: '1460000.00' },
    },
    {
      question: 'Total reported revenue for 2025, from the figures the company still asserts',
      run: d => {
        const total = aggregate(seriesOf(reportedRevenue(d), revenueSemantics), 'sum', { window: interval(day('2025-01-01'), day('2026-01-01')) });
        return { value: total.value, derived: total.derived, inputs: total.derivation.inputs };
      },
      expected: {
        value: eur('5250000.00'), derived: true,
        inputs: ['rev-2025-q1', 'rev-2025-q3', 'rev-2025-q4', 'rev-2025-q2-corrected'],
      },
    },
    {
      question: 'What is Harbour & Co\'s rating now, and under which version of the scale?',
      run: d => {
        const excluded = excludedRecords(d.records);
        return ofType(d, 'observation', `${ns}.credit-rating`).filter(o => !excluded.has(o.id)).map(o => `${(o.value as { value: string }).value} (v${o.type.version})`);
      },
      expected: ['high (v2.0.0)'],
    },
  ],
  gaps: [
    {
      need: 'An estimate and the later reported figure for the same quarter',
      handling: 'direct',
      how: 'basis "estimated" and basis "reported", both kept. They are not compared as concurrent states, because basis is part of what a series compares.',
      addressedBy: 'SPEC.md §6.5, §10.5',
    },
    {
      need: 'A past quarter corrected, with what was on record before',
      handling: 'direct',
      how: 'A same-party correction recorded in 2026; knownAt gives the original figure for earlier dates and the corrected one after.',
      addressedBy: 'SPEC.md §12.2, §12.4',
    },
    {
      need: 'Euros and dollars never added together',
      handling: 'direct',
      how: 'The revenue type\'s unit is its currency; a dollar amount under it is an error. Conversion would need an attributed, dated exchange rate, which the core never applies.',
      addressedBy: 'SPEC.md §9.5, §13.5',
    },
    {
      need: 'Annual revenue as the sum of quarters, kept apart from the reported figures',
      handling: 'direct',
      how: 'A delta series summed over the year; the result is marked derived and lists its inputs. The caller chooses which records go in (here: reported, not excluded).',
      addressedBy: 'SPEC.md §10.1, §10.3, §14.6',
    },
    {
      need: 'A rating scale that changes its codes',
      handling: 'direct',
      how: 'Version 2.0.0 of the rating type declares how it revises 1.0.0 (hi → high, watch dropped). The old rating is restated under it, by the same party, without saying it was wrong. A value the new scale cannot carry is reported as lost.',
      addressedBy: 'SPEC.md §13.9, §13.10',
    },
    {
      need: 'Fiscal periods ("Q4 FY2025")',
      handling: 'workaround',
      how: 'Quarters are written as explicit calendar intervals. A fiscal calendar that starts in another month would be the same, but its names are application data.',
      addressedBy: 'Not specified (SPEC.md §21): calendars other than iso8601 and dating conventions',
    },
  ],
};
