/**
 * Legislation (fictional): a river protection act in force from 2020,
 * suspended by a court for half a year, resumed, and repealed in 2025. An
 * amendment passed in June 2023 raises the fine retroactively from January:
 * the higher fine applied from January, but was not on record until June.
 * A provision commences "thirty days after assent", a date relative to another
 * record.
 */
import {
  appliesAt, calendar, holdsAt, interval, knownAt, point,
  type Dataset, type ObservationRecord, type RelationshipRecord, type TemporalRecord, type TypeDefinition,
} from '../../implementations/typescript/src/index.ts';
import { classify, describe, ofType, type Example } from '../example.ts';

const ns = 'org.example.statutes';
const v = '1.0.0';
const t = (name: string) => ({ id: `${ns}.${name}`, version: v });
const day = calendar;
const registry = { assertedBy: 'statute-registry' };

const definitions: TypeDefinition[] = [
  { id: `${ns}.act`, version: v, kind: 'entity' },
  { id: `${ns}.jurisdiction`, version: v, kind: 'entity' },
  {
    id: `${ns}.in-force`, version: v, kind: 'relationship', directionality: 'directed',
    roles: [
      { id: 'instrument', cardinality: { min: 1, max: 1 }, types: [`${ns}.act`] },
      { id: 'jurisdiction', cardinality: { min: 1, max: 1 }, types: [`${ns}.jurisdiction`] },
    ],
    temporal: { validity: 'required' },
  },
  { id: `${ns}.maximum-fine`, version: v, kind: 'observation', semantics: { valueKinds: ['money'], unit: 'EUR', seriesType: 'state', concurrentMax: 1, subject: { types: [`${ns}.act`] } } },
  ...['assent', 'commencement', 'suspension', 'amendment', 'repeal'].map((name): TypeDefinition => ({ id: `${ns}.${name}`, version: v, kind: 'occurrence', roles: [{ id: 'instrument' }] })),
];

const occurrence = (id: string, type: string, date: string, label: string): TemporalRecord => ({
  id, kind: 'occurrence', type: t(type), basis: 'reported', time: point(day(date)), label, provenance: registry, recordedAt: day(date),
  participants: [{ recordId: 'rivers-act', role: 'instrument' }],
});
const fine = (id: string, value: string, from: string, recorded: string, extra: Partial<ObservationRecord> = {}) =>
  describe('rivers-act', t('maximum-fine'), { kind: 'money', value, currency: 'EUR' }, {
    id, time: interval(day(from), { kind: 'superseded' }), provenance: registry, recordedAt: day(recorded), ...extra,
  });

const inForce: RelationshipRecord = {
  id: 'rivers-act-in-force', kind: 'relationship', type: t('in-force'), basis: 'reported', provenance: registry,
  participants: [{ recordId: 'rivers-act', role: 'instrument' }, { recordId: 'vale', role: 'jurisdiction' }],
  // In force, suspended by injunction, resumed, repealed: two extents with a gap between them.
  validity: [interval(day('2020-01-01'), day('2021-06-01')), interval(day('2022-01-01'), day('2025-07-01'))],
};

const records: TemporalRecord[] = [
  { id: 'rivers-act', kind: 'entity', basis: 'reported', label: 'River Protection Act 2019' },
  classify('rivers-act', t('act')),
  { id: 'vale', kind: 'entity', basis: 'reported', label: 'Province of Vale' },
  classify('vale', t('jurisdiction')),
  occurrence('assent', 'assent', '2019-12-02', 'Royal assent'),
  // "Thirty days after royal assent": the date is worked out by hand, and the wording kept.
  { ...occurrence('commencement', 'commencement', '2020-01-01', 'The act comes into force'), provenance: { ...registry, original: { value: 'thirty days after royal assent' } }, recordedAt: day('2019-12-02') },
  occurrence('injunction', 'suspension', '2021-06-01', 'High court suspends the act pending review'),
  occurrence('amendment-2023', 'amendment', '2023-06-15', 'Amendment passed, raising the maximum fine from 1 January 2023'),
  occurrence('repeal', 'repeal', '2025-07-01', 'Repealed by the Water Act 2025'),
  inForce,
  fine('fine-1', '5000.00', '2020-01-01', '2019-12-02'),
  // Retroactive: applies from January, recorded in June, and came about through the amendment.
  { ...fine('fine-2', '7500.00', '2023-01-01', '2023-06-15', { lineage: [{ recordId: 'amendment-2023', relation: 'results-from' }] }), time: interval(day('2023-01-01'), day('2025-07-01')) },
];

