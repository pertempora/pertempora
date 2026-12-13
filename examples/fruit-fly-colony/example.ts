/**
 * Fruit fly colony: lives measured in days. One fly in each of three vials
 * kept at 18, 25 and 29 °C passes through egg, larva, pupa and adult; a
 * daughter of the 25 °C fly overlaps her mother's adult life, like the family
 * spreadsheet's overlapping school years at a smaller scale.
 *
 * Stages are a state series with superseded ends: each stage holds until the
 * next begins, so two stages share one boundary even when the transition is
 * known only to the twelve hours between checks. The adult stage, with no next
 * stage, ends with the fly's own lifecycle.
 *
 * Lifespans are counted as in a lifespan assay: flies are checked at 08:00 and
 * 20:00, so a death is known to within the twelve hours between the last check
 * a fly was seen alive and the check it was found dead. A fly that escapes is
 * censored, not dead: its lifecycle ends unknown, after its last sighting. So
 * does the daughter's, still alive when the study ends. The two look the same
 * in the data; why each is censored is recorded in provenance.
 *
 * Developmental timings are synthetic and illustrative, roughly in line with
 * the commonly cited 7 days (29 °C) to 19 days (18 °C) from egg to adult; no
 * experimental result is claimed.
 */
import {
  EXISTENCE, appliesAt, between, bounded, duration, existsAt, existsDuring, instant, interval, point, quantity, type InstantPosition,
  type Dataset, type ObservationRecord, type TemporalPosition, type TemporalRecord, type TypeDefinition,
} from '../../implementations/typescript/src/index.ts';
import { byId, classify, ofType, type Example } from '../example.ts';

const ns = 'org.example.drosophila';
const v = '1.0.0';
const t = (name: string) => ({ id: `${ns}.${name}`, version: v });

const definitions: TypeDefinition[] = [
  { id: `${ns}.fly`, version: v, kind: 'entity' },
  { id: `${ns}.vial`, version: v, kind: 'entity' },
  {
    id: `${ns}.stage`, version: v, kind: 'observation',
    semantics: {
      valueKinds: ['category'], seriesType: 'state', interpolation: 'step', concurrentMax: 1,
      categories: { closed: true, codes: { egg: {}, larva: {}, pupa: {}, adult: {} } },
      subject: { types: [`${ns}.fly`] },
    },
  },
  {
    // The incubator's setting for the vial, for as long as the vial is in use. A setting, not a reading.
    id: `${ns}.setpoint`, version: v, kind: 'observation',
    semantics: { valueKinds: ['quantity'], unit: 'Cel', seriesType: 'state', subject: { types: [`${ns}.vial`] } },
  },
  {
    // A thermometer reading: a sample, never carried forward.
    id: `${ns}.temperature`, version: v, kind: 'observation',
    semantics: { valueKinds: ['quantity'], unit: 'Cel', seriesType: 'gauge', interpolation: 'none', subject: { types: [`${ns}.vial`] } },
  },
  {
    id: `${ns}.reared-in`, version: v, kind: 'relationship', directionality: 'directed',
    roles: [{ id: 'fly', cardinality: { min: 1, max: 1 }, types: [`${ns}.fly`] }, { id: 'vial', cardinality: { min: 1, max: 1 }, types: [`${ns}.vial`] }],
    temporal: { validity: 'optional' },
  },
  {
    id: `${ns}.parent-of`, version: v, kind: 'relationship', directionality: 'directed',
    roles: [{ id: 'parent', cardinality: { min: 1, max: 1 }, types: [`${ns}.fly`] }, { id: 'offspring', cardinality: { min: 1, max: 1 }, types: [`${ns}.fly`] }],
    temporal: { validity: 'forbidden' },
  },
];

/** Day n of the experiment (day 0 = 2026-03-02), at a lab-clock hour (UTC), exact to the millisecond. */
const day = (n: number, hh = '12'): InstantPosition => {
  const date = new Date(Date.UTC(2026, 2, 2 + n));
  return instant(`${date.toISOString().slice(0, 10)}T${hh}:00:00.000Z`);
};
/** A change seen at a check but not before it: between the previous check (20:00 the day before, or 08:00) and this one. */
const seenAtMorningCheck = (n: number) => bounded(between(day(n - 1, '20'), day(n, '08')));
const seenAtEveningCheck = (n: number) => bounded(between(day(n, '08'), day(n, '20')));
type Start = ReturnType<typeof bounded>;

