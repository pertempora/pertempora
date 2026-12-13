/**
 * Nonlinear recording: when something happened is a different fact from when
 * it was recorded, and from when someone learned of it. Two original stories:
 *
 * 1. An oral-history interview. A grandmother, Hana, tells her life out of
 *    order. Each memory is an occurrence placed at its own time. Its
 *    recording time is when she told it, so the interview's order is kept beside
 *    the chronology, and a photograph made in 1961 joins the story in 2026.
 * 2. The timeline brief's regression case. A naturalist observes a tree on
 *    Monday and logs it on Wednesday (her notebook gives the day, not the
 *    hour) with a tentative species. On Friday evening she corrects the
 *    identification. The observation stays on Monday; what was known changes
 *    during Wednesday and on Friday.
 *
 * Occurrence `time`, observation `observedAt`, envelope `recordedAt` (a
 * temporal position, so a day is enough), source `created` and same-party
 * `corrects` carry it; `knownAt` answers "what was on record then".
 * All people and data are synthetic.
 */
import {
  CLASSIFICATION, bounds, calendar, classificationsOf, compare, instant, knownAt, local, point,
  type Dataset, type ObservationRecord, type OccurrenceRecord, type TemporalPosition, type TemporalRecord, type TypeDefinition,
} from '../../implementations/typescript/src/index.ts';
import { byId, classify, describe, ofType, type Example } from '../example.ts';

const ns = 'org.example.memory';
const v = '1.0.0';
const t = (name: string) => ({ id: `${ns}.${name}`, version: v });
const taxa = 'org.example.taxa';

const definitions: TypeDefinition[] = [
  { id: `${ns}.person`, version: v, kind: 'entity' },
  { id: `${ns}.tree`, version: v, kind: 'entity' },
  { id: `${ns}.recording`, version: v, kind: 'source', descriptions: { en: 'An audio recording of an interview.' } },
  { id: `${ns}.photograph`, version: v, kind: 'source' },
  {
    // Something that happened in a life, as told. What kind of event it is, is in its label and the speaker's words.
    id: `${ns}.life-event`, version: v, kind: 'occurrence',
    roles: [{ id: 'subject', cardinality: { min: 1 }, types: [`${ns}.person`] }],
  },
  {
    // When someone came upon a source: part of their experience, not of the source's history.
    id: `${ns}.discovery`, version: v, kind: 'occurrence', temporal: { extentKinds: ['point', 'window'] },
    roles: [
      { id: 'finder', cardinality: { min: 1 }, types: [`${ns}.person`] },
      { id: 'found', cardinality: { min: 1, max: 1 }, recordKinds: ['source'] },
    ],
  },
  { id: `${ns}.girth`, version: v, kind: 'observation', semantics: { valueKinds: ['quantity'], unit: 'cm', seriesType: 'gauge', subject: { types: [`${ns}.tree`] } } },
];

const interviewDay = (hhmm: string) => instant(`2026-11-14T${hhmm}:00Z`);

/** A memory: the occurrence at its own time, recorded at the moment it was told. */
const memory = (id: string, label: string, at: string, toldAt: string, words: string): OccurrenceRecord => ({
  id, kind: 'occurrence', type: t('life-event'), basis: 'reported', label, time: point(calendar(at)),
  participants: [{ recordId: 'hana', role: 'subject' }],
  recordedAt: interviewDay(toldAt),
  provenance: { sourceIds: ['interview'], method: 'recollected', assertedBy: 'hana', original: { value: words } },
});

/** A species identification: a classification in an external scheme, attributed to the naturalist. */
const identification = (id: string, species: string, recordedAt: TemporalPosition, extra: Partial<ObservationRecord> = {}): ObservationRecord => ({
  id, kind: 'observation', type: { ...CLASSIFICATION }, basis: 'reported', subjectId: 'oak-17',
  time: { kind: 'subject' }, value: { kind: 'category', scheme: taxa, value: species },
  observedAt: calendar('2026-05-11'), recordedAt, ...extra,
});