const fines = (d: Dataset) => ofType(d, 'observation', `${ns}.maximum-fine`);
const value = (o: ObservationRecord) => (o.value as { value: string }).value;

export const example: Example = {
  name: 'legislation',
  summary: 'An act in force, suspended, resumed and repealed; a fine raised retroactively; and a commencement relative to assent.',
  definitions,
  records,
  invalid: [
    {
      description: 'an act in force in another act (the jurisdiction must be a jurisdiction)',
      code: 'participant-type',
      records: [{ ...inForce, participants: [{ recordId: 'rivers-act', role: 'instrument' }, { recordId: 'rivers-act', role: 'jurisdiction' }] }],
    },
    {
      description: 'an act in force with no recorded validity',
      code: 'validity-required',
      records: [{ ...inForce, validity: [] }],
    },
  ],
  queries: [
    {
      question: 'Was the act in force in March 2021, September 2021 (suspended), March 2023 and January 2026?',
      run: d => {
        const r = ofType(d, 'relationship', `${ns}.in-force`)[0]!;
        return Object.fromEntries(['2021-03-01', '2021-09-01', '2023-03-01', '2026-01-01'].map(date => [date, holdsAt(r.validity, day(date))]));
      },
      expected: { '2021-03-01': 'definite', '2021-09-01': 'impossible', '2023-03-01': 'definite', '2026-01-01': 'impossible' },
    },
    {
      question: 'On 1 March 2023, which maximum fine applied, and which was on record?',
      run: d => ({
        applied: fines(d).filter(o => appliesAt(o, day('2023-03-01'), d.records).result === 'definite').map(value),
        onRecord: fines(d).filter(o => knownAt(o, day('2023-03-01'), d.records).result === 'definite').map(value),
      }),
      // The higher fine applied from January, but nobody could have looked it up until June.
      expected: { applied: ['7500.00'], onRecord: ['5000.00'] },
    },
    {
      question: 'And as on record from July 2023?',
      run: d => fines(d).filter(o => knownAt(o, day('2023-07-01'), d.records).result === 'definite')
        .map(o => `${value(o)} at 1 March 2023: ${appliesAt(o, day('2023-03-01'), d.records).result}`),
      expected: ['5000.00 at 1 March 2023: impossible', '7500.00 at 1 March 2023: definite'],
    },
    {
      question: 'Where did the higher fine come from?',
      run: d => fines(d).find(o => o.id === 'fine-2')!.lineage,
      expected: [{ recordId: 'amendment-2023', relation: 'results-from' }],
    },
  ],
  gaps: [
    {
      need: 'In force, suspended, then in force again',
      handling: 'direct',
      how: 'Two validity extents on one in-force relationship; the gap between them is definitely not in force.',
      addressedBy: 'SPEC.md §7.6',
    },
    {
      need: 'A retroactive change: when it applied vs. when it was on record',
      handling: 'direct',
      how: 'The new fine\'s time starts in January; its recordedAt is June. appliesAt and knownAt answer the two questions separately. The earlier fine ends where the new one begins (a superseded end), so the change also reaches back.',
      addressedBy: 'SPEC.md §6.4, §8.3, §12.4',
    },
    {
      need: 'A value that changed because of an event (the amendment)',
      handling: 'direct',
      how: 'The new fine carries lineage results-from the amendment occurrence.',
      addressedBy: 'SPEC.md §6.7',
    },
    {
      need: 'A commencement "thirty days after royal assent"',
      handling: 'workaround',
      how: 'The commencement occurrence states the worked-out date, with the wording kept as the original value in provenance. If the assent date were corrected, the commencement would not move with it.',
      addressedBy: 'Not specified (SPEC.md §21): relative time, including anchoring a boundary to a record of another kind',
    },
    {
      need: 'The text of the act as it stood on a date (a consolidated version)',
      handling: 'workaround',
      how: 'Not modelled: provisions would be entities with their own text observations and in-force relationships. Assembling a consolidated text is an application task.',
      addressedBy: 'By design: application assembly over records',
    },
  ],
};
