/**
 * Asset lifecycle: one pump from commissioning to resale. Ownership changes
 * hands; a warranty is contractual, not reported; maintenance is planned and
 * then done (or not); operating state is a step series; the run-hours meter is
 * a counter that was replaced at an overhaul. All data is synthetic.
 */
import {
  EXISTENCE, SemanticError, aggregate, appliesAt, calendar, counterResets, holdsAt, interval, involvementAt, point, quantity, seriesOf, unknownBoundary, valueAt,
  type Dataset, type ObservationRecord, type OccurrenceRecord, type RelationshipRecord, type TemporalRecord, type TypeDefinition,
} from '../../implementations/typescript/src/index.ts';
import { byId, classify, describe, ofType, type Example } from '../example.ts';

const ns = 'org.example.assets';
const v = '1.0.0';
const t = (name: string) => ({ id: `${ns}.${name}`, version: v });

const runHoursSemantics = { valueKinds: ['quantity' as const], unit: 'h', seriesType: 'cumulative' as const, interpolation: 'linear' as const };
const stateSemantics = { valueKinds: ['category' as const], seriesType: 'state' as const, interpolation: 'step' as const };

const definitions: TypeDefinition[] = [
  { id: `${ns}.asset`, version: v, kind: 'entity' },
  { id: `${ns}.party`, version: v, kind: 'entity' },
  { id: `${ns}.serial`, version: v, kind: 'observation', semantics: { valueKinds: ['text'], seriesType: 'state', subject: { types: [`${ns}.asset`] } } },
  {
    id: `${ns}.ownership`, version: v, kind: 'relationship', directionality: 'directed',
    roles: [
      { id: 'asset', cardinality: { min: 1, max: 1 }, types: [`${ns}.asset`], participantValidity: 'forbidden' },
      { id: 'owner', concurrentMax: 1, types: [`${ns}.party`], participantValidity: 'required' },
    ],
    temporal: { validity: 'required', participantsWithinValidity: true },
  },
  {
    id: `${ns}.warranty`, version: v, kind: 'relationship', directionality: 'directed',
    roles: [{ id: 'asset', cardinality: { min: 1, max: 1 } }, { id: 'warrantor', cardinality: { min: 1, max: 1 } }],
    temporal: { validity: 'required', maxValidityExtents: 1 },
  },
  {
    // What a warranty covers, for as long as it is in force.
    id: `${ns}.cover`, version: v, kind: 'observation',
    semantics: {
      valueKinds: ['category'], seriesType: 'state', categories: { closed: true, codes: { parts: {}, 'parts-and-labour': {} } },
      subject: { recordKinds: ['relationship'], types: [`${ns}.warranty`] },
    },
  },
  {
    id: `${ns}.maintenance`, version: v, kind: 'occurrence',
    roles: [{ id: 'asset', cardinality: { min: 1, max: 1 } }, { id: 'technician', cardinality: { max: 1 } }],
  },
  {
    id: `${ns}.work`, version: v, kind: 'observation',
    semantics: { valueKinds: ['category'], seriesType: 'state', subject: { recordKinds: ['occurrence'], types: [`${ns}.maintenance`] } },
  },
  {
    // Not a series: one amount per piece of work.
    id: `${ns}.cost`, version: v, kind: 'observation',
    semantics: { valueKinds: ['money'], subject: { recordKinds: ['occurrence'], types: [`${ns}.maintenance`] } },
  },
  { id: `${ns}.run-hours`, version: v, kind: 'observation', semantics: runHoursSemantics },
  { id: `${ns}.operating-state`, version: v, kind: 'observation', semantics: stateSemantics },
];

const work = (value: string) => ({ kind: 'category' as const, value });
const hours = (date: string, value: string): ObservationRecord => ({
  id: `hours-${date}`, kind: 'observation', type: t('run-hours'), basis: 'reported', subjectId: 'pump', time: point(date), value: quantity(value, 'h'),
});
const state = (date: string, value: string): ObservationRecord => ({
  id: `state-${date}`, kind: 'observation', type: t('operating-state'), basis: 'reported', subjectId: 'pump', time: point(date), value: work(value),
});

