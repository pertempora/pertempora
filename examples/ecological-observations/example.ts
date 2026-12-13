/**
 * Ecological observations: survey counts at a wetland site, where "not
 * surveyed" differs from "surveyed, none seen"; yearly first-arrival dates
 * known only to a window between visits; habitat condition as a state; and a
 * colony whose establishment is uncertain. All data is synthetic.
 */
import {
  SemanticError, aggregate, appliesDuring, between, bounded, calendar, interval, isExactObservedPosition, holdsAt, missing,
  point, seriesOf, valueAt, wholePeriod, window,
  type Dataset, type ObservationRecord, type OccurrenceRecord, type RelationshipRecord, type SpatialReference, type TemporalRecord, type TypeDefinition, type Value,
} from '../../implementations/typescript/src/index.ts';
import { byId, classify, describe, ofType, type Example } from '../example.ts';

const ns = 'org.example.ecology';
const v = '1.0.0';
const t = (name: string) => ({ id: `${ns}.${name}`, version: v });

const countSemantics = { valueKinds: ['integer' as const], seriesType: 'gauge' as const, interpolation: 'none' as const };
const habitatSemantics = { valueKinds: ['category' as const], seriesType: 'state' as const, interpolation: 'step' as const };

const definitions: TypeDefinition[] = [
  { id: `${ns}.taxon`, version: v, kind: 'entity' },
  { id: `${ns}.site`, version: v, kind: 'entity' },
  { id: `${ns}.scientific-name`, version: v, kind: 'observation', semantics: { valueKinds: ['text'], seriesType: 'state', subject: { types: [`${ns}.taxon`] } } },
  { id: `${ns}.boundary`, version: v, kind: 'observation', semantics: { valueKinds: ['geometry'], seriesType: 'state', subject: { types: [`${ns}.site`] } } },
  { id: `${ns}.survey-count`, version: v, kind: 'observation', semantics: countSemantics },
  { id: `${ns}.habitat-condition`, version: v, kind: 'observation', semantics: habitatSemantics },
  {
    id: `${ns}.first-arrival`, version: v, kind: 'occurrence',
    roles: [{ id: 'taxon', cardinality: { min: 1, max: 1 }, types: [`${ns}.taxon`] }, { id: 'site', cardinality: { min: 1, max: 1 }, types: [`${ns}.site`] }],
    temporal: { extentKinds: ['point', 'window'] },
  },
  {
    id: `${ns}.occupies`, version: v, kind: 'relationship', directionality: 'directed',
    roles: [{ id: 'taxon', cardinality: { min: 1, max: 1 }, types: [`${ns}.taxon`] }, { id: 'site', cardinality: { min: 1, max: 1 }, types: [`${ns}.site`] }],
    temporal: { validity: 'required' },
  },
  {
    // Counted nests: about the occupancy itself, a taxon at a site.
    id: `${ns}.colony-size`, version: v, kind: 'observation',
    semantics: { valueKinds: ['integer'], seriesType: 'gauge', interpolation: 'none', subject: { recordKinds: ['relationship'], types: [`${ns}.occupies`] } },
  },
];

const gps = (lon: number, lat: number): SpatialReference =>
  ({ kind: 'geometry', geometry: { type: 'Point', coordinates: [lon, lat] }, role: 'observed', uncertaintyMeters: 10, coordinateDecimals: 5 });
const siteCentroid: SpatialReference = { kind: 'geometry', geometry: { type: 'Point', coordinates: [-1.2003, 52.4011] }, role: 'centroid', coordinateDecimals: 4 };

const count = (date: string, value: Value, place: SpatialReference): ObservationRecord => ({
  id: `count-${date}`, kind: 'observation', type: t('survey-count'), basis: 'reported', subjectId: 'marsh',
  time: point(date), value, place, dimensions: { taxon: 'swift' }, seriesId: 'marsh-swifts',
});
const habitat = (date: string, state: string): ObservationRecord => ({
  id: `habitat-${date}`, kind: 'observation', type: t('habitat-condition'), basis: 'reported', subjectId: 'marsh',
  time: point(date), value: { kind: 'category', value: state, scheme: 'org.example.ecology.wetness' },
});
const arrival = (id: string, time: OccurrenceRecord['time']): OccurrenceRecord => ({
  id, kind: 'occurrence', type: t('first-arrival'), basis: 'reported', time,
  participants: [{ recordId: 'swift', role: 'taxon' }, { recordId: 'marsh', role: 'site' }],
});

