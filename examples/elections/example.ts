/**
 * Elections (fictional town): mayors over twelve years, one serving two
 * terms with another mayor between them, a resignation followed by an acting
 * mayor, a by-election planned and then cancelled, and a disputed result: the
 * electoral commission dates the new mayor's term from 1 January, the losing
 * campaign only from the end of a recount.
 */
import {
  appliesAt, calendar, evaluateAssertions, holdsAt, holdsDuring, interval, point, wholePeriod,
  type Dataset, type OccurrenceRecord, type RelationshipRecord, type TemporalRecord, type TypeDefinition,
} from '../../implementations/typescript/src/index.ts';
import { classify, ofType, type Example } from '../example.ts';

const ns = 'org.example.civic';
const v = '1.0.0';
const t = (name: string) => ({ id: `${ns}.${name}`, version: v });
const day = calendar;
const commission = { assertedBy: 'electoral-commission' };

const definitions: TypeDefinition[] = [
  { id: `${ns}.person`, version: v, kind: 'entity' },
  { id: `${ns}.office`, version: v, kind: 'entity' },
  ...['holds-office', 'acting-in-office'].map((name): TypeDefinition => ({
    id: `${ns}.${name}`, version: v, kind: 'relationship', directionality: 'directed',
    roles: [{ id: 'holder', cardinality: { min: 1, max: 1 }, types: [`${ns}.person`] }, { id: 'office', cardinality: { min: 1, max: 1 }, types: [`${ns}.office`] }],
    temporal: { validity: 'required' },
  })),
  ...['election', 'council-decision'].map((name): TypeDefinition => ({ id: `${ns}.${name}`, version: v, kind: 'occurrence', roles: [{ id: 'office', types: [`${ns}.office`] }] })),
];

const term = (id: string, holder: string, extents: [string, string | null][], extra: Partial<RelationshipRecord> = {}): RelationshipRecord => ({
  id, kind: 'relationship', type: t('holds-office'), basis: 'reported', provenance: commission,
  participants: [{ recordId: holder, role: 'holder' }, { recordId: 'mayor', role: 'office' }],
  validity: extents.map(([from, to]) => interval(day(from), to ? day(to) : { kind: 'unknown', includes: day('2026-12-01') })), ...extra,
});
const election = (id: string, date: string, basis: 'reported' | 'planned', extra: Partial<OccurrenceRecord> = {}): OccurrenceRecord => ({
  id, kind: 'occurrence', type: t('election'), basis, time: point(day(date)), provenance: commission,
  participants: [{ recordId: 'mayor', role: 'office' }], ...extra,
});

const records: TemporalRecord[] = [
  { id: 'mayor', kind: 'entity', basis: 'reported', label: 'Mayor of Larkfield' },
  classify('mayor', t('office')),
  ...[['patel', 'Asha Patel'], ['ochoa', 'Luis Ochoa'], ['lee', 'Min Lee'], ['reyes', 'Dana Reyes']]
    .flatMap(([id, label]) => [{ id, kind: 'entity', basis: 'reported', label } as TemporalRecord, classify(id!, t('person'))]),

  // Two terms with another mayor between them: one relationship, two validity extents.
  term('patel-mayor', 'patel', [['2012-01-01', '2016-01-01'], ['2020-01-01', '2024-01-01']]),
  term('ochoa-mayor', 'ochoa', [['2016-01-01', '2019-06-01']]),
  { ...term('lee-acting', 'lee', [['2019-06-01', '2020-01-01']]), type: t('acting-in-office') },
  // A by-election was planned after the resignation, then cancelled as too close to the regular one.
  election('by-election-plan', '2019-09-01', 'planned', { recordedAt: day('2019-06-03') }),
  {
    id: 'by-election-cancelled', kind: 'occurrence', type: t('council-decision'), basis: 'reported', time: point(day('2019-07-10')), label: 'Council cancels the by-election',
    provenance: commission, participants: [{ recordId: 'mayor', role: 'office' }], lineage: [{ recordId: 'by-election-plan', relation: 'cancels' }],
  },
  election('election-2023', '2023-11-07', 'reported'),

  // Disputed: the commission dates Reyes's term from 1 January; the losing campaign only from the recount.
  term('reyes-mayor', 'reyes', [['2024-01-01', null]]),
  term('reyes-mayor-per-campaign', 'reyes', [['2024-02-20', null]], { provenance: { assertedBy: 'patel-campaign' } }),
];

const mayorsAt = (d: Dataset, date: string) => [...ofType(d, 'relationship', `${ns}.holds-office`), ...ofType(d, 'relationship', `${ns}.acting-in-office`)]
  .filter(r => r.provenance?.assertedBy === 'electoral-commission' && appliesAt(r, day(date), d.records).result === 'definite')
  .map(r => `${r.participants.find(p => p.role === 'holder')!.recordId}${r.type?.id.endsWith('acting-in-office') ? ' (acting)' : ''}`);