const records: TemporalRecord[] = [
  { id: 'pump', kind: 'entity', basis: 'reported', label: 'Pump P-7' },
  classify('pump', t('asset')),
  // Built in February 2019 and still in service at the last inspection: the serial holds for as long as the pump exists.
  {
    id: 'pump.existence', kind: 'observation', type: { ...EXISTENCE }, basis: 'reported', subjectId: 'pump',
    time: interval('2019-02', { kind: 'unknown', includes: calendar('2025-10-01') }), value: { kind: 'category', value: 'lifecycle' },
  },
  describe('pump', t('serial'), { kind: 'text', value: 'SN-40417' }),
  { id: 'waterco', kind: 'entity', basis: 'reported', label: 'WaterCo' },
  { id: 'refurb', kind: 'entity', basis: 'reported', label: 'Refurb Ltd' },
  { id: 'maker', kind: 'entity', basis: 'reported', label: 'PumpMaker' },
  ...['waterco', 'refurb', 'maker'].map(id => classify(id, t('party'))),
  {
    id: 'pump-ownership', kind: 'relationship', type: t('ownership'), basis: 'reported',
    validity: [interval('2019-03-01', unknownBoundary)],
    participants: [
      { recordId: 'pump', role: 'asset' },
      { recordId: 'waterco', role: 'owner', validity: [interval('2019-03-01', '2025-09-15')] },
      { recordId: 'refurb', role: 'owner', validity: [interval('2025-09-15', unknownBoundary)] },
    ],
  },
  {
    id: 'warranty', kind: 'relationship', type: t('warranty'), basis: 'contractual',
    participants: [{ recordId: 'pump', role: 'asset' }, { recordId: 'maker', role: 'warrantor' }],
    validity: [interval('2019-03-01', '2024-03-01')],
  },
  describe('warranty', t('cover'), work('parts'), { basis: 'contractual' }),
  {
    id: 'overhaul-plan', kind: 'occurrence', type: t('maintenance'), basis: 'planned', time: point('2023-04'),
    participants: [{ recordId: 'pump', role: 'asset' }],
  },
  // Part of the plan, so planned too.
  describe('overhaul-plan', t('work'), work('overhaul'), { basis: 'planned' }),
  {
    id: 'overhaul', kind: 'occurrence', type: t('maintenance'), basis: 'reported', time: point('2023-05-17'),
    participants: [{ recordId: 'pump', role: 'asset' }],
    lineage: [{ recordId: 'overhaul-plan', relation: 'fulfils' }],
  },
  describe('overhaul', t('work'), work('overhaul')),
  describe('overhaul', t('cost'), { kind: 'money', value: '4180.00', currency: 'EUR' }),
  {
    id: 'inspection-plan', kind: 'occurrence', type: t('maintenance'), basis: 'planned', time: point('2025-03'),
    participants: [{ recordId: 'pump', role: 'asset' }],
  },
  describe('inspection-plan', t('work'), work('inspection'), { basis: 'planned' }),
  hours('2022-01-01', '18950'),
  hours('2023-01-01', '23310'),
  // The meter was replaced at the overhaul and restarted from zero.
  hours('2024-01-01', '2840'),
  hours('2025-01-01', '7410'),
  state('2019-03-01', 'in-service'),
  state('2023-05-10', 'out-of-service'),
  state('2023-05-20', 'in-service'),
  state('2025-08-01', 'standby'),
];

const ownership = (d: Dataset) => byId(d, 'pump-ownership') as RelationshipRecord;
const runHours = (d: Dataset) => seriesOf(ofType(d, 'observation', `${ns}.run-hours`), runHoursSemantics);

