/**
 * Software releases (fictional library): releases at exact instants, a
 * release line's support status from active to maintenance, an end-of-life
 * date planned, postponed and planned again, a dependency replaced, a fork,
 * and a promised maintenance window in calendar months.
 */
import {
  appliesAt, calendar, compareDuration, holdsAt, instant, interval, point,
  type Dataset, type ObservationRecord, type OccurrenceRecord, type TemporalRecord, type TypeDefinition,
} from '../../implementations/typescript/src/index.ts';
import { classify, describe, ofType, type Example } from '../example.ts';

const ns = 'org.example.packages';
const v = '1.0.0';
const t = (name: string) => ({ id: `${ns}.${name}`, version: v });
const day = calendar;
const maintainers = { assertedBy: 'quill maintainers' };

const definitions: TypeDefinition[] = [
  { id: `${ns}.package`, version: v, kind: 'entity' },
  { id: `${ns}.release-line`, version: v, kind: 'entity' },
  {
    id: `${ns}.support`, version: v, kind: 'observation',
    semantics: { valueKinds: ['category'], seriesType: 'state', concurrentMax: 1, categories: { closed: true, codes: { active: {}, maintenance: {} } }, subject: { types: [`${ns}.release-line`] } },
  },
  { id: `${ns}.release`, version: v, kind: 'occurrence', roles: [{ id: 'line', types: [`${ns}.release-line`] }] },
  { id: `${ns}.end-of-life`, version: v, kind: 'occurrence', roles: [{ id: 'line', types: [`${ns}.release-line`] }] },
  {
    id: `${ns}.depends-on`, version: v, kind: 'relationship', directionality: 'directed',
    roles: [{ id: 'dependent', cardinality: { min: 1, max: 1 }, types: [`${ns}.release-line`] }, { id: 'dependency', cardinality: { min: 1, max: 1 }, types: [`${ns}.package`] }],
    temporal: { validity: 'required', maxValidityExtents: 1 },
  },
];

const release = (id: string, when: string, label: string): OccurrenceRecord => ({
  id, kind: 'occurrence', type: t('release'), basis: 'reported', time: point(instant(when)), label, provenance: maintainers,
  participants: [{ recordId: 'quill-2', role: 'line' }],
});
const status = (id: string, code: string, from: string, end: 'superseded' | string) =>
  describe('quill-2', t('support'), { kind: 'category', value: code }, { id, time: interval(day(from), end === 'superseded' ? { kind: 'superseded' } : { kind: 'unknown', includes: day(end) }), provenance: maintainers });
const endOfLife = (id: string, date: string, recorded: string, extra: Partial<OccurrenceRecord> = {}): OccurrenceRecord => ({
  id, kind: 'occurrence', type: t('end-of-life'), basis: 'planned', time: point(day(date)), provenance: maintainers, recordedAt: day(recorded),
  participants: [{ recordId: 'quill-2', role: 'line' }], ...extra,
});

const records: TemporalRecord[] = [
  { id: 'quill', kind: 'entity', basis: 'reported', label: 'quill' },
  // A fork: a new package that derives from the old one, not the same one.
  { id: 'quill-ng', kind: 'entity', basis: 'reported', label: 'quill-ng', lineage: [{ recordId: 'quill', relation: 'derives-from' }] },
  { id: 'inkparse', kind: 'entity', basis: 'reported', label: 'inkparse' },
  { id: 'fastink', kind: 'entity', basis: 'reported', label: 'fastink' },
  ...['quill', 'quill-ng', 'inkparse', 'fastink'].map(id => classify(id, t('package'))),
  { id: 'quill-2', kind: 'entity', basis: 'reported', label: 'quill 2.x' },
  classify('quill-2', t('release-line')),

  release('quill-2.0.0', '2023-05-10T14:03:22.000Z', 'quill 2.0.0'),
  release('quill-2.4.0', '2024-08-01T09:30:00.000Z', 'quill 2.4.0: replaces inkparse with fastink'),
  status('quill-2.active', 'active', '2023-05-10', 'superseded'),
  status('quill-2.maintenance', 'maintenance', '2025-09-01', '2026-12-01'),

  // End of life: planned, postponed (the plan cancelled), and planned again.
  endOfLife('eol-plan-1', '2027-05-10', '2025-09-01'),
  endOfLife('eol-plan-2', '2027-11-10', '2026-06-15', { lineage: [{ recordId: 'eol-plan-1', relation: 'cancels' }] }),

  ...[['inkparse', '2023-05-10', '2024-08-01'], ['fastink', '2024-08-01', undefined]].map(([dep, from, to]): TemporalRecord => ({
    id: `quill-2-uses-${dep}`, kind: 'relationship', type: t('depends-on'), basis: 'reported', provenance: maintainers,
    participants: [{ recordId: 'quill-2', role: 'dependent' }, { recordId: dep!, role: 'dependency' }],
    validity: [interval(day(from!), to ? day(to) : { kind: 'unknown', includes: day('2026-12-01') })],
  })),
];