/**
 * How a fly's record ends: found dead at a check (the end lies between the last check it was seen alive and
 * that one), or censored after a last sighting, for a stated reason (escaped, or alive when the study ended).
 */
type Fate = { foundDead: Start } | { censored: InstantPosition; reason: string; leftVial?: Start };

/** One fly: its lifecycle, its stages (each held until the next), and its vial. */
function fly(id: string, label: string, vial: string, laid: Start, hatch: Start, pupate: Start, eclose: Start, fate: Fate): TemporalRecord[] {
  const stage = (name: string, start: Start): ObservationRecord => ({
    id: `${id}.${name}`, kind: 'observation', type: t('stage'), basis: 'reported', subjectId: id,
    time: interval(start, { kind: 'superseded' }), value: { kind: 'category', value: name }, provenance: { method: 'observed at check' },
  });
  return [
    { id, kind: 'entity', basis: 'reported', label },
    classify(id, t('fly')),
    {
      // Exists from laying. Found dead: the end is between two checks. Censored: unknown, after the last sighting.
      id: `${id}.existence`, kind: 'observation', type: { ...EXISTENCE }, basis: 'reported', subjectId: id,
      time: interval(laid, 'foundDead' in fate ? fate.foundDead : { kind: 'unknown', includes: fate.censored }),
      value: { kind: 'category', value: 'lifecycle' },
      provenance: 'foundDead' in fate ? { method: 'scheduled checks', procedure: 'Found dead at a check' } : { method: 'scheduled checks', procedure: fate.reason },
    },
    stage('egg', laid), stage('larva', hatch), stage('pupa', pupate), stage('adult', eclose),
    {
      // In the vial from laying until death, until it escaped, or (still alive) to beyond the last check.
      id: `${id}.vial`, kind: 'relationship', type: t('reared-in'), basis: 'reported',
      validity: [interval(laid, 'foundDead' in fate ? fate.foundDead : fate.leftVial ?? { kind: 'unknown', includes: fate.censored })],
      participants: [{ recordId: id, role: 'fly' }, { recordId: vial, role: 'vial' }],
    },
  ];
}

const vial = (id: string, celsius: string): TemporalRecord[] => [
  { id, kind: 'entity', basis: 'reported', label: `Vial at ${celsius} °C` },
  classify(id, t('vial')),
  {
    id: `${id}.existence`, kind: 'observation', type: { ...EXISTENCE }, basis: 'reported', subjectId: id,
    time: interval(day(0, '07'), day(60, '07')), value: { kind: 'category', value: 'lifecycle' },
  },
  {
    id: `${id}.setpoint`, kind: 'observation', type: t('setpoint'), basis: 'reported', subjectId: id,
    time: { kind: 'subject' }, value: quantity(celsius, 'Cel'),
  },
];

/** Laid in the two-hour laying window on day 0. */
const laidDay0 = bounded(between(day(0, '08'), day(0, '10')));

