/**
 * Fictional world: a kingdom's rulers, a character who changes name, a realm
 * that splits, and an alternative history ("what if the heir had lived?")
 * kept beside the canonical one. In-world years ("Age of Reeds 412", AR) are
 * reckoned onto calendar years 0001–9999 one-for-one, with the in-world
 * designation preserved.
 */
import {
  appliesAt, baselineSelection, calendar, interval, involvementAt, point,
  type Dataset, type OccurrenceRecord, type RelationshipRecord, type TemporalRecord, type TypeDefinition,
} from '../../implementations/typescript/src/index.ts';
import { byId, classifiedAs, classify, describe, ofType, type Example } from '../example.ts';

const ns = 'org.example.saga';
const v = '1.0.0';
const t = (name: string) => ({ id: `${ns}.${name}`, version: v });
/** In-world year → calendar year. One-for-one; the designation is kept with the record. */
const ar = (year: number) => calendar(String(year).padStart(4, '0'));
const reckoning = (text: string) => ({ [ns]: { reckoning: text } });

const definitions: TypeDefinition[] = [
  { id: `${ns}.character`, version: v, kind: 'entity' },
  { id: `${ns}.realm`, version: v, kind: 'entity' },
  { id: `${ns}.name`, version: v, kind: 'observation', semantics: { valueKinds: ['text'], seriesType: 'state', concurrentMax: 1, subject: { types: [`${ns}.character`] } } },
  {
    id: `${ns}.reign`, version: v, kind: 'relationship', directionality: 'directed',
    roles: [
      { id: 'realm', cardinality: { min: 1, max: 1 }, types: [`${ns}.realm`] },
      { id: 'ruler', cardinality: { min: 1, max: 1 }, types: [`${ns}.character`] },
    ],
    temporal: { validity: 'required', maxValidityExtents: 1 },
  },
  // What kind of event it is, is its type. Characters and realms take part as subjects.
  ...['death', 'coronation', 'partition'].map((name): TypeDefinition => ({ id: `${ns}.${name}`, version: v, kind: 'occurrence', roles: [{ id: 'subject' }] })),
];

const event = (id: string, kindOfEvent: string, year: number, subjects: string[], extra: Partial<OccurrenceRecord> = {}): OccurrenceRecord => ({
  id, kind: 'occurrence', type: t(kindOfEvent), basis: 'reported', time: point(ar(year)),
  participants: subjects.map(recordId => ({ recordId, role: 'subject' })),
  extensions: reckoning(`AR ${year}`), ...extra,
});
const reign = (id: string, ruler: string, from: number, to: number, extra: Partial<RelationshipRecord> = {}): RelationshipRecord => ({
  id, kind: 'relationship', type: t('reign'), basis: 'reported',
  participants: [{ recordId: 'kestrel', role: 'realm' }, { recordId: ruler, role: 'ruler' }],
  validity: [interval(ar(from), ar(to))], extensions: reckoning(`AR ${from}–${to}`), ...extra,
});

/** Alternative-history records: hypothetical, in a named scenario, replacing named canonical records within it. */
const inScenario = (replaces: string[]) => ({ basis: 'hypothetical' as const, scenarioId: 'heir-lives', extensions: { [ns]: { replaces } } });