const records: TemporalRecord[] = [
  { id: 'swift', kind: 'entity', basis: 'reported', label: 'Common swift' },
  classify('swift', t('taxon')),
  // A name for the taxon, not a state that holds at a time: its time is deliberately left unrecorded.
  describe('swift', t('scientific-name'), { kind: 'text', value: 'Apus apus', language: 'la' }),
  { id: 'marsh', kind: 'entity', basis: 'reported', label: 'North marsh' },
  classify('marsh', t('site')),
  // The survey plot as marked out before the first season, and unchanged at the last survey.
  describe('marsh', t('boundary'), {
    kind: 'geometry', value: {
      kind: 'geometry', role: 'boundary', coordinateDecimals: 4,
      geometry: { type: 'Polygon', coordinates: [[[-1.2050, 52.3990], [-1.1950, 52.3990], [-1.1950, 52.4030], [-1.2050, 52.4030], [-1.2050, 52.3990]]] },
    },
  }, { time: interval(calendar('2023-03-01'), { kind: 'unknown', includes: calendar('2025-04-30') }) }),
  count('2024-05-10', { kind: 'integer', value: '14' }, gps(-1.20112, 52.40087)),
  count('2024-06-10', { kind: 'integer', value: '22' }, gps(-1.19987, 52.40201)),
  // Survey cancelled for rain: not observed. Not zero.
  count('2024-07-10', missing('not-observed'), siteCentroid),
  // Surveyed, none seen: a real zero. Location given only as the site.
  count('2024-08-10', { kind: 'integer', value: '0' }, siteCentroid),
  habitat('2024-03-01', 'flooded'),
  habitat('2024-07-01', 'dry'),
  // Seen absent on one visit and present on the next: arrival is somewhere in between.
  arrival('arrival-2023', window('2023-04-28', '2023-05-03')),
  arrival('arrival-2024', window('2024-05-01', '2024-05-06')),
  arrival('arrival-2025', point('2025-04-30')),
  {
    id: 'colony', kind: 'relationship', type: t('occupies'), basis: 'reported',
    participants: [{ recordId: 'swift', role: 'taxon' }, { recordId: 'marsh', role: 'site' }],
    // Established some time 2019–2021 (first noticed 2021, absent from a 2018 survey).
    // Last confirmed at the August 2024 survey; how long it persists after that is unknown.
    validity: [interval(bounded(between('2019', '2021')), { kind: 'unknown', includes: calendar('2024-08-10') })],
  },
  describe('colony', t('colony-size'), { kind: 'integer', value: '22' }, { id: 'colony-size-2024-06-10', time: point('2024-06-10') }),
];

const counts = (d: Dataset) => seriesOf(ofType(d, 'observation', `${ns}.survey-count`), countSemantics);
const shown = (r: ReturnType<typeof valueAt>) => r.kind === 'observed' ? r.observations.map(o => o.value) : r.kind === 'interpolated' ? r.result.value : r.kind;

