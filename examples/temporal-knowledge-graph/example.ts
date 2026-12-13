/**
 * Temporal knowledge graph: the "Alice" statements, kept as temporally
 * qualified, attributed assertions instead of timeless facts, and rendered as
 * qualified context for a downstream consumer such as a language model.
 *
 *   "Alice joined Company A in 2020 and left in 2022." (HR export)
 *   "Alice joined Company B in 2023 and was still employed on 2024-03-01." (HR export)
 *   "Alice plans to retire in 2040."        (interview)
 *   "A. Example, engineer at Company B since 2025"     (a second directory, a separate record)
 */
import {
  SAME_SUBJECT, appliesAt, appliesDuring, assertedIdentity, calendar, holdsAt, holdsDuring, interval, point,
  type Dataset, type RelationshipRecord, type TemporalRecord, type TypeDefinition,
} from '../../implementations/typescript/src/index.ts';
import { byId, classify, describe, ofType, type Example } from '../example.ts';

const ns = 'org.example.kg';
const v = '1.0.0';
const t = (name: string) => ({ id: `${ns}.${name}`, version: v });

const definitions: TypeDefinition[] = [
  { id: `${ns}.person`, version: v, kind: 'entity' },
  { id: `${ns}.organization`, version: v, kind: 'entity' },
  { id: `${ns}.dataset`, version: v, kind: 'source', descriptions: { en: 'An export or listing from a system of record.' } },
  { id: `${ns}.recollection`, version: v, kind: 'source', descriptions: { en: 'What someone said from memory or about their intentions.' } },
  {
    id: `${ns}.name`, version: v, kind: 'observation',
    semantics: { valueKinds: ['text'], seriesType: 'state', subject: { types: [`${ns}.person`, `${ns}.organization`] } },
  },
  {
    id: `${ns}.employment`, version: v, kind: 'relationship', directionality: 'directed',
    roles: [
      { id: 'employee', cardinality: { min: 1, max: 1 }, types: [`${ns}.person`] },
      { id: 'employer', cardinality: { min: 1, max: 1 }, types: [`${ns}.organization`] },
    ],
    temporal: { validity: 'required', maxValidityExtents: 1 },
  },
  {
    id: `${ns}.retirement`, version: v, kind: 'occurrence',
    roles: [{ id: 'retiree', cardinality: { min: 1, max: 1 }, types: [`${ns}.person`] }],
  },
];

const text = (value: string) => ({ kind: 'text' as const, value });

const hrSnapshot = '2024-03-01';
const directorySnapshot = '2026-01';
const evaluationDate = '2026-12-08';

// The HR export gives a hire year and a departure year. Each boundary can fall on any day in its year.
const companyATenure = interval('2020', '2022');