const records: TemporalRecord[] = [
  { id: 'kestrel', kind: 'entity', basis: 'reported', label: 'Kingdom of Kestrel' },
  { id: 'north-kestrel', kind: 'entity', basis: 'reported', label: 'North Kestrel', lineage: [{ recordId: 'kestrel', relation: 'derives-from' }] },
  { id: 'south-kestrel', kind: 'entity', basis: 'reported', label: 'South Kestrel', lineage: [{ recordId: 'kestrel', relation: 'derives-from' }] },
  ...['kestrel', 'north-kestrel', 'south-kestrel'].map(id => classify(id, t('realm'))),
  { id: 'ilsa', kind: 'entity', basis: 'reported', label: 'Ilsa' },
  { id: 'teodor', kind: 'entity', basis: 'reported', label: 'Teodor' },
  { id: 'mara', kind: 'entity', basis: 'reported', label: 'Mara' },
  ...['ilsa', 'teodor', 'mara'].map(id => classify(id, t('character'))),
  // Her birth name holds until the next name begins: one shared boundary, however imprecise.
  describe('ilsa', t('name'), { kind: 'text', value: 'Ilsa of Varn' }, { id: 'ilsa.name.1', time: interval(ar(470), { kind: 'superseded' }), extensions: reckoning('AR 470–498') }),
  describe('ilsa', t('name'), { kind: 'text', value: 'Queen Ilsa' }, { id: 'ilsa.name.2', time: interval(ar(498), ar(521)), extensions: reckoning('AR 498–521') }),

  reign('reign-ilsa', 'ilsa', 498, 521),
  event('teodor-dies', 'death', 520, ['teodor']),
  reign('reign-mara', 'mara', 521, 530),
  event('the-split', 'partition', 530, ['kestrel', 'north-kestrel', 'south-kestrel']),

  // What if Teodor had survived the fever of AR 520?
  event('teodor-crowned', 'coronation', 521, ['teodor'], inScenario(['teodor-dies'])),
  reign('reign-teodor', 'teodor', 521, 548, inScenario(['reign-mara', 'the-split'])),
];

/** The canonical history (the baseline), or a scenario: its records plus the canonical ones it does not replace. */
function history(d: Dataset, scenario?: string): TemporalRecord[] {
  const all = d.records as TemporalRecord[];
  const baseline = baselineSelection(all);
  if (!scenario) return baseline;
  const own = all.filter(r => r.scenarioId === scenario);
  const replaced = new Set(own.flatMap(r => (r.extensions?.[ns] as { replaces?: string[] } | undefined)?.replaces ?? []));
  return [...baseline.filter(r => !replaced.has(r.id)), ...own];
}

function rulersAt(records: TemporalRecord[], year: number) {
  return Object.fromEntries(records.filter((r): r is RelationshipRecord => r.kind === 'relationship' && r.type?.id === `${ns}.reign`)
    .map(r => [r.participants.find(p => p.role === 'ruler')!.recordId, involvementAt(r, r.participants.find(p => p.role === 'ruler')!.recordId, ar(year))])
    .filter(([, truth]) => truth !== 'impossible'));
}

