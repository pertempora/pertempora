/**
 * Organizational history: reconstructing who held which responsibilities at a
 * past date, across an acquisition, a renamed company and overlapping roles.
 * A present-day org chart answers "who reports to whom"; this answers "who
 * reported to whom on 1 January 2017".
 */
import {
  appliesAt, between, bounded, calendar, holdsAt, interval, involvementAt, point,
  type Dataset, type Participant, type RelationshipRecord, type TemporalPosition, type TemporalRecord, type TypeDefinition,
} from '../../implementations/typescript/src/index.ts';
import { byId, classify, describe, ofType, type Example } from '../example.ts';

const ns = 'org.example.orgs';
const v = '1.0.0';
const t = (name: string) => ({ id: `${ns}.${name}`, version: v });

const definitions: TypeDefinition[] = [
  { id: `${ns}.person`, version: v, kind: 'entity' },
  { id: `${ns}.organization`, version: v, kind: 'entity' },
  { id: `${ns}.team`, version: v, kind: 'entity' },
  {
    // A name in use over a period: one value at a time.
    id: `${ns}.name`, version: v, kind: 'observation',
    semantics: { valueKinds: ['text'], seriesType: 'state', concurrentMax: 1, subject: { types: [`${ns}.organization`] } },
  },
  {
    id: `${ns}.team-membership`, version: v, kind: 'relationship', directionality: 'directed',
    roles: [
      { id: 'team', cardinality: { min: 1, max: 1 }, types: [`${ns}.team`], participantValidity: 'forbidden' },
      { id: 'lead', concurrentMax: 1, types: [`${ns}.person`], participantValidity: 'required' },
      { id: 'member', types: [`${ns}.person`], participantValidity: 'required' },
    ],
    temporal: { validity: 'required', participantsWithinValidity: true },
  },
  {
    id: `${ns}.reports-to`, version: v, kind: 'relationship', directionality: 'directed',
    roles: [
      { id: 'report', cardinality: { min: 1, max: 1 }, types: [`${ns}.person`] },
      { id: 'manager', cardinality: { min: 1, max: 1 }, types: [`${ns}.person`] },
    ],
    inverse: { labels: { en: 'manages' } },
    temporal: { validity: 'required' },
  },
  {
    // One employment that survives a change of employer (here, through an acquisition).
    id: `${ns}.employment`, version: v, kind: 'relationship', directionality: 'directed',
    roles: [
      { id: 'employee', cardinality: { min: 1, max: 1 }, types: [`${ns}.person`] },
      { id: 'employer', concurrentMax: 1, types: [`${ns}.organization`], participantValidity: 'required' },
    ],
    temporal: { validity: 'required', participantsWithinValidity: true },
  },
  {
    id: `${ns}.acquisition`, version: v, kind: 'occurrence',
    roles: [
      { id: 'acquirer', cardinality: { min: 1 }, types: [`${ns}.organization`] },
      { id: 'acquired', cardinality: { min: 1, max: 1 }, types: [`${ns}.organization`] },
      { id: 'successor', cardinality: { max: 1 }, types: [`${ns}.organization`] },
    ],
    temporal: { extentKinds: ['point'] },
  },
];

const text = (value: string) => ({ kind: 'text' as const, value });
/** An entity and what kind of thing it is. */
const entity = (id: string, label: string, type: string, extra: Partial<TemporalRecord> = {}): TemporalRecord[] =>
  [{ id, kind: 'entity', basis: 'reported', label, ...extra } as TemporalRecord, classify(id, t(type))];

