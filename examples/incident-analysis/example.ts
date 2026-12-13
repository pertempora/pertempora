/**
 * Incident analysis: reconstructing a checkout degradation from a config
 * change, a changing service dependency, an error-rate series with a gap, and
 * customer reports in wall-clock time. Records are associated with the
 * incident; nothing here asserts causation.
 *
 * Times: 2026-11-03, 14:00–14:30 UTC (06:00–06:30 in Los Angeles, after the
 * 1 November DST change).
 */
import {
  SemanticError, aggregate, appliesDuring, between, bounded, compare, instant, interval, holdsAt, local, missing,
  point, quantity, seriesOf, valueAt, window,
  type Dataset, type ObservationRecord, type OccurrenceRecord, type RelationshipRecord, type TemporalRecord, type TypeDefinition,
} from '../../implementations/typescript/src/index.ts';
import { byId, classify, describe, ofType, type Example } from '../example.ts';

const ns = 'org.example.ops';
const v = '1.0.0';
const t = (name: string) => ({ id: `${ns}.${name}`, version: v });
/** Exact to the millisecond. `14:05:00Z` would denote some millisecond within that second, never equal to another such time. */
const at = (hhmm: string) => instant(`2026-11-03T${hhmm}:00.000Z`);

const errorRateSemantics = { valueKinds: ['quantity' as const], unit: '%', seriesType: 'gauge' as const, interpolation: 'none' as const };

const definitions: TypeDefinition[] = [
  { id: `${ns}.service`, version: v, kind: 'entity' },
  {
    id: `${ns}.depends-on`, version: v, kind: 'relationship', directionality: 'directed',
    roles: [{ id: 'dependent', cardinality: { min: 1, max: 1 } }, { id: 'dependency', cardinality: { min: 1, max: 1 } }],
    temporal: { validity: 'required', maxValidityExtents: 1 },
  },
  {
    id: `${ns}.change`, version: v, kind: 'occurrence',
    roles: [{ id: 'target', cardinality: { min: 1 } }],
    temporal: { extentKinds: ['point'] },
  },
  {
    // The change ticket: true for as long as the change is (an occurrence's time).
    id: `${ns}.ticket`, version: v, kind: 'observation',
    semantics: { valueKinds: ['text'], seriesType: 'state', subject: { recordKinds: ['occurrence'], types: [`${ns}.change`] } },
  },
  {
    id: `${ns}.degradation`, version: v, kind: 'occurrence',
    roles: [{ id: 'affected', cardinality: { min: 1 } }],
    temporal: { extentKinds: ['interval'] },
  },
  {
    // A customer's account: when they say it happened, in their words. Never a measurement.
    id: `${ns}.customer-report`, version: v, kind: 'occurrence',
    temporal: { extentKinds: ['window', 'point'] },
  },
  { id: `${ns}.error-rate`, version: v, kind: 'observation', semantics: errorRateSemantics },
  { id: `${ns}.monitor`, version: v, kind: 'source' },
  {
    // A typed association between an incident and other records. Says how they relate in time and in the
    // investigation; never that one caused the other.
    id: `${ns}.associated-with`, version: v, kind: 'relationship', directionality: 'directed',
    roles: [
      { id: 'incident', cardinality: { min: 1, max: 1 }, recordKinds: ['occurrence'] },
      { id: 'evidence', cardinality: { min: 1, max: 1 }, recordKinds: ['occurrence', 'observation'] },
    ],
    temporal: { validity: 'forbidden' },
  },
  {
    // How the evidence relates to the incident. A closed vocabulary: "caused" is not a code.
    id: `${ns}.association`, version: v, kind: 'observation',
    semantics: {
      valueKinds: ['category'], seriesType: 'state',
      categories: { closed: true, codes: { preceded: {}, 'observed-during': {}, 'reported-during': {} } },
      subject: { recordKinds: ['relationship'], types: [`${ns}.associated-with`] },
    },
  },
];

/** An association and how it holds: a relationship, and an observation about that relationship. */
function association(evidence: string, association: string): [RelationshipRecord, ObservationRecord] {
  const id = `degradation-${evidence}`;
  const provenance = { assertedBy: 'incident commander' };
  return [
    {
      id, kind: 'relationship', type: t('associated-with'), basis: 'reported', validity: [],
      participants: [{ recordId: 'degradation', role: 'incident' }, { recordId: evidence, role: 'evidence' }], provenance,
    },
    describe(id, t('association'), { kind: 'category', value: association }, { provenance }),
  ];
}

const errorRate = (time: string, value: ReturnType<typeof quantity> | ReturnType<typeof missing>): ObservationRecord => ({
  id: `api-errors-${time.replace(':', '')}`, kind: 'observation', type: t('error-rate'), basis: 'reported',
  subjectId: 'api', time: point(at(time)), value, seriesId: 'api-errors', provenance: { sourceIds: ['monitor'], method: 'measured' },
});

/** In effect at the last check (15:00Z); how much longer is unknown. */
const stillInEffectAt1500 = { kind: 'unknown' as const, includes: at('15:00') };