export const example: Example = {
  name: 'fictional-world',
  summary: 'A kingdom\'s rulers, a renamed character, a realm that splits, and an alternative history kept beside the canonical one.',
  definitions,
  records,
  invalid: [
    {
      description: 'a character crowned as the realm (classified a character, not a realm)',
      code: 'participant-type',
      records: [reign('reign-mara', 'mara', 521, 530, { participants: [{ recordId: 'teodor', role: 'realm' }, { recordId: 'mara', role: 'ruler' }] })],
    },
    {
      description: 'an event with a role its type does not declare (kept, not checked)',
      code: 'undeclared-role', severity: 'warning',
      records: [event('the-split', 'partition', 530, ['kestrel', 'north-kestrel', 'south-kestrel'], {
        participants: [{ recordId: 'kestrel', role: 'subject' }, { recordId: 'north-kestrel', role: 'subject' }, { recordId: 'south-kestrel', role: 'subject' }, { recordId: 'mara', role: 'instigator' }],
      })],
    },
  ],
  queries: [
    {
      question: 'Who ruled Kestrel in AR 525, canonically and if the heir had lived?',
      run: d => ({ canonical: rulersAt(history(d), 525), heirLives: rulersAt(history(d, 'heir-lives'), 525) }),
      expected: { canonical: { mara: 'definite' }, heirLives: { teodor: 'definite' } },
    },
    {
      question: 'Is each history internally consistent about Teodor? (no death before his own coronation)',
      run: d => Object.fromEntries([['canonical', undefined], ['heirLives', 'heir-lives']].map(([name, scenario]) => [name,
        history(d, scenario).filter((r): r is OccurrenceRecord => r.kind === 'occurrence' && !!r.participants?.some(p => p.recordId === 'teodor'))
          .map(o => `${o.id} (${o.basis})`)])),
      expected: { canonical: ['teodor-dies (reported)'], heirLives: ['teodor-crowned (hypothetical)'] },
    },
    {
      question: 'Does the realm split, in each history?',
      run: d => ({ canonical: history(d).some(r => r.id === 'the-split'), heirLives: history(d, 'heir-lives').some(r => r.id === 'the-split') }),
      expected: { canonical: true, heirLives: false },
    },
    {
      question: 'What was Ilsa called in AR 490 and AR 500?',
      run: d => {
        const names = ofType(d, 'observation', `${ns}.name`).filter(o => o.subjectId === 'ilsa');
        return Object.fromEntries([490, 500].map(y => [y, names.filter(o => appliesAt(o, ar(y), d.records).result === 'definite')
          .map(o => o.value.kind === 'text' ? o.value.value : '?')]));
      },
      expected: { 490: ['Ilsa of Varn'], 500: ['Queen Ilsa'] },
    },
    {
      question: 'And in AR 498, the year of the change?',
      run: d => Object.fromEntries(ofType(d, 'observation', `${ns}.name`).filter(o => o.subjectId === 'ilsa')
        .map(o => [o.value.kind === 'text' ? o.value.value : '?', appliesAt(o, ar(498), d.records).result])),
      // One shared boundary somewhere in AR 498: either name may hold on a given day of it, never both.
      expected: { 'Ilsa of Varn': 'possible', 'Queen Ilsa': 'possible' },
    },
    {
      question: 'What came of the Kingdom of Kestrel, and when (in-world)?',
      run: d => ({
        successors: classifiedAs(d, `${ns}.realm`).filter(id => byId(d, id).lineage?.some(l => l.recordId === 'kestrel')),
        when: (byId(d, 'the-split').extensions![ns] as { reckoning: string }).reckoning,
      }),
      expected: { successors: ['north-kestrel', 'south-kestrel'], when: 'AR 530' },
    },
  ],
  gaps: [
    {
      need: 'One name ends where the next begins ("Ilsa of Varn" until her coronation in AR 498, "Queen Ilsa" from it)',
      handling: 'direct',
      how: 'The first name ends { kind: "superseded" }, which resolves to the next name\'s start as one shared boundary. Two independent year-precision boundaries would make the names possibly concurrent (concurrent-states-possible); with the shared boundary there is no warning, either name is possible within AR 498, and never both.',
      addressedBy: 'SPEC.md §8.3 (holding until superseded)',
    },
    {
      need: 'An in-world calendar ("Age of Reeds 412")',
      handling: 'workaround',
      how: 'Years are reckoned one-for-one onto calendar years and the designation kept in an extension. This only works because the invented calendar has Gregorian-length years; it would fail for a 400-day year, and days and months mean nothing. Weekday and leap-year arithmetic on these positions would be silently Gregorian.',
      addressedBy: 'Not specified (SPEC.md §21): future work, calendars and dating (future/calendars-and-dating.md), other-calendar designations with attributed conversion',
    },
    {
      need: 'Scenario membership on relationships',
      handling: 'direct',
      how: 'scenarioId on every record, including the hypothetical reign\'s relationship, and baselineSelection gives the canonical history.',
      addressedBy: 'SPEC.md §6.6',
    },
    {
      need: 'A scenario that replaces canonical records',
      handling: 'extension',
      how: '"replaces" is an application convention in extensions; history() applies it. Validation cannot see that the hypothetical reign would otherwise conflict with Mara\'s. "corrects" links are corrections within a shared context, not scenario substitution, so they do not fit.',
      addressedBy: 'Not specified (SPEC.md §21): scenarios beyond scenario association and baseline selection',
    },
  ],
};
