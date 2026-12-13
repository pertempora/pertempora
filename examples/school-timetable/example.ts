/**
 * School timetable (fictional school in Dublin): a music class every Monday
 * at 09:00 for one spring term. The rule "every Monday" cannot be stated, so
 * the lessons are planned one by one. One lesson is cancelled for staff
 * training and moved to the Wednesday; two have taken place. The clocks go
 * forward on 29 March, so the last lesson is still at 09:00 on the wall but an
 * hour earlier in UTC.
 */
import {
  appliesAt, calendar, instant, interval, local, point,
  type Dataset, type OccurrenceRecord, type TemporalRecord, type TypeDefinition,
} from '../../implementations/typescript/src/index.ts';
import { classify, ofType, type Example } from '../example.ts';

const ns = 'org.example.school';
const v = '1.0.0';
const t = (name: string) => ({ id: `${ns}.${name}`, version: v });
const zone = 'Europe/Dublin';
const office = { assertedBy: 'school office' };

const definitions: TypeDefinition[] = [
  { id: `${ns}.class`, version: v, kind: 'entity' },
  { id: `${ns}.term`, version: v, kind: 'occurrence', roles: [{ id: 'class', types: [`${ns}.class`] }] },
  { id: `${ns}.lesson`, version: v, kind: 'occurrence', roles: [{ id: 'class', types: [`${ns}.class`] }] },
  { id: `${ns}.timetable-change`, version: v, kind: 'occurrence', roles: [{ id: 'class', types: [`${ns}.class`] }] },
];

const lesson = (date: string, basis: 'planned' | 'reported', extra: Partial<OccurrenceRecord> = {}): OccurrenceRecord => ({
  id: `${basis === 'planned' ? 'plan' : 'lesson'}-${date.slice(5)}`, kind: 'occurrence', type: t('lesson'), basis, provenance: office,
  time: interval(local(`${date}T09:00`, zone), local(`${date}T09:50`, zone)),
  participants: [{ recordId: 'music-7', role: 'class' }],
  ...(basis === 'reported' && { lineage: [{ recordId: `plan-${date.slice(5)}`, relation: 'fulfils' }] }), ...extra,
});

const records: TemporalRecord[] = [
  { id: 'music-7', kind: 'entity', basis: 'reported', label: 'Year 7 music' },
  classify('music-7', t('class')),
  {
    id: 'spring-term', kind: 'occurrence', type: t('term'), basis: 'planned', provenance: office, time: interval(calendar('2026-03-02'), calendar('2026-04-03')),
    participants: [{ recordId: 'music-7', role: 'class' }],
    // The rule itself, kept for the application: the core cannot evaluate it.
    extensions: { [ns]: { recurrence: 'FREQ=WEEKLY;BYDAY=MO;BYHOUR=9' } },
  },
  // "Every Monday at 09:00", written out lesson by lesson.
  ...['2026-03-02', '2026-03-09', '2026-03-16', '2026-03-23', '2026-03-30'].map(date => lesson(date, 'planned')),
  {
    id: 'training-day', kind: 'occurrence', type: t('timetable-change'), basis: 'reported', time: point(calendar('2026-03-10')), label: 'Office announces: Monday 16th cancelled for staff training, moved to Wednesday 18th',
    provenance: office, participants: [{ recordId: 'music-7', role: 'class' }], lineage: [{ recordId: 'plan-03-16', relation: 'cancels' }],
  },
  lesson('2026-03-18', 'planned'),
  lesson('2026-03-02', 'reported'),
  lesson('2026-03-09', 'reported'),
];

const lessons = (d: Dataset) => ofType(d, 'occurrence', `${ns}.lesson`);
const linked = (d: Dataset, relation: string) => new Set((d.records as TemporalRecord[]).flatMap(r => (r.lineage ?? []).filter(l => l.relation === relation).map(l => l.recordId)));
const cancelled = (d: Dataset) => linked(d, 'cancels');
const fulfilled = (d: Dataset) => linked(d, 'fulfils');

export const example: Example = {
  name: 'school-timetable',
  summary: 'A weekly lesson written out one by one, a cancelled and moved lesson, lessons that took place, and a clock change during term.',
  definitions,
  records,
  invalid: [
    {
      description: 'a lesson for a class that is not a class (the term)',
      code: 'record-kind',
      records: [lesson('2026-03-23', 'planned', { participants: [{ recordId: 'spring-term', role: 'class' }] })],
    },
  ],
  queries: [
    {
      question: 'Which lessons are still to come after 12 March?',
      run: d => lessons(d).filter(o => o.basis === 'planned' && !cancelled(d).has(o.id) && !fulfilled(d).has(o.id)).map(o => o.id).sort(),
      expected: ['plan-03-18', 'plan-03-23', 'plan-03-30'],
    },
    {
      question: 'How many lessons will the term have?',
      run: d => lessons(d).filter(o => o.basis === 'planned' && !cancelled(d).has(o.id)).length,
      expected: 5,
    },
    {
      question: 'Is 08:30 UTC during the lesson on 23 March, and on 30 March?',
      run: d => Object.fromEntries(['03-23', '03-30'].map(date => [date,
        appliesAt(lessons(d).find(o => o.id === `plan-${date}`)!, instant(`2026-${date}T08:30:00.000Z`), d.records).result])),
      // 09:00 in Dublin is 09:00 UTC before the clocks change and 08:00 UTC after.
      expected: { '03-23': 'impossible', '03-30': 'definite' },
    },
  ],
  gaps: [
    {
      need: 'A lesson every Monday at 09:00',
      handling: 'missing',
      how: 'Recurrence cannot be stated. The lessons are written out one by one, and the rule is kept in an extension for the application; nothing checks that the two agree.',
      addressedBy: 'Not specified (SPEC.md §21): recurrence',
    },
    {
      need: '"Every Monday except holidays" and moved lessons',
      handling: 'direct',
      how: 'With lessons written out, a reported timetable change cancels one plan, and a new planned lesson takes its place. Exceptions to a rule would need the rule.',
      addressedBy: 'SPEC.md §6.5, §6.7',
    },
    {
      need: 'Lessons that took place',
      handling: 'direct',
      how: 'Reported lessons fulfil their plans; a plan never becomes a lesson because its date passed.',
      addressedBy: 'SPEC.md §6.5, §6.7',
    },
    {
      need: 'The same wall-clock time across a clock change',
      handling: 'direct',
      how: 'Lessons are local times in Europe/Dublin, so 09:00 stays 09:00 and its UTC instant moves an hour when summer time starts.',
      addressedBy: 'SPEC.md §5.1, §5.5',
    },
  ],
};