export const example: Example = {
  name: 'asset-lifecycle',
  summary: 'A pump\'s owners, contractual warranty, planned versus performed maintenance, a state series and a run-hours counter with a reset.',
  definitions,
  records,
  expectedWarnings: ['pump-ownership possibly-outside-validity', 'pump-ownership possibly-outside-validity'],
  invalid: [{
    description: 'two owners at once',
    code: 'concurrent-cardinality',
    records: [{
      ...(records.find(r => r.id === 'pump-ownership') as RelationshipRecord),
      participants: [...(records.find(r => r.id === 'pump-ownership') as RelationshipRecord).participants,
        { recordId: 'maker', role: 'owner', validity: [interval('2024-01-01', '2024-06-01')] }],
    }],
  }],
  queries: [
    {
      question: 'Who owned the pump on 2024-06-01, and in 2026?',
      run: d => Object.fromEntries(['2024-06-01', '2026'].map(day => [day, Object.fromEntries(['waterco', 'refurb'].map(id => [id, involvementAt(ownership(d), id, calendar(day))]))])),
      // Refurb's ownership has no recorded end: possibly still theirs, not definitely.
      expected: { '2024-06-01': { waterco: 'definite', refurb: 'impossible' }, 2026: { waterco: 'impossible', refurb: 'possible' } },
    },
    {
      question: 'Was the pump under warranty at the 2023 overhaul, and at the 2025 inspection date?',
      run: d => {
        const warranty = byId(d, 'warranty') as RelationshipRecord;
        const time = (id: string) => { const o = byId(d, id) as OccurrenceRecord; if (o.time.kind !== 'point') throw new Error('shape'); return o.time.position; };
        const cover = ofType(d, 'observation', `${ns}.cover`).find(o => o.subjectId === 'warranty')!;
        return {
          basis: warranty.basis, overhaul: holdsAt(warranty.validity, time('overhaul')), inspection: holdsAt(warranty.validity, time('inspection-plan')),
          // The cover applies whenever the warranty holds: read through the warranty's validity.
          coverAtOverhaul: [(cover.value as { value: string }).value, appliesAt(cover, time('overhaul'), d.records).result],
        };
      },
      expected: { basis: 'contractual', overhaul: 'definite', inspection: 'impossible', coverAtOverhaul: ['parts', 'definite'] },
    },
    {
      question: 'Which planned maintenance was carried out, and which has no record of being done?',
      run: d => {
        const all = ofType(d, 'occurrence', `${ns}.maintenance`);
        const fulfilled = new Set(all.flatMap(o => (o.lineage ?? []).filter(l => l.relation === 'fulfils').map(l => l.recordId)));
        return Object.fromEntries(all.filter(o => o.basis === 'planned').map(o => [o.id, fulfilled.has(o.id) ? 'fulfilled' : 'no record']));
      },
      expected: { 'overhaul-plan': 'fulfilled', 'inspection-plan': 'no record' },
    },
    {
      question: 'What work was planned or done, and at what cost?',
      run: d => Object.fromEntries(ofType(d, 'occurrence', `${ns}.maintenance`).map(o => {
        const about = (type: string) => ofType(d, 'observation', `${ns}.${type}`).filter(x => x.subjectId === o.id).map(x => x.value);
        return [o.id, { basis: o.basis, work: about('work').map(x => (x as { value: string }).value), cost: about('cost') }];
      })),
      expected: {
        'overhaul-plan': { basis: 'planned', work: ['overhaul'], cost: [] },
        overhaul: { basis: 'reported', work: ['overhaul'], cost: [{ kind: 'money', value: '4180.00', currency: 'EUR' }] },
        'inspection-plan': { basis: 'planned', work: ['inspection'], cost: [] },
      },
    },
    {
      question: 'Operating state on 2023-05-15 and on 2025-10-01?',
      run: d => Object.fromEntries(['2023-05-15', '2025-10-01'].map(day => {
        const r = valueAt(seriesOf(ofType(d, 'observation', `${ns}.operating-state`), stateSemantics), calendar(day));
        return [day, r.kind === 'interpolated' ? (r.result.value as { value: string }).value : r.kind];
      })),
      expected: { '2023-05-15': 'out-of-service', '2025-10-01': 'standby' },
    },
    {
      question: 'Run hours 2022–2025: refused until resets are acknowledged, then counted across the meter swap',
      run: d => {
        const series = runHours(d);
        let unacknowledged: string;
        try { aggregate(series, 'difference'); unacknowledged = 'computed'; } catch (e) { unacknowledged = (e as SemanticError).code; }
        const total = aggregate(series, 'difference', { onReset: 'restart' });
        return { resets: counterResets(series), unacknowledged, total: total.value, assumptions: total.derivation.assumptions };
      },
      // 23310 − 18950 = 4360; then a restart: 2840 counted from zero; then 7410 − 2840 = 4570. Total 11770 h.
      // (Hours run between the 2023-01-01 reading and the meter swap are not captured by either meter reading.)
      expected: {
        resets: ['hours-2024-01-01'], unacknowledged: 'counter-reset',
        total: { kind: 'quantity', value: '11770', unit: 'h' },
        assumptions: ['Counter restarted from zero at hours-2024-01-01'],
      },
    },
    {
      question: 'Meter reading on 2023-07-01, between a reading and a reset? (not interpolated)',
      run: d => valueAt(runHours(d), calendar('2023-07-01')).kind,
      expected: 'unknown',
    },
    {
      question: 'Meter reading on 2022-07-02, interpolated?',
      run: d => {
        const r = valueAt(runHours(d), calendar('2022-07-02'));
        return r.kind === 'interpolated' ? { value: r.result.value, operation: r.result.derivation.operation } : r.kind;
      },
      // 182 of 365 days from 18950 to 23310: 18950 + 4360 × 182/365 = 21124.027…
      expected: { value: { kind: 'quantity', value: '21124.027', unit: 'h' }, operation: 'interpolate.linear' },
    },
  ],
  gaps: [
    {
      need: '"Planned, then done" as a typed link',
      handling: 'direct',
      how: 'The core lineage relations "fulfils" and "cancels" link an outcome to its plan with defined meaning, and the plan keeps its planned basis. Deciding that a plan with no fulfilling record was not done remains application logic, by design.',
      addressedBy: 'SPEC.md §6.7, §7.8',
    },
    {
      need: 'Interpolation across a counter reset',
      handling: 'direct',
      how: 'A counter series never interpolates across a reset: valueAt between the old meter\'s last reading and the new meter\'s first returns unknown with a reason, not a value interpolated downward.',
      addressedBy: 'SPEC.md §10.1, §10.2',
    },
    {
      need: 'The current owner\'s period ends when the ownership record ends',
      handling: 'missing',
      how: 'Same as organizational-history: two independent unknown ends give expected possibly-outside-validity warnings (one per owner): the end of the ownership record is unknown, so even the closed WaterCo period may outlast it.',
      addressedBy: 'Open question (SPEC.md §21): involvement ending with the relationship',
    },
  ],
};