const records: TemporalRecord[] = [
  { id: 'monitor', kind: 'source', basis: 'reported', label: 'Metrics pipeline' },
  { id: 'api', kind: 'entity', basis: 'reported', label: 'checkout-api' },
  { id: 'db', kind: 'entity', basis: 'reported', label: 'orders-db' },
  { id: 'cache', kind: 'entity', basis: 'reported', label: 'orders-cache' },
  classify('monitor', t('monitor')),
  ...['api', 'db', 'cache'].map(id => classify(id, t('service'))),
  {
    id: 'api-on-db', kind: 'relationship', type: t('depends-on'), basis: 'reported',
    participants: [{ recordId: 'api', role: 'dependent' }, { recordId: 'db', role: 'dependency' }],
    validity: [interval(instant('2026-06-01T00:00:00Z'), at('14:05'))],
  },
  {
    id: 'api-on-cache', kind: 'relationship', type: t('depends-on'), basis: 'reported',
    participants: [{ recordId: 'api', role: 'dependent' }, { recordId: 'cache', role: 'dependency' }],
    validity: [interval(at('14:05'), stillInEffectAt1500)],
  },
  {
    id: 'config-change', kind: 'occurrence', type: t('change'), basis: 'reported', time: point(at('14:05')),
    label: 'Route order reads through cache', participants: [{ recordId: 'api', role: 'target' }],
  },
  describe('config-change', t('ticket'), { kind: 'text', value: 'CHG-1042' }),
  {
    id: 'degradation', kind: 'occurrence', type: t('degradation'), basis: 'reported',
    label: 'Checkout errors elevated',
    // Began between 14:05 and 14:10, ended between 14:20 and 14:25: the 5-minute scrape interval.
    time: interval(bounded(between(at('14:05'), at('14:10'))), bounded(between(at('14:20'), at('14:25')))),
    participants: [{ recordId: 'api', role: 'affected' }],
  },
  errorRate('14:00', quantity('0.2', '%')),
  errorRate('14:05', quantity('0.3', '%')),
  errorRate('14:10', quantity('12.5', '%')),
  errorRate('14:15', quantity('30.1', '%')),
  errorRate('14:20', missing('not-observed')),
  errorRate('14:25', quantity('1.1', '%')),
  {
    id: 'report-1', kind: 'occurrence', type: t('customer-report'), basis: 'reported',
    // "Around six, maybe half past" — no time zone given.
    time: window(local('2026-11-03T06:00'), local('2026-11-03T06:30')),
    expression: { text: 'Checkout failed around six, maybe half past.', language: 'en' },
    provenance: { method: 'reported', original: { value: 'around six, maybe half past' } },
  },
  {
    id: 'report-2', kind: 'occurrence', type: t('customer-report'), basis: 'reported',
    time: point(local('2026-11-03T06:15', 'America/Los_Angeles')),
    expression: { text: 'Payment page errored at 6:15 my time (LA).', language: 'en' },
  },
  ...association('config-change', 'preceded'),
  ...association('api-errors-1415', 'observed-during'),
  ...association('report-1', 'reported-during'),
  ...association('report-2', 'reported-during'),
];

const occurrence = (d: Dataset, id: string) => byId(d, id) as OccurrenceRecord;
const series = (d: Dataset) => seriesOf(ofType(d, 'observation', `${ns}.error-rate`), errorRateSemantics);
const la = { timeZone: 'America/Los_Angeles' };