export const example: Example = {
  name: 'ecological-observations',
  summary: 'Survey counts with real zeros and missed surveys, arrival windows, a habitat state series and a colony of uncertain establishment.',
  definitions,
  records,
  invalid: [{
    description: 'a count recorded as a decimal',
    code: 'value-kind',
    records: [{ ...(records.find(r => r.id === 'count-2024-05-10') as ObservationRecord), value: { kind: 'decimal', value: '14.5' } }],
  }],
  queries: [
    {
      question: 'Mean swift count at the marsh in 2024?',
      run: d => aggregate(counts(d), 'mean', { window: wholePeriod('2024') }),
      expected: {
        derived: true, value: { kind: 'decimal', value: '12.000' },
        derivation: {
          operation: 'aggregate.mean', inputs: ['count-2024-05-10', 'count-2024-06-10', 'count-2024-08-10'],
          assumptions: ['1 missing value(s) were excluded, not treated as zero', 'Unweighted by time; rounded half away from zero to 3 decimal places'],
        },
      },
    },
    {
      question: 'Total swifts seen in 2024? (refused: summing repeated counts of a population double-counts)',
      run: d => { try { aggregate(counts(d), 'sum'); return 'computed'; } catch (e) { return (e as SemanticError).code; } },
      expected: 'aggregation-not-meaningful',
    },
    {
      question: 'Not surveyed versus surveyed and none seen; and a date between surveys',
      run: d => ({
        '2024-07-10': shown(valueAt(counts(d), calendar('2024-07-10'))),
        '2024-08-10': shown(valueAt(counts(d), calendar('2024-08-10'))),
        '2024-06-20': shown(valueAt(counts(d), calendar('2024-06-20'))),
      }),
      expected: {
        '2024-07-10': [{ kind: 'missing', reason: 'not-observed' }],
        '2024-08-10': [{ kind: 'integer', value: '0' }],
        '2024-06-20': 'unknown',
      },
    },
    {
      question: 'Habitat condition on 2024-05-15? (a state carries forward)',
      run: d => {
        const r = valueAt(seriesOf(ofType(d, 'observation', `${ns}.habitat-condition`), habitatSemantics), calendar('2024-05-15'));
        return r.kind === 'interpolated' ? { value: r.result.value, derived: r.result.derived, from: r.result.derivation.inputs } : r.kind;
      },
      expected: { value: { kind: 'category', value: 'flooded', scheme: 'org.example.ecology.wetness' }, derived: true, from: ['habitat-2024-03-01'] },
    },
    {
      question: 'Did the swifts arrive in April, each year?',
      run: d => Object.fromEntries(ofType(d, 'occurrence', `${ns}.first-arrival`).map(o => [o.id, appliesDuring(o, o.id.slice(-4) + '-04', 'some', d.records).result])),
      expected: { 'arrival-2023': 'possible', 'arrival-2024': 'impossible', 'arrival-2025': 'definite' },
    },
    {
      question: 'Was the colony present in 2020, and on 2023-06-01?',
      run: d => {
        const colony = ofType(d, 'relationship', `${ns}.occupies`)[0]!;
        return { 2020: holdsAt(colony.validity, calendar('2020')), '2023-06-01': holdsAt(colony.validity, calendar('2023-06-01')) };
      },
      expected: { 2020: 'possible', '2023-06-01': 'definite' },
    },
    {
      question: 'How large was the colony, and when was that counted?',
      run: d => ofType(d, 'observation', `${ns}.colony-size`).map(o => ({
        about: o.subjectId, value: o.value, colonyHeldThen: holdsAt((byId(d, o.subjectId) as RelationshipRecord).validity, calendar('2024-06-10')),
      })),
      // An observation about the occupancy relationship: the taxon-at-site pair, referentially checked.
      expected: [{ about: 'colony', value: { kind: 'integer', value: '22' }, colonyHeldThen: 'definite' }],
    },
    {
      question: 'Which counts can be mapped as exact observed positions?',
      run: d => ofType(d, 'observation', `${ns}.survey-count`).filter(o => o.place && isExactObservedPosition(o.place)).map(o => o.id),
      // GPS fixes yes; site centroids no.
      expected: ['count-2024-05-10', 'count-2024-06-10'],
    },
  ],
  gaps: [
    {
      need: 'A recurring event (spring arrival every year) as a pattern rather than separate records',
      handling: 'missing',
      how: 'One occurrence per year; "every spring" itself has no representation, and comparing years means parsing ids or attributes.',
      addressedBy: 'Not specified (SPEC.md §21): recurrence',
    },
    {
      need: 'An observation about a taxon at a site (two subjects)',
      handling: 'workaround',
      how: 'The colony size gets a checked answer: the observation is about the occupies relationship, which names both. Survey counts cannot use that, because a count of zero must not presuppose an occupancy, so their subject is the site and the taxon is a plain string in dimensions, which referential validation does not check.',
      addressedBy: 'Not specified (SPEC.md §21): typed references, including observations about more than one subject',
    },
    {
      need: '"Last confirmed" for the colony',
      handling: 'direct',
      how: 'An unknown end that includes the August 2024 survey: the colony definitely held through it, and only possibly after.',
      addressedBy: 'SPEC.md §5.4 (includes on unknown boundaries)',
    },
  ],
};