const records: TemporalRecord[] = [
  { id: 'hr-export', kind: 'source', basis: 'reported', label: 'HR export', created: point(hrSnapshot) },
  { id: 'interview', kind: 'source', basis: 'reported', label: 'Interview', created: point('2025-05-20') },
  { id: 'directory', kind: 'source', basis: 'reported', label: 'Staff directory', created: point(directorySnapshot) },
  classify('hr-export', t('dataset')),
  classify('interview', t('recollection')),
  classify('directory', t('dataset')),

  { id: 'alice', kind: 'entity', basis: 'reported', label: 'Alice' },
  { id: 'a-example', kind: 'entity', basis: 'reported', label: 'A. Example', provenance: { sourceIds: ['directory'] } },
  { id: 'company-a', kind: 'entity', basis: 'reported', label: 'Company A' },
  { id: 'company-b', kind: 'entity', basis: 'reported', label: 'Company B' },
  classify('alice', t('person')),
  classify('a-example', t('person'), { provenance: { sourceIds: ['directory'] } }),
  classify('company-a', t('organization')),
  classify('company-b', t('organization')),
  // Each source supplies a name at its snapshot date. The duration of its use is unknown.
  describe('alice', t('name'), text('Alice Example'), { time: point(hrSnapshot), provenance: { sourceIds: ['hr-export'] } }),
  describe('a-example', t('name'), text('A. Example'), { time: point(directorySnapshot), provenance: { sourceIds: ['directory'] } }),

  {
    id: 'alice-at-a', kind: 'relationship', type: t('employment'), basis: 'reported',
    participants: [{ recordId: 'alice', role: 'employee' }, { recordId: 'company-a', role: 'employer' }],
    validity: [companyATenure],
    provenance: { sourceIds: ['hr-export'], original: { value: 'Alice joined Company A in 2020 and left in 2022.' } },
  },
  {
    id: 'alice-at-b', kind: 'relationship', type: t('employment'), basis: 'reported',
    participants: [{ recordId: 'alice', role: 'employee' }, { recordId: 'company-b', role: 'employer' }],
    // Joined at some time in 2023; still employed when the HR export was taken. How long after that is unknown.
    validity: [interval('2023', { kind: 'unknown', includes: calendar(hrSnapshot) })],
    provenance: { sourceIds: ['hr-export'], original: { value: 'Alice joined Company B in 2023 and was still employed on 2024-03-01.' } },
  },
  {
    id: 'a-example-at-b', kind: 'relationship', type: t('employment'), basis: 'reported',
    participants: [{ recordId: 'a-example', role: 'employee' }, { recordId: 'company-b', role: 'employer' }],
    validity: [interval('2025', { kind: 'unknown', includes: calendar(directorySnapshot) })],
    provenance: { sourceIds: ['directory'], original: { value: 'A. Example, engineer at Company B since 2025' } },
  },
  {
    id: 'alice-is-a-example', kind: 'relationship', type: SAME_SUBJECT, basis: 'reported',
    participants: [{ recordId: 'alice', role: 'record' }, { recordId: 'a-example', role: 'record' }],
    validity: [],
    provenance: { method: 'matched', assertedBy: 'records team', procedure: 'name and employer match' },
  },
  {
    id: 'retirement-plan', kind: 'occurrence', type: t('retirement'), basis: 'planned', time: point('2040'),
    participants: [{ recordId: 'alice', role: 'retiree' }],
    provenance: { sourceIds: ['interview'], original: { value: 'Alice plans to retire in 2040.' } },
  },
];

const employments = (d: Dataset, person: string) =>
  ofType(d, 'relationship', `${ns}.employment`).filter(r => r.participants.some(p => p.role === 'employee' && p.recordId === person));
const employer = (r: RelationshipRecord) => r.participants.find(p => p.role === 'employer')!.recordId;

/** Qualified statements about a person at an explicit evaluation date, for a downstream consumer. */
function contextFor(d: Dataset, person: string, today: string): string[] {
  const label = (id: string) => (byId(d, id) as { label?: string }).label ?? id;
  const sources = (r: TemporalRecord) => (r.provenance?.sourceIds ?? []).map(label).join(', ') || 'unattributed';
  const lines = employments(d, person).map(r =>
    `${label(person)} employed by ${label(employer(r))} on ${today}: ${holdsAt(r.validity, calendar(today))} (${r.basis}; ${sources(r)})`);
  for (const o of ofType(d, 'occurrence', `${ns}.retirement`).filter(o => o.participants?.some(p => p.recordId === person))) {
    lines.push(`${label(person)} retirement ${o.time.kind === 'point' && o.time.position.kind === 'calendar' ? o.time.position.value : '?'}: ${o.basis} (${sources(o)})`);
  }
  for (const r of ofType(d, 'relationship', SAME_SUBJECT.id).filter(r => r.participants.some(p => p.recordId === person))) {
    const other = r.participants.find(p => p.recordId !== person)!.recordId;
    lines.push(`${label(person)} may be the same subject as ${label(other)} (identity claim by ${r.provenance?.assertedBy}; separate records)`);
  }
  return lines;
}