const records: TemporalRecord[] = [
  ...vial('vial-18', '18'), ...vial('vial-25', '25'), ...vial('vial-29', '29'),
  {
    id: 'vial-25.temperature.d5', kind: 'observation', type: t('temperature'), basis: 'reported', subjectId: 'vial-25',
    time: point(day(5, '08')), value: quantity('24.6', 'Cel'), provenance: { method: 'measured' },
  },
  // Alive at the evening check on day 40, found dead the next morning.
  ...fly('fly-18', 'F18', 'vial-18', laidDay0, seenAtMorningCheck(2), seenAtEveningCheck(10), seenAtMorningCheck(19), { foundDead: seenAtMorningCheck(41) }),
  // Seen at the morning check on day 30, then escaped while being moved to fresh food: censored.
  ...fly('fly-25', 'F25', 'vial-25', laidDay0, seenAtMorningCheck(1), seenAtEveningCheck(5), seenAtMorningCheck(10),
    { censored: day(30, '08'), reason: 'Escaped during the transfer to fresh food on day 30; fate unknown', leftVial: bounded(between(day(30, '08'), day(30, '10'))) }),
  // Alive at the morning check on day 21, found dead that evening.
  ...fly('fly-29', 'F29', 'vial-29', laidDay0, seenAtMorningCheck(1), seenAtEveningCheck(4), seenAtMorningCheck(7), { foundDead: seenAtEveningCheck(21) }),
  // F25's daughter: laid in the same vial on day 13, between the morning and evening checks; alive when the study ended.
  ...fly('fly-25b', 'F25 daughter', 'vial-25', seenAtEveningCheck(13), seenAtMorningCheck(14), seenAtEveningCheck(18), seenAtMorningCheck(23),
    { censored: day(45, '20'), reason: 'Alive at the final check on day 45, when the study ended' }),
  {
    id: 'fly-25-daughter', kind: 'relationship', type: t('parent-of'), basis: 'reported', validity: [],
    participants: [{ recordId: 'fly-25', role: 'parent' }, { recordId: 'fly-25b', role: 'offspring' }],
  },
];

const stages = (d: Dataset, flyId: string) => ofType(d, 'observation', `${ns}.stage`).filter(o => o.subjectId === flyId);
const code = (o: ObservationRecord) => (o.value.kind === 'category' ? o.value.value : '?');
/** Each stage that applies at a position, with how certainly; stages that cannot apply are left out. */
function stageAt(d: Dataset, flyId: string, at: TemporalPosition) {
  return Object.fromEntries(stages(d, flyId).map(o => [code(o), appliesAt(o, at, d.records).result] as const).filter(([, r]) => r !== 'impossible'));
}
const startOf = (d: Dataset, id: string) => { const o = byId(d, id) as ObservationRecord; if (o.time.kind !== 'interval') throw new Error('shape'); return o.time.start; };
/** The fly's existence assertions, as exists at and exists during take them. */
const lifecycle = (d: Dataset, flyId: string) => ofType(d, 'observation', EXISTENCE.id).filter(o => o.subjectId === flyId);
const alive = (d: Dataset, flyId: string, at: TemporalPosition) => existsAt(lifecycle(d, flyId), at).assertions[0]!.result;
const hours = (ms: number | string) => (typeof ms === 'number' ? ms / 3_600_000 : ms);