const records: TemporalRecord[] = [
  ...entity('alice', 'Alice', 'person'), ...entity('bob', 'Bob', 'person'), ...entity('chen', 'Chen', 'person'),
  ...entity('acme', 'Acme', 'organization'),
  describe('acme', t('name'), text('Acme Widgets'), { id: 'acme.name.1', time: interval('2010-05-01', '2020-01-01') }),
  // Still the name in the 2025 annual report; whether it has changed since is unknown.
  describe('acme', t('name'), text('Acme'), { id: 'acme.name.2', time: interval('2020-01-01', { kind: 'unknown', includes: calendar('2025') }) }),
  ...entity('beta-inc', 'Beta Inc.', 'organization'),
  // Incorporated in March 2011 under this name, which it kept until the acquisition.
  describe('beta-inc', t('name'), text('Beta Inc.'), { time: interval('2011-03-01', '2019-04-01') }),
  ...entity('beta-division', 'Acme Beta division', 'organization', { lineage: [{ recordId: 'beta-inc', relation: 'succeeds' }] }),
  describe('beta-division', t('name'), text('Acme Beta'), { time: interval('2019-04-01', { kind: 'unknown', includes: calendar('2025-06-30') }) }),
  ...entity('platform', 'Platform team', 'team'),
  {
    id: 'platform-members', kind: 'relationship', type: t('team-membership'), basis: 'reported',
    validity: [interval('2015-03-01', '2024-01-01')],
    participants: [
      { recordId: 'platform', role: 'team' },
      { recordId: 'alice', role: 'lead', validity: [interval('2015-03-01', '2018-07-01')] },
      { recordId: 'bob', role: 'lead', validity: [interval('2018-07-01', '2024-01-01')] },
      { recordId: 'bob', role: 'member', validity: [interval('2016-01-01', '2018-07-01')] },
      // Joined some time in the summer of 2019; the month is all that is known.
      { recordId: 'chen', role: 'member', validity: [interval(bounded(between('2019-06', '2019-09')), '2021-06-01')] },
    ],
  },
  {
    id: 'bob-reports-to-alice', kind: 'relationship', type: t('reports-to'), basis: 'reported',
    participants: [{ recordId: 'bob', role: 'report' }, { recordId: 'alice', role: 'manager' }],
    validity: [interval('2016-01-01', '2018-07-01')],
  },
  {
    id: 'chen-reports-to-bob', kind: 'relationship', type: t('reports-to'), basis: 'reported',
    participants: [{ recordId: 'chen', role: 'report' }, { recordId: 'bob', role: 'manager' }],
    validity: [interval(bounded(between('2019-06', '2019-09')), '2021-06-01')],
  },
  {
    id: 'acquisition', kind: 'occurrence', type: t('acquisition'), basis: 'reported', time: point('2019-04-01'),
    participants: [{ recordId: 'acme', role: 'acquirer' }, { recordId: 'beta-inc', role: 'acquired' }, { recordId: 'beta-division', role: 'successor' }],
  },
  {
    id: 'chen-employment', kind: 'relationship', type: t('employment'), basis: 'reported',
    // On the June 2025 staff list; how long after that is unknown.
    validity: [interval('2017-02-01', { kind: 'unknown', includes: calendar('2025-06-30') })],
    participants: [
      { recordId: 'chen', role: 'employee' },
      { recordId: 'beta-inc', role: 'employer', validity: [interval('2017-02-01', '2019-04-01')] },
      { recordId: 'beta-division', role: 'employer', validity: [interval('2019-04-01', { kind: 'unknown', includes: calendar('2025-06-30') })] },
    ],
    relatedRecordIds: ['acquisition'],
  },
];

/** Participants in a role, as a record `involvementAt` can evaluate. */
const inRole = (r: RelationshipRecord, role: string) => ({ validity: r.validity, participants: r.participants.filter((p: Participant) => p.role === role) });

function holders(d: Dataset, relationship: string, role: string, at: TemporalPosition) {
  const r = byId(d, relationship) as RelationshipRecord;
  const ids = [...new Set(r.participants.filter(p => p.role === role).map(p => p.recordId))];
  return Object.fromEntries(ids.map(id => [id, involvementAt(inRole(r, role), id, at)]));
}

function nameAt(d: Dataset, organization: string, at: TemporalPosition) {
  const names = ofType(d, 'observation', `${ns}.name`).filter(o => o.subjectId === organization);
  return Object.fromEntries(names.map(o => [o.value.kind === 'text' ? o.value.value : '?', appliesAt(o, at, d.records).result]));
}