const monday = local('2026-05-11T10:20', 'Europe/London');
/** Logged on Wednesday: the notebook gives the day only. */
const wednesday = calendar('2026-05-13');
const fridayEvening = instant('2026-05-15T17:30Z');
/** Days are compared with instants in the naturalist's time zone. */
const london = { timeZone: 'Europe/London' };
const moments = {
  'wednesday noon': instant('2026-05-13T11:00Z'),
  'thursday morning': instant('2026-05-14T08:00Z'),
  'friday night': instant('2026-05-15T21:00Z'),
};

const records: TemporalRecord[] = [
  // 1. The interview
  { id: 'interview', kind: 'source', basis: 'reported', label: 'Interview with Hana, part 1', created: point(calendar('2026-11-14')), recordedAt: interviewDay('15:10') },
  classify('interview', t('recording')),
  { id: 'hana', kind: 'entity', basis: 'reported', label: 'Hana' },
  { id: 'kai', kind: 'entity', basis: 'reported', label: 'Kai, her grandson' },
  classify('hana', t('person')),
  classify('kai', t('person')),
  // In the order she told them.
  memory('married', 'Married Tomas', '1961', '14:02', 'We married the summer Tomas came back.'),
  memory('cannery', 'Started at the cannery', '1958', '14:09', 'I was seventeen when I started at the cannery.'),
  memory('first-child', 'First child born', '1963-04', '14:15', 'Your mother came in April, two years after.'),
  memory('moved', 'Moved to the coast', '1961', '14:21', 'We moved to the coast that same year. Before or after the wedding? I could not tell you.'),
  memory('left-school', 'Left school', '1955', '14:30', 'I left school at fourteen.'),
  memory('born', 'Born', '1941', '14:38', 'I was born in forty-one, in the winter.'),
  // A wedding photograph, made in 1961, found in a box after the interview.
  { id: 'wedding-photo', kind: 'source', basis: 'reported', label: 'Wedding photograph', created: point(calendar('1961')), recordedAt: instant('2026-11-20T09:15Z') },
  classify('wedding-photo', t('photograph')),
  {
    id: 'photo-found', kind: 'occurrence', type: t('discovery'), basis: 'reported', time: point(calendar('2026-11-20')),
    participants: [{ recordId: 'kai', role: 'finder' }, { recordId: 'wedding-photo', role: 'found' }],
    relatedRecordIds: ['married'], recordedAt: instant('2026-11-20T09:15Z'),
  },

  // 2. The tree
  { id: 'oak-17', kind: 'entity', basis: 'reported', label: 'Oak by the north gate', recordedAt: wednesday },
  classify('oak-17', t('tree'), { recordedAt: wednesday, provenance: { assertedBy: 'rin' } }),
  describe('oak-17', t('girth'), { kind: 'quantity', value: '212', unit: 'cm' }, {
    id: 'oak-17.girth.1', time: point(monday), observedAt: monday, recordedAt: wednesday, provenance: { assertedBy: 'rin', method: 'measured' },
  }),
  identification('oak-17.species.1', 'quercus-robur', wednesday, { provenance: { assertedBy: 'rin', method: 'field identification', procedure: 'Tentative: from the bark and overall shape' } }),
  identification('oak-17.species.2', 'quercus-petraea', fridayEvening, {
    lineage: [{ recordId: 'oak-17.species.1', relation: 'corrects' }],
    provenance: { assertedBy: 'rin', method: 'field identification', procedure: 'Rechecked from photographs: stalkless acorns, long leaf stalks' },
  }),
];

const memories = (d: Dataset) => ofType(d, 'occurrence', `${ns}.life-event`);
const year = (o: OccurrenceRecord) => (o.time.kind === 'point' && o.time.position.kind === 'calendar' ? o.time.position.value : '?');
const earliest = (o: OccurrenceRecord) => { const b = bounds(o.time).earliest; return b.kind === 'known' ? b.position.value : ''; };