export const example: Example = {
  name: 'temporal-knowledge-graph',
  summary: 'Temporally qualified, attributed assertions about a person, rendered as qualified context for a consumer such as a language model.',
  definitions,
  records,
  invalid: [
    {
      description: 'an identity assertion with only one record (incomplete, not invalid)',
      code: 'incomplete-cardinality', severity: 'warning',
      records: [{ ...(records.find(r => r.id === 'alice-is-a-example') as RelationshipRecord), participants: [{ recordId: 'alice', role: 'record' }] }],
    },
    {
      description: 'an employer nobody has classified (applicability unknown, not incompatible)',
      code: 'applicability-unknown', severity: 'warning',
      records: [
        { id: 'company-c', kind: 'entity', basis: 'reported', label: 'Company C' },
        {
          id: 'alice-at-c', kind: 'relationship', type: t('employment'), basis: 'reported',
          participants: [{ recordId: 'alice', role: 'employee' }, { recordId: 'company-c', role: 'employer' }],
          validity: [companyATenure],
        },
      ],
    },
    {
      description: 'an employer classified as a person',
      code: 'participant-type',
      records: [classify('company-a', t('person'))],
    },
  ],
  queries: [
    {
      question: 'Could any of these jobs have held on February 1, 1945?',
      run: d => Object.fromEntries(ofType(d, 'relationship', `${ns}.employment`).map(r => [
        r.id, appliesAt(r, calendar('1945-02-01'), d.records).result,
      ])),
      expected: { 'alice-at-a': 'impossible', 'alice-at-b': 'impossible', 'a-example-at-b': 'impossible' },
    },
    {
      question: 'Which employment held throughout 2021, or on June 1?',
      // Throughout 2021, and on one day in it.
      run: d => Object.fromEntries(employments(d, 'alice').map(r => [employer(r), {
        throughout: holdsDuring(r.validity, '2021', 'every'),
        onJune1: holdsAt(r.validity, calendar('2021-06-01')),
      }])),
      expected: {
        'company-a': { throughout: 'definite', onJune1: 'definite' },
        'company-b': { throughout: 'impossible', onJune1: 'impossible' },
      },
    },
    {
      question: 'Did Alice work for Company A at some time in 2020?',
      run: d => {
        const employment = employments(d, 'alice').find(r => employer(r) === 'company-a')!;
        // "At some time in 2020" asks about the whole year. "On a given day in 2020" is only possible.
        return {
          someTimeIn2020: appliesDuring(employment, '2020', 'some', d.records).result,
          onJune1: holdsAt(employment.validity, calendar('2020-06-01')),
        };
      },
      expected: { someTimeIn2020: 'definite', onJune1: 'possible' },
    },
    {
      question: `What do Alice’s employment records support on ${evaluationDate}?`,
      run: d => Object.fromEntries(employments(d, 'alice').map(r => [employer(r), holdsAt(r.validity, calendar(evaluationDate))])),
      // Company A has a reported departure year. Company B has no reported end.
      expected: { 'company-a': 'impossible', 'company-b': 'possible' },
    },
    {
      question: `Which employment does the HR export support on ${hrSnapshot}?`,
      run: d => Object.fromEntries(employments(d, 'alice').map(r => [employer(r), holdsAt(r.validity, calendar(hrSnapshot))])),
      expected: { 'company-a': 'impossible', 'company-b': 'definite' },
    },
    {
      question: 'What does the 2023 hire year tell us about July 1, 2023?',
      run: d => Object.fromEntries(employments(d, 'alice').map(r => [employer(r), holdsAt(r.validity, calendar('2023-07-01'))])),
      expected: { 'company-a': 'impossible', 'company-b': 'possible' },
    },
    {
      question: 'Has Alice retired?',
      run: d => {
        const retirements = ofType(d, 'occurrence', `${ns}.retirement`).filter(o => o.participants?.some(p => p.recordId === 'alice'));
        return {
          reported: retirements.filter(o => o.basis === 'reported').map(o => o.id),
          prospective: retirements.filter(o => o.basis !== 'reported').map(o => `${o.id} (${o.basis})`),
        };
      },
      // No reported retirement; one plan. Neither proves she has not retired.
      expected: { reported: [], prospective: ['retirement-plan (planned)'] },
    },
    {
      question: 'What did the sources originally say?',
      run: d => d.records.flatMap(r => r.provenance && (r as TemporalRecord).provenance?.original
        ? [`${(r as TemporalRecord).provenance!.sourceIds?.join(',') ?? '-'}: ${(r as TemporalRecord).provenance!.original!.value}`] : []),
      expected: [
        'hr-export: Alice joined Company A in 2020 and left in 2022.',
        'hr-export: Alice joined Company B in 2023 and was still employed on 2024-03-01.',
        'directory: A. Example, engineer at Company B since 2025',
        'interview: Alice plans to retire in 2040.',
      ],
    },
    {
      question: 'Are two records describing the same Alice?',
      run: d => {
        const identity = assertedIdentity(d.records as TemporalRecord[], 'alice', 'a-example');
        return { ...identity, assertedBy: identity.same.map(id => byId(d, id).provenance?.assertedBy) };
      },
      // Asserted, attributed and not merged; nobody has asserted they are distinct.
      expected: { same: ['alice-is-a-example'], distinct: [], assertedBy: ['records team'] },
    },
    {
      question: 'What name does each snapshot supply, and when does the observation apply?',
      run: d => ofType(d, 'observation', `${ns}.name`).map(o => ({
        record: o.subjectId, name: o.value.kind === 'text' ? o.value.value : '?',
        onExportDay: appliesAt(o, calendar(hrSnapshot), d.records).result,
        sometimeInDirectoryMonth: appliesDuring(o, directorySnapshot, 'some', d.records).result,
      })),
      expected: [
        { record: 'alice', name: 'Alice Example', onExportDay: 'definite', sometimeInDirectoryMonth: 'impossible' },
        { record: 'a-example', name: 'A. Example', onExportDay: 'impossible', sometimeInDirectoryMonth: 'definite' },
      ],
    },
    {
      question: 'What does the January directory say about the separate A. Example record?',
      run: d => {
        const employment = employments(d, 'a-example')[0]!;
        return {
          sometimeInJanuary: appliesDuring(employment, directorySnapshot, 'some', d.records).result,
          onJanuary15: appliesAt(employment, calendar('2026-01-15'), d.records).result,
        };
      },
      expected: { sometimeInJanuary: 'definite', onJanuary15: 'possible' },
    },
    {
      question: `Qualified context for a language model, evaluated on ${evaluationDate}`,
      run: d => contextFor(d, 'alice', evaluationDate),
      expected: [
        `Alice employed by Company A on ${evaluationDate}: impossible (reported; HR export)`,
        `Alice employed by Company B on ${evaluationDate}: possible (reported; HR export)`,
        'Alice retirement 2040: planned (Interview)',
        'Alice may be the same subject as A. Example (identity claim by records team; separate records)',
      ],
    },
  ],
  gaps: [
    {
      need: 'A source confirms employment through a snapshot, with an unknown end',
      handling: 'direct',
      how: 'The HR export confirms Alice at Company B on 1 March 2024. The directory confirms A. Example at Company B on an unspecified day in January 2026. An unknown end with includes preserves each source’s precision.',
      addressedBy: 'SPEC.md §5.4 (includes on unknown boundaries)',
    },
    {
      need: 'A departure year bounds the old job independently of the next hire',
      handling: 'direct',
      how: 'The 2022 departure comes from the HR export. The Company B hire supplies the new job’s start.',
      addressedBy: 'SPEC.md §5.4',
    },
    {
      need: 'Identity across records ("A. Example" is Alice)',
      handling: 'direct',
      how: 'core.identity.same-subject, read with assertedIdentity (direct assertions only, never transitive).',
      addressedBy: 'SPEC.md §12.5',
    },
  ],
};