export const example: Example = {
  name: 'organizational-history',
  summary: 'Past org structures, a renamed company, an acquisition, and one employment that survives a change of employer.',
  definitions,
  records,
  expectedWarnings: ['chen-employment possibly-outside-validity'],
  invalid: [
    {
      description: 'two simultaneous team leads',
      code: 'concurrent-cardinality',
      records: [{
        ...(records.find(r => r.id === 'platform-members') as RelationshipRecord),
        participants: [
          ...(records.find(r => r.id === 'platform-members') as RelationshipRecord).participants,
          { recordId: 'chen', role: 'lead', validity: [interval('2020-01-01', '2020-06-01')] },
        ],
      }],
    },
    {
      description: 'a membership outside the team\'s existence',
      code: 'outside-validity',
      records: [{
        ...(records.find(r => r.id === 'platform-members') as RelationshipRecord),
        participants: [
          ...(records.find(r => r.id === 'platform-members') as RelationshipRecord).participants,
          { recordId: 'alice', role: 'member', validity: [interval('2025-01-01', '2025-06-01')] },
        ],
      }],
    },
  ],
  queries: [
    {
      question: 'Who led the Platform team on 2017-05-01, and on 2018-07-01?',
      run: d => ({ '2017-05-01': holders(d, 'platform-members', 'lead', calendar('2017-05-01')), '2018-07-01': holders(d, 'platform-members', 'lead', calendar('2018-07-01')) }),
      // Periods are half-open: the handover day belongs to Bob alone.
      expected: { '2017-05-01': { alice: 'definite', bob: 'impossible' }, '2018-07-01': { alice: 'impossible', bob: 'definite' } },
    },
    {
      question: 'Who reported to whom on 2017-01-01, and on 2019-07-15?',
      run: d => Object.fromEntries(['2017-01-01', '2019-07-15'].map(day => [day, ofType(d, 'relationship', `${ns}.reports-to`).map(r =>
        `${r.participants.find(p => p.role === 'report')!.recordId} → ${r.participants.find(p => p.role === 'manager')!.recordId}: ${holdsAt(r.validity, calendar(day))}`)])),
      expected: {
        '2017-01-01': ['bob → alice: definite', 'chen → bob: impossible'],
        '2019-07-15': ['bob → alice: impossible', 'chen → bob: possible'],
      },
    },
    {
      question: 'Who employed Chen in 2018 and in 2020? (one employment, two employers)',
      run: d => ({ 2018: holders(d, 'chen-employment', 'employer', calendar('2018')), 2020: holders(d, 'chen-employment', 'employer', calendar('2020')) }),
      expected: {
        2018: { 'beta-inc': 'definite', 'beta-division': 'impossible' },
        // The end is unknown but after the June 2025 staff list, so 2020 is inside the employment.
        2020: { 'beta-inc': 'impossible', 'beta-division': 'definite' },
      },
    },
    {
      question: 'Which roles did Bob hold at once? (overlapping responsibilities on 2017-03-01 and 2020-03-01)',
      run: d => Object.fromEntries(['2017-03-01', '2020-03-01'].map(day => {
        const r = byId(d, 'platform-members') as RelationshipRecord;
        const roles = ['lead', 'member'].filter(role => involvementAt(inRole(r, role), 'bob', calendar(day)) === 'definite');
        const manages = ofType(d, 'relationship', `${ns}.reports-to`).filter(x => x.participants.some(p => p.role === 'manager' && p.recordId === 'bob') && holdsAt(x.validity, calendar(day)) !== 'impossible')
          .map(x => `manages ${x.participants.find(p => p.role === 'report')!.recordId} (${holdsAt(x.validity, calendar(day))})`);
        return [day, [...roles, ...manages]];
      })),
      expected: { '2017-03-01': ['member'], '2020-03-01': ['lead', 'manages chen (definite)'] },
    },
    {
      question: 'What was Acme called in 2015, and on 2021-02-01?',
      run: d => ({ 2015: nameAt(d, 'acme', calendar('2015')), '2021-02-01': nameAt(d, 'acme', calendar('2021-02-01')) }),
      // The current name's end is unknown but after some day in 2025, so it was in use in 2021.
      expected: { 2015: { 'Acme Widgets': 'definite', Acme: 'impossible' }, '2021-02-01': { 'Acme Widgets': 'impossible', Acme: 'definite' } },
    },
    {
      question: 'What did Beta Inc. become, and when?',
      run: d => ({
        successors: d.records.filter(r => (r as TemporalRecord).lineage?.some(l => l.recordId === 'beta-inc')).map(r => `${r.id} ${(r as TemporalRecord).lineage![0]!.relation} beta-inc`),
        events: ofType(d, 'occurrence', `${ns}.acquisition`).filter(o => o.participants?.some(p => p.recordId === 'beta-inc'))
          .map(o => `${o.id} at ${o.time.kind === 'point' && o.time.position.kind === 'calendar' ? o.time.position.value : '?'}, `
            + `successor ${o.participants!.find(p => p.role === 'successor')?.recordId}`),
      }),
      expected: { successors: ['beta-division succeeds beta-inc'], events: ['acquisition at 2019-04-01, successor beta-division'] },
    },
  ],
  gaps: [
    {
      need: '"Still the case as of a date": the current name, the current employer',
      handling: 'direct',
      how: 'An unknown end that includes the date of the last evidence (the 2025 report, the June 2025 staff list): definite through it, possible after.',
      addressedBy: 'SPEC.md §5.4 (includes on unknown boundaries)',
    },
    {
      need: 'A participant period that ends when the relationship ends (the division employs Chen until the employment ends)',
      handling: 'missing',
      how: 'Two unknown ends are independent, even when both include the same date, so validation warns that the participant period may outlast the relationship (possibly-outside-validity, for the division; Beta Inc.\'s closed period is definitely inside). Correct under the model, but there is no way to say the ends coincide.',
      addressedBy: 'Open question (SPEC.md §21): involvement ending with the relationship',
    },
    {
      need: 'Lineage with a date: Beta Inc. was succeeded by the division on the acquisition date',
      handling: 'workaround',
      how: 'Lineage links carry no time. The acquisition occurrence names the successor in a "successor" role, which dates the succession (a domain convention). The lineage link itself is undated and not tied to the occurrence.',
      addressedBy: 'Open question (SPEC.md §21): dated lineage',
    },
    {
      need: 'Querying one role of a relationship over time',
      handling: 'workaround',
      how: 'involvementAt has no role filter; the example filters participants and passes a reduced record. A small public helper would remove the boilerplate.',
      addressedBy: 'Convenience; none proposed',
    },
  ],
};