/** The records definitely on record at a moment, and not withdrawn by their own party by then. */
const known = (d: Dataset, at: TemporalPosition) => d.records.filter(r => knownAt(r, at, d.records, london).result === 'definite');
const valueOf = (position: unknown) => (position as { value: string }).value;
const species = (records: Dataset['records']) =>
  classificationsOf('oak-17', records).filter(c => c.value.kind === 'category' && c.value.scheme === taxa).map(c => (c.value as { value: string }).value);

export const example: Example = {
  name: 'nonlinear-recording',
  summary: 'When something happened, when it was told or recorded, and when it was found: an interview told out of order, a late-found photograph, and a corrected identification.',
  definitions,
  records,
  invalid: [{
    description: 'a recording time written as bare text (recordedAt is a temporal position)',
    code: 'invalid-recording-time',
    records: [{ ...(records.find(r => r.id === 'oak-17') as TemporalRecord), recordedAt: '2026-05-13T18:00Z' as unknown as TemporalPosition }],
  }],
  queries: [
    {
      question: 'Hana\'s life in the order it happened, and how sure each step is',
      run: d => {
        const sorted = [...memories(d)].sort((a, b) => earliest(a).localeCompare(earliest(b)) || a.id.localeCompare(b.id));
        return sorted.map((o, i) => {
          const previous = sorted[i - 1];
          const after = previous && o.time.kind === 'point' && previous.time.kind === 'point' ? compare(previous.time.position, o.time.position).before : 'first';
          return `${year(o)} ${o.label} (${after})`;
        });
      },
      // Sorted by earliest possible time, ties broken by id. "possible" marks a step whose order is not known:
      // the wedding and the move both happened in 1961, and she could not say which came first.
      expected: [
        '1941 Born (first)',
        '1955 Left school (definite)',
        '1958 Started at the cannery (definite)',
        '1961 Married Tomas (definite)',
        '1961 Moved to the coast (possible)',
        '1963-04 First child born (definite)',
      ],
    },
    {
      question: 'The same memories in the order she told them',
      run: d => [...memories(d)].sort((a, b) => valueOf(a.recordedAt).localeCompare(valueOf(b.recordedAt))).map(o => `${valueOf(o.recordedAt).slice(11, 16)} ${o.label}`),
      expected: ['14:02 Married Tomas', '14:09 Started at the cannery', '14:15 First child born', '14:21 Moved to the coast', '14:30 Left school', '14:38 Born'],
    },
    {
      question: 'Did they marry before moving to the coast?',
      run: d => {
        const at = (id: string) => { const o = byId(d, id) as OccurrenceRecord; if (o.time.kind !== 'point') throw new Error('shape'); return o.time.position; };
        return compare(at('married'), at('moved'));
      },
      // A tie-breaker orders the list; it never makes the order known.
      expected: { before: 'possible', equal: 'possible', after: 'possible' },
    },
    {
      question: 'The wedding photograph: made, found, recorded',
      run: d => {
        const photo = byId(d, 'wedding-photo') as { created?: { kind: string; position?: { value: string } } };
        const found = ofType(d, 'occurrence', `${ns}.discovery`).find(o => o.participants?.some(p => p.recordId === 'wedding-photo'))!;
        return {
          made: photo.created?.position?.value, foundBy: found.participants!.find(p => p.role === 'finder')!.recordId,
          found: found.time.kind === 'point' ? (found.time.position as { value: string }).value : '?',
          recorded: valueOf(byId(d, 'wedding-photo').recordedAt), about: found.relatedRecordIds,
        };
      },
      // When it happened and when it became part of someone's experience are different facts.
      expected: { made: '1961', foundBy: 'kai', found: '2026-11-20', recorded: '2026-11-20T09:15Z', about: ['married'] },
    },
    {
      question: 'Was each tree record on record at Wednesday noon, Thursday morning and Friday night?',
      run: d => Object.fromEntries(Object.entries(moments).map(([name, at]) => [name, Object.fromEntries(
        d.records.filter(r => r.kind === 'observation' && (r as ObservationRecord).subjectId === 'oak-17' && (r as ObservationRecord).observedAt !== undefined)
          .map(r => [r.id, knownAt(r, at, d.records, london).result]))])),
      // Logged "on Wednesday": at noon that day it may or may not have been written yet. By Thursday it was.
      // On Friday night the first identification is no longer on record: its author corrected it.
      // Observed on Monday throughout: what was known moves, when it was observed does not.
      expected: {
        'wednesday noon': { 'oak-17.girth.1': 'possible', 'oak-17.species.1': 'possible', 'oak-17.species.2': 'impossible' },
        'thursday morning': { 'oak-17.girth.1': 'definite', 'oak-17.species.1': 'definite', 'oak-17.species.2': 'impossible' },
        'friday night': { 'oak-17.girth.1': 'definite', 'oak-17.species.1': 'impossible', 'oak-17.species.2': 'definite' },
      },
    },
    {
      question: 'Which species did the notebook say, as known at each moment?',
      run: d => ({ ...Object.fromEntries(Object.entries(moments).map(([name, at]) => [name, species(known(d, at))])), now: species(d.records) }),
      // Her own correction withdraws her earlier identification; it is kept, not deleted.
      expected: { 'wednesday noon': [], 'thursday morning': ['quercus-robur'], 'friday night': ['quercus-petraea'], now: ['quercus-petraea'] },
    },
    {
      question: 'The identification history, in recording order',
      run: d => {
        const current = new Set(classificationsOf('oak-17', d.records).map(c => c.id));
        return d.records.filter((r): r is ObservationRecord => r.kind === 'observation' && (r as ObservationRecord).subjectId === 'oak-17' && (r as ObservationRecord).type.id === CLASSIFICATION.id)
          .filter(c => c.value.kind === 'category' && c.value.scheme === taxa)
          .sort((a, b) => compare(a.recordedAt!, b.recordedAt!, london).before === 'definite' ? -1 : 1)
          .map(c => `${valueOf(c.recordedAt)} ${(c.value as { value: string }).value}: ${current.has(c.id) ? 'current' : 'withdrawn by its author'}`);
      },
      expected: ['2026-05-13 quercus-robur: withdrawn by its author', '2026-05-15T17:30Z quercus-petraea: current'],
    },
  ],
  gaps: [
    {
      need: 'Occurrence time, observation time, recording time and discovery time as separate facts (Memento, the late-found photograph)',
      handling: 'direct',
      how: 'Occurrence time, observedAt, recordedAt, a source\'s created, and a discovery occurrence that relates a person to the source. A correction by the same party excludes the earlier identification but keeps it, so the recording view can show both.',
      addressedBy: 'SPEC.md §5.7, §6.4, §12.2',
    },
    {
      need: '"What was known at a time": the notebook as of Thursday morning',
      handling: 'direct',
      how: 'knownAt(record, position, records), four-valued: possible within a day-precision recording time or without one, impossible once its own party has corrected, restated or withdrawn it.',
      addressedBy: 'SPEC.md §12.4',
    },
    {
      need: 'An authored reveal order (the order a film or a story presents events)',
      handling: 'workaround',
      how: 'recordedAt reproduces the order of telling only because each memory was entered as it was told. An order chosen by an author, independent of when anything was entered, is application data: an integer in extensions, or the application\'s own ordering.',
      addressedBy: 'By design: application ordering',
    },
    {
      need: 'A recording time known only to the day ("logged on Wednesday")',
      handling: 'direct',
      how: 'recordedAt is a temporal position, so calendar("2026-05-13") says "on Wednesday" without inventing a time, and knownAt answers possible during that day.',
      addressedBy: 'SPEC.md §6.4',
    },
  ],
};