export const example: Example = {
  name: 'fruit-fly-colony',
  summary: 'Lives measured in days: stages that hold until the next begins, development at three temperatures, and overlapping generations.',
  definitions,
  records,
  invalid: [
    {
      description: 'a stage outside the closed vocabulary ("imago")',
      code: 'category-code',
      records: [{ ...(records.find(r => r.id === 'fly-29.adult') as ObservationRecord), value: { kind: 'category', value: 'imago' } }],
    },
    {
      description: 'a thermometer reading said to hold until superseded (a gauge sample)',
      code: 'superseded-not-permitted',
      records: [{ ...(records.find(r => r.id === 'vial-25.temperature.d5') as ObservationRecord), time: interval(day(5, '08'), { kind: 'superseded' }) }],
    },
    {
      description: 'a larval stage that also ends at a fixed time while the pupa stage begins (two stages may overlap)',
      code: 'concurrent-states-possible', severity: 'warning',
      records: [{ ...(records.find(r => r.id === 'fly-25.larva') as ObservationRecord), time: interval(seenAtMorningCheck(1), bounded(day(5, '20'))) }],
    },
  ],
  queries: [
    {
      question: 'Same age, different stages: what was each day-0 fly on day 8 at noon?',
      run: d => Object.fromEntries(['fly-18', 'fly-25', 'fly-29'].map(id => [id, stageAt(d, id, day(8))])),
      expected: { 'fly-18': { larva: 'definite' }, 'fly-25': { pupa: 'definite' }, 'fly-29': { adult: 'definite' } },
    },
    {
      question: 'During F25\'s pupation window (day 5, between checks): larva or pupa?',
      run: d => ({ beforeWindow: stageAt(d, 'fly-25', day(5, '07')), inWindow: stageAt(d, 'fly-25', day(5, '14')), afterWindow: stageAt(d, 'fly-25', day(5, '21')) }),
      // One shared boundary: either may hold inside the window, never both, and no concurrency warning.
      expected: { beforeWindow: { larva: 'definite' }, inWindow: { larva: 'possible', pupa: 'possible' }, afterWindow: { pupa: 'definite' } },
    },
    {
      question: 'Egg to adult, in hours, at each temperature',
      run: d => Object.fromEntries(['fly-29', 'fly-25', 'fly-18'].map(id => {
        const length = duration(interval(startOf(d, `${id}.egg`), startOf(d, `${id}.adult`)));
        return [id, length.kind === 'duration' ? [hours(length.minimum), hours(length.maximum)] : length.kind];
      })),
      // Laid between 08:00 and 10:00 on day 0, emerged between 20:00 and 08:00 the night before the reported day.
      // Shortest: laid at 10:00, emerged at 20:00. Longest: laid at 08:00, emerged at 08:00.
      expected: { 'fly-29': [154, 168], 'fly-25': [226, 240], 'fly-18': [442, 456] },
    },
    {
      question: 'At what temperature was each fly reared?',
      run: d => Object.fromEntries(ofType(d, 'relationship', `${ns}.reared-in`).map(r => {
        const flyId = r.participants.find(p => p.role === 'fly')!.recordId;
        const vialId = r.participants.find(p => p.role === 'vial')!.recordId;
        const setpoint = ofType(d, 'observation', `${ns}.setpoint`).find(o => o.subjectId === vialId)!;
        return [flyId, [setpoint.value, appliesAt(setpoint, day(8), d.records).result]];
      })),
      // The setting applies whenever the vial exists, which its lifecycle records: definite on day 8.
      expected: {
        'fly-18': [{ kind: 'quantity', value: '18', unit: 'Cel' }, 'definite'],
        'fly-25': [{ kind: 'quantity', value: '25', unit: 'Cel' }, 'definite'],
        'fly-29': [{ kind: 'quantity', value: '29', unit: 'Cel' }, 'definite'],
        'fly-25b': [{ kind: 'quantity', value: '25', unit: 'Cel' }, 'definite'],
      },
    },
    {
      question: 'Overlapping generations: on days 15 and 25, what were F25 and her daughter?',
      run: d => Object.fromEntries([15, 25].map(n => [`day ${n}`, { mother: stageAt(d, 'fly-25', day(n)), daughter: stageAt(d, 'fly-25b', day(n)) }])),
      expected: {
        'day 15': { mother: { adult: 'definite' }, daughter: { larva: 'definite' } },
        'day 25': { mother: { adult: 'definite' }, daughter: { adult: 'definite' } },
      },
    },
    {
      question: 'Is F25 still an adult when last seen (day 30, 08:00), and on day 45?',
      run: d => ({ 'day 30': stageAt(d, 'fly-25', day(30, '08')), 'day 45': stageAt(d, 'fly-25', day(45)) }),
      // The adult stage has no next stage, so it ends with her lifecycle: alive when last seen, unknown after.
      expected: { 'day 30': { adult: 'definite' }, 'day 45': { adult: 'possible' } },
    },
    {
      question: 'F29 was seen alive at the morning check on day 21 and found dead at the evening check. Was she alive at 07:00, at 14:00, and at 21:00?',
      run: d => Object.fromEntries(['07', '14', '21'].map(hh => [`${hh}:00`, alive(d, 'fly-29', day(21, hh))])),
      // Death somewhere between the two checks: before them definite, between them possible, after them impossible.
      expected: { '07:00': 'definite', '14:00': 'possible', '21:00': 'impossible' },
    },
    {
      question: 'F25 escaped after the morning check on day 30. Was she alive then, on day 31, and on day 60?',
      run: d => ({ 'day 30, 08:00': alive(d, 'fly-25', day(30, '08')), 'day 31': alive(d, 'fly-25', day(31)), 'day 60': alive(d, 'fly-25', day(60)) }),
      // Censored: alive when last seen, and possibly alive at any time after. Never impossible.
      expected: { 'day 30, 08:00': 'definite', 'day 31': 'possible', 'day 60': 'possible' },
    },
    {
      question: 'Was each fly alive at some time in the week after it was last accounted for?',
      run: d => ({
        'F29, days 22–28': existsDuring(lifecycle(d, 'fly-29'), interval(day(22, '00'), day(29, '00')), 'some').assertions[0]!.result,
        'F25, days 31–37': existsDuring(lifecycle(d, 'fly-25'), interval(day(31, '00'), day(38, '00')), 'some').assertions[0]!.result,
      }),
      expected: { 'F29, days 22–28': 'impossible', 'F25, days 31–37': 'possible' },
    },
    {
      question: 'Survival: on days 25, 42 and 50 at noon, which flies were certainly alive, certainly dead, or unaccounted for (and why)?',
      run: d => Object.fromEntries([25, 42, 50].map(n => {
        const out: Record<string, string[]> = { alive: [], dead: [], unaccounted: [] };
        for (const id of ['fly-18', 'fly-25', 'fly-29', 'fly-25b']) {
          const r = alive(d, id, day(n));
          if (r === 'definite') out.alive!.push(id);
          else if (r === 'impossible') out.dead!.push(id);
          else out.unaccounted!.push(`${id}: ${lifecycle(d, id)[0]!.provenance?.procedure}`);
        }
        return [`day ${n}`, out];
      })),
      expected: {
        'day 25': { alive: ['fly-18', 'fly-25', 'fly-25b'], dead: ['fly-29'], unaccounted: [] },
        'day 42': { alive: ['fly-25b'], dead: ['fly-18', 'fly-29'], unaccounted: ['fly-25: Escaped during the transfer to fresh food on day 30; fate unknown'] },
        // After the study ended, the daughter is censored too: same answer as the escaped fly, different reason.
        'day 50': {
          alive: [], dead: ['fly-18', 'fly-29'],
          unaccounted: ['fly-25: Escaped during the transfer to fresh food on day 30; fate unknown', 'fly-25b: Alive at the final check on day 45, when the study ended'],
        },
      },
    },
  ],
  gaps: [
    {
      need: 'Stages that follow one another, with transitions known only to the twelve hours between checks',
      handling: 'direct',
      how: 'Each stage holds { kind: "superseded" }: until the next stage begins, as one shared boundary. Without it, two independent "between" boundaries would make adjacent stages possibly concurrent (shown by the incomplete variant\'s warning). The last stage ends with the fly\'s recorded lifecycle.',
      addressedBy: 'SPEC.md §8.3 (holding until superseded)',
    },
    {
      need: 'A death known only to the twelve hours between two checks',
      handling: 'direct',
      how: 'The lifecycle ends at a boundary between the last check the fly was seen alive and the check it was found dead. Existence is definite before it, possible between the checks, impossible after; the adult stage ends with it.',
      addressedBy: 'SPEC.md §5.4, §7.2, §8.3',
    },
    {
      need: 'A fly that is lost, or still alive when the study ends (censored)',
      handling: 'workaround',
      how: 'Both end with an unknown boundary that includes the last sighting: definite until then, possible after, never impossible. The data shape is the same for "escaped" and "still alive"; the reason is in the existence\'s provenance, which the core keeps but does not interpret.',
      addressedBy: 'By design: SPEC.md §5.4 (an unknown boundary is not an end); reasons are provenance (§12.1)',
    },
    {
      need: 'Fine time: a whole life in days, transitions to the hour',
      handling: 'direct',
      how: 'Instants exact to the millisecond, with precision kept as written. Durations come back in milliseconds and are reported here in hours. Nothing about the scale is special.',
      addressedBy: 'SPEC.md §5.1, §9.4',
    },
    {
      need: 'A stage as a kind of thing, or as a state of the same fly',
      handling: 'workaround',
      how: 'Modelled as a state series of one entity: the fly keeps its identity through metamorphosis, and only its stage changes. Classifying each stage as a separate type with explicit times would also be valid; the model does not choose, and a shared vocabulary would have to.',
    },
    {
      need: 'Comparing development across conditions (does warmth shorten development?)',
      handling: 'workaround',
      how: 'Each duration is computed per fly and compared by the reader. Inferring a relation between temperature and development is analysis, not representation: by design, out of scope.',
    },
  ],
};