export const example: Example = {
  name: 'elections',
  summary: 'Mayors with non-consecutive terms, an acting mayor, a cancelled by-election, and a disputed start of term evaluated per account.',
  definitions,
  records,
  invalid: [
    {
      description: 'the office holding itself',
      code: 'participant-type',
      records: [{ ...term('ochoa-mayor', 'ochoa', [['2016-01-01', '2019-06-01']]), participants: [{ recordId: 'mayor', role: 'holder' }, { recordId: 'mayor', role: 'office' }] }],
    },
  ],
  queries: [
    {
      question: 'Who was mayor in 2014, 2018, August 2019 and 2022, according to the commission?',
      run: d => Object.fromEntries(['2014-01-01', '2018-01-01', '2019-08-01', '2022-01-01'].map(date => [date, mayorsAt(d, date)])),
      expected: { '2014-01-01': ['patel'], '2018-01-01': ['ochoa'], '2019-08-01': ['lee (acting)'], '2022-01-01': ['patel'] },
    },
    {
      question: 'Was Reyes mayor on 15 January 2024, and on 1 June 2024, per account?',
      run: d => Object.fromEntries(['2024-01-15', '2024-06-01'].map(date => {
        const claims = ofType(d, 'relationship', `${ns}.holds-office`).filter(r => r.participants.some(p => p.recordId === 'reyes'));
        return [date, evaluateAssertions(claims, r => holdsAt(r.validity, day(date)))];
      })),
      expected: {
        '2024-01-15': { assertions: [{ recordId: 'reyes-mayor', result: 'definite' }, { recordId: 'reyes-mayor-per-campaign', result: 'impossible' }], agreement: 'conflicting' },
        '2024-06-01': { assertions: [{ recordId: 'reyes-mayor', result: 'definite' }, { recordId: 'reyes-mayor-per-campaign', result: 'definite' }], agreement: 'unanimous' },
      },
    },
    {
      question: 'Was Patel mayor throughout 2012–2015, throughout 2012–2023, and at some time in 2017?',
      run: d => {
        const validity = ofType(d, 'relationship', `${ns}.holds-office`).find(r => r.id === 'patel-mayor')!.validity;
        return {
          '2012–2015': holdsDuring(validity, wholePeriod('2012', '2015'), 'every'),
          // Across both terms: the gap between them is not covered.
          '2012–2023': holdsDuring(validity, wholePeriod('2012', '2023'), 'every'),
          '2017': holdsDuring(validity, '2017', 'some'),
        };
      },
      expected: { '2012–2015': 'definite', '2012–2023': 'impossible', '2017': 'impossible' },
    },
    {
      question: 'Did the by-election happen?',
      run: d => ({
        cancelled: ofType(d, 'occurrence', `${ns}.council-decision`).flatMap(o => (o.lineage ?? []).filter(l => l.relation === 'cancels').map(l => l.recordId)),
        reportedIn2019: ofType(d, 'occurrence', `${ns}.election`).filter(o => o.basis === 'reported' && appliesAt(o, day('2019-09-01'), d.records).result !== 'impossible').length,
      }),
      expected: { cancelled: ['by-election-plan'], reportedIn2019: 0 },
    },
  ],
  gaps: [
    {
      need: 'Two terms with someone else between them',
      handling: 'direct',
      how: 'One holds-office relationship with two validity extents; between them it definitely does not hold.',
      addressedBy: 'SPEC.md §7.6',
    },
    {
      need: 'A disputed start of term',
      handling: 'direct',
      how: 'Each party\'s claim is its own relationship. The proposition is evaluated per assertion, with an agreement classification (conflicting in January, unanimous by June), never one combined answer.',
      addressedBy: 'SPEC.md §12.6',
    },
    {
      need: 'A by-election planned and then cancelled',
      handling: 'direct',
      how: 'A planned election, and the council\'s reported decision that cancels it. Nothing reported happened on the planned date.',
      addressedBy: 'SPEC.md §6.5, §6.7',
    },
    {
      need: 'Acting in an office, as a kind of holding it',
      handling: 'workaround',
      how: 'A separate acting-in-office type. Saying instead that one holds-office relationship is "acting" would be classifying a relationship, which the core does only for entities.',
      addressedBy: 'Open question (SPEC.md §21): classification of relationships and occurrences by assertion',
    },
    {
      need: 'Term limits and counting terms',
      handling: 'workaround',
      how: 'Application rules over the validity extents; not a temporal question.',
      addressedBy: 'By design: application policy',
    },
  ],
};