export const example: Example = {
  name: 'software-releases',
  summary: 'Releases at exact instants, support that moves from active to maintenance, a postponed end of life, a replaced dependency and a fork.',
  definitions,
  records,
  invalid: [
    {
      description: 'two support statuses at once (active given a fixed end that overlaps maintenance)',
      code: 'concurrent-states', severity: 'warning',
      records: [status('quill-2.active', 'active', '2023-05-10', '2025-12-01')],
    },
  ],
  queries: [
    {
      question: 'What was quill 2.x\'s support status in 2024 and in 2026?',
      run: d => Object.fromEntries(['2024-06-01', '2026-06-01'].map(date => [date, ofType(d, 'observation', `${ns}.support`)
        .filter(o => appliesAt(o, day(date), d.records).result === 'definite').map(o => (o.value as { value: string }).value)])),
      expected: { '2024-06-01': ['active'], '2026-06-01': ['maintenance'] },
    },
    {
      question: 'When is quill 2.x planned to reach end of life, and has it?',
      run: d => {
        const eol = ofType(d, 'occurrence', `${ns}.end-of-life`);
        const cancelled = new Set(eol.flatMap(o => (o.lineage ?? []).filter(l => l.relation === 'cancels').map(l => l.recordId)));
        return {
          plannedFor: eol.filter(o => o.basis === 'planned' && !cancelled.has(o.id)).map(o => (o.time as { position: { value: string } }).position.value),
          cancelled: [...cancelled],
          // A plan never becomes history because its date passed; only a reported end of life would say it happened.
          happened: eol.filter(o => o.basis === 'reported').length,
        };
      },
      expected: { plannedFor: ['2027-11-10'], cancelled: ['eol-plan-1'], happened: 0 },
    },
    {
      question: 'Which parser did quill 2.x use in early 2024, and in 2025?',
      run: d => Object.fromEntries(['2024-02-01', '2025-02-01'].map(date => [date, ofType(d, 'relationship', `${ns}.depends-on`)
        .filter(r => holdsAt(r.validity, day(date)) === 'definite').map(r => r.participants.find(p => p.role === 'dependency')!.recordId)])),
      expected: { '2024-02-01': ['inkparse'], '2025-02-01': ['fastink'] },
    },
    {
      question: 'Is a promised maintenance window of 18 months longer than 540 days?',
      run: () => compareDuration('P18M', { value: '540', unit: 'd' }),
      // Eighteen calendar months are 546 to 549 days, wherever they start.
      expected: { less: 'impossible', equal: 'impossible', greater: 'definite' },
    },
    {
      question: 'Where did quill-ng come from?',
      run: d => (d.records.find(r => r.id === 'quill-ng') as TemporalRecord).lineage,
      expected: [{ recordId: 'quill', relation: 'derives-from' }],
    },
  ],
  gaps: [
    {
      need: 'Support status that holds until the next one begins',
      handling: 'direct',
      how: 'A state series whose first status has a superseded end.',
      addressedBy: 'SPEC.md §8.3, §10.4',
    },
    {
      need: 'An end of life planned, postponed and planned again',
      handling: 'direct',
      how: 'Planned occurrences; the second cancels the first. Neither becomes history when its date passes.',
      addressedBy: 'SPEC.md §6.5, §6.7',
    },
    {
      need: 'A dependency replaced in a release',
      handling: 'direct',
      how: 'Two depends-on relationships with consecutive validity.',
      addressedBy: 'SPEC.md §7.6',
    },
    {
      need: 'A fork',
      handling: 'direct',
      how: 'A new package entity with lineage derives-from the original. Lineage asserts no identity.',
      addressedBy: 'SPEC.md §6.7',
    },
    {
      need: 'A maintenance window promised in calendar months',
      handling: 'direct',
      how: 'compareDuration compares P18M with a fixed number of days, four-valued.',
      addressedBy: 'SPEC.md §9.4',
    },
    {
      need: 'Version ranges ("^2.1") and which release satisfied them',
      handling: 'workaround',
      how: 'Not temporal information; a version range would be a text or structured value in the application\'s vocabulary.',
      addressedBy: 'By design: application vocabulary',
    },
  ],
};