export const example: Example = {
  name: 'incident-analysis',
  summary: 'A degradation reconstructed from a change, a changing dependency, a gauge series with a gap and wall-clock customer reports. Association, not causation.',
  definitions,
  records,
  invalid: [
    {
      description: 'a ticket recorded about the degradation instead of a change',
      code: 'subject-type',
      records: [describe('degradation', t('ticket'), { kind: 'text', value: 'CHG-1042' })],
    },
    {
      description: 'a ticket recorded about a service (not an occurrence at all)',
      code: 'subject-kind',
      records: [describe('cache', t('ticket'), { kind: 'text', value: 'CHG-1042' })],
    },
    {
      description: 'a service (an entity) given as evidence',
      code: 'record-kind',
      records: [{ ...association('report-1', 'reported-during')[0], participants: [{ recordId: 'degradation', role: 'incident' }, { recordId: 'cache', role: 'evidence' }] }],
    },
    {
      description: 'an association recorded as "caused" (not in the closed vocabulary)',
      code: 'category-code',
      records: [association('config-change', 'caused')[1]],
    },
  ],
  queries: [
    {
      question: 'Did the config change precede the start of the degradation?',
      run: d => {
        const change = occurrence(d, 'config-change').time;
        const degradation = occurrence(d, 'degradation').time;
        if (change.kind !== 'point' || degradation.kind !== 'interval' || degradation.start.kind !== 'bounded') throw new Error('shape');
        return compare(change.position, degradation.start.position);
      },
      // The degradation may have begun at the very moment of the change: "before" is only possible.
      expected: { before: 'possible', equal: 'possible', after: 'impossible' },
    },
    {
      question: 'What did checkout-api depend on at 14:03 and at 14:12?',
      run: d => Object.fromEntries(['14:03', '14:12'].map(time => [time, Object.fromEntries(ofType(d, 'relationship', `${ns}.depends-on`)
        .map((r: RelationshipRecord) => [r.participants.find(p => p.role === 'dependency')!.recordId, holdsAt(r.validity, at(time))]))])),
      expected: { '14:03': { db: 'definite', cache: 'impossible' }, '14:12': { db: 'impossible', cache: 'definite' } },
    },
    {
      question: 'Peak error rate between 14:00 and 14:30?',
      run: d => aggregate(series(d), 'maximum', { window: interval(at('14:00'), at('14:30')) }),
      expected: {
        derived: true, value: { kind: 'quantity', value: '30.1', unit: '%' },
        derivation: {
          operation: 'aggregate.maximum',
          inputs: ['api-errors-1400', 'api-errors-1405', 'api-errors-1410', 'api-errors-1415', 'api-errors-1425'],
          assumptions: ['1 missing value(s) were excluded, not treated as zero'],
        },
      },
    },
    {
      question: 'Total error rate over the incident? (refused: a gauge cannot be summed)',
      run: d => { try { aggregate(series(d), 'sum'); return 'computed'; } catch (e) { return (e as SemanticError).code; } },
      expected: 'aggregation-not-meaningful',
    },
    {
      question: 'Error rate at 14:12 and at 14:20?',
      run: d => ({ '14:12': valueAt(series(d), at('14:12')).kind, '14:20': (() => {
        const r = valueAt(series(d), at('14:20'));
        return r.kind === 'observed' ? r.observations.map(o => o.value.kind) : r.kind;
      })() }),
      // Not interpolated: sampling is not continuity. At 14:20 the scrape ran but produced nothing.
      expected: { '14:12': 'unknown', '14:20': ['missing'] },
    },
    {
      question: 'Do the customer reports fall within the degradation? (with no zone, and with the reporter\'s zone)',
      run: d => {
        const degradation = occurrence(d, 'degradation').time;
        return Object.fromEntries(['report-1', 'report-2'].map(id => [id, {
          noZone: appliesDuring(occurrence(d, id), degradation, 'some', d.records).result,
          losAngeles: appliesDuring(occurrence(d, id), degradation, 'some', d.records, la).result,
        }]));
      },
      // Report 1 has no zone: a wall-clock time is never silently an instant, so it needs one from the caller.
      // In Los Angeles time its half-hour window may or may not fall in the degradation.
      // Report 2 recorded its own zone, so it resolves either way, to 14:15Z, inside the degradation's certain core.
      expected: { 'report-1': { noZone: 'indeterminate', losAngeles: 'possible' }, 'report-2': { noZone: 'definite', losAngeles: 'definite' } },
    },
    {
      question: 'What is associated with the degradation, and how? (association, not cause)',
      run: d => ofType(d, 'relationship', `${ns}.associated-with`)
        .filter(r => r.participants.some(p => p.role === 'incident' && p.recordId === 'degradation'))
        .map(r => {
          const how = ofType(d, 'observation', `${ns}.association`).find(o => o.subjectId === r.id)!.value;
          return `${r.participants.find(p => p.role === 'evidence')!.recordId} ${how.kind === 'category' ? how.value : '?'}`;
        }),
      expected: ['config-change preceded', 'api-errors-1415 observed-during', 'report-1 reported-during', 'report-2 reported-during'],
    },
  ],
  gaps: [
    {
      need: 'Machine timestamps as exact moments',
      handling: 'workaround',
      how: 'An instant\'s precision is its granule: "14:20:00Z" is some millisecond within that second, so two such timestamps are only possibly equal and a series lookup at 14:20:00Z is "possible". Exact machine times must be written with milliseconds (14:20:00.000Z). Correct under the model, but a trap for importers.',
      addressedBy: 'Import guidance, not a model change (SPEC.md §5.1)',
    },
    {
      need: '"Still in effect at the last check"',
      handling: 'direct',
      how: 'An unknown end that includes 15:00Z: definitely in effect through the last check, possibly after.',
      addressedBy: 'SPEC.md §5.4 (includes on unknown boundaries)',
    },
    {
      need: 'Typed associations ("observed during", "reported during") and a candidate-cause relation',
      handling: 'direct',
      how: 'An associated-with relationship whose roles accept occurrences and observations (recordKinds), with a validated association vocabulary. A service given as evidence is rejected (record-kind).',
      addressedBy: 'SPEC.md §7.5, §13.3',
    },
    {
      need: 'Every change carries a ticket; every association says how it holds',
      handling: 'workaround',
      how: 'The ticket and the association kind are observations about the change and the association, and nothing requires an observation to exist. By design, completeness is the application\'s concern: a runbook check lists changes with no ticket. What the core checks: a ticket is about a change (not the degradation, not a service), and an association kind comes from a closed vocabulary that has no "caused".',
      addressedBy: 'By design: completeness belongs to applications (SPEC.md §7.9, §13.3)',
    },
  ],
};
