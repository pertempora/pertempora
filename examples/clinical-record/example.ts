/**
 * Clinical record (fictional patient): a cough that began "about ten days
 * ago", a diagnosis revised by the same doctor after an X-ray, a second
 * opinion that differs, a course of antibiotics with its dose, a note the
 * patient asked to have withdrawn, and a projected end of treatment kept apart
 * from what happened.
 */
import {
  WITHDRAWAL, approximately, bounds, calendar, derive, exclusions, holdsAt, interval, knownAt, point,
  type Dataset, type ObservationRecord, type TemporalExtent, type TemporalRecord, type TypeDefinition,
} from '../../implementations/typescript/src/index.ts';
import { classify, describe, ofType, type Example } from '../example.ts';

const ns = 'org.example.clinic';
const v = '1.0.0';
const t = (name: string) => ({ id: `${ns}.${name}`, version: v });
const day = calendar;
const ito = { assertedBy: 'dr-ito' };
const hale = { assertedBy: 'dr-hale' };

const definitions: TypeDefinition[] = [
  { id: `${ns}.patient`, version: v, kind: 'entity' },
  { id: `${ns}.medicine`, version: v, kind: 'entity' },
  { id: `${ns}.symptom`, version: v, kind: 'observation', semantics: { valueKinds: ['text'], subject: { types: [`${ns}.patient`] } } },
  {
    id: `${ns}.diagnosis`, version: v, kind: 'observation',
    semantics: { valueKinds: ['category'], categories: { closed: true, codes: { bronchitis: {}, pneumonia: {}, asthma: {} } }, subject: { types: [`${ns}.patient`] } },
  },
  { id: `${ns}.note`, version: v, kind: 'observation', semantics: { valueKinds: ['text'], subject: { types: [`${ns}.patient`] } } },
  {
    id: `${ns}.course`, version: v, kind: 'relationship', directionality: 'directed',
    roles: [{ id: 'patient', cardinality: { min: 1, max: 1 }, types: [`${ns}.patient`] }, { id: 'medicine', cardinality: { min: 1, max: 1 }, types: [`${ns}.medicine`] }],
    temporal: { validity: 'required', maxValidityExtents: 1 },
  },
  { id: `${ns}.dose`, version: v, kind: 'observation', semantics: { valueKinds: ['quantity'], unit: 'mg', subject: { recordKinds: ['relationship'], types: [`${ns}.course`] } } },
];

const diagnosis = (id: string, code: string, by: { assertedBy: string; method?: string }, recorded: string, extra: Partial<ObservationRecord> = {}) =>
  describe('patient-204', t('diagnosis'), { kind: 'category', value: code }, {
    id, time: interval(approximately(day('2026-02-10'), 'P3D'), { kind: 'unknown', includes: day(recorded) }), provenance: by, recordedAt: day(recorded), ...extra,
  });

const records: TemporalRecord[] = [
  { id: 'patient-204', kind: 'entity', basis: 'reported', label: 'Patient 204' },
  classify('patient-204', t('patient')),
  { id: 'amoxicillin', kind: 'entity', basis: 'reported', label: 'Amoxicillin' },
  classify('amoxicillin', t('medicine')),

  // "About ten days ago", said on 20 February: the doctor's estimate, with the margin she gave.
  describe('patient-204', t('symptom'), { kind: 'text', value: 'Persistent cough' }, {
    basis: 'estimated', time: interval(approximately(day('2026-02-10'), 'P3D'), { kind: 'unknown', includes: day('2026-02-20') }),
    provenance: { ...ito, original: { value: 'started about ten days ago' } }, recordedAt: day('2026-02-20'),
  }),
  diagnosis('dx-1', 'bronchitis', ito, '2026-02-20'),
  // After the X-ray the same doctor revises her own diagnosis.
  diagnosis('dx-2', 'pneumonia', { ...ito, method: 'chest X-ray' }, '2026-02-24', { lineage: [{ recordId: 'dx-1', relation: 'corrects' }] }),
  // A second opinion: another party, so a disagreement, not a correction.
  diagnosis('dx-3', 'asthma', hale, '2026-03-05'),

  {
    id: 'course-1', kind: 'relationship', type: t('course'), basis: 'reported', provenance: ito, recordedAt: day('2026-02-24'),
    participants: [{ recordId: 'patient-204', role: 'patient' }, { recordId: 'amoxicillin', role: 'medicine' }],
    // Prescribed for 7 days; stopped after 6 because of a rash.
    validity: [interval(day('2026-02-24'), day('2026-03-02'))],
  },
  describe('course-1', t('dose'), { kind: 'quantity', value: '500', unit: 'mg' }, { provenance: ito }),

  describe('patient-204', t('note'), { kind: 'text', value: 'Family history mentioned during visit' }, { id: 'note-1', time: point(day('2026-02-20')), provenance: ito, recordedAt: day('2026-02-20') }),
  // The patient asked for the note to be taken off the record; the doctor withdraws her own note.
  {
    id: 'note-1-withdrawn', kind: 'observation', type: { ...WITHDRAWAL }, basis: 'reported', subjectId: 'note-1', time: { kind: 'unknown' },
    value: { kind: 'category', value: 'private' }, provenance: ito, recordedAt: day('2026-03-01'),
  },
];

const code = (o: ObservationRecord) => (o.value as { value: string }).value;

export const example: Example = {
  name: 'clinical-record',
  summary: 'An estimated onset, a revised diagnosis and a second opinion, a course of medicine with its dose, a note withdrawn for privacy, and a projection kept apart from the record.',
  definitions,
  records,
  invalid: [
    {
      description: 'a dose in millilitres under a type measured in milligrams',
      code: 'incompatible-unit',
      records: [describe('course-1', t('dose'), { kind: 'quantity', value: '5', unit: 'mL' }, { provenance: ito })],
    },
    {
      description: 'a diagnosis outside the clinic\'s vocabulary',
      code: 'category-code',
      records: [diagnosis('dx-3', 'influenza', hale, '2026-03-05')],
    },
  ],
  queries: [
    {
      question: 'What was the diagnosis on record on 22 February, and what does each doctor say on 10 March?',
      run: d => {
        const dx = ofType(d, 'observation', `${ns}.diagnosis`);
        const { excluded } = exclusions(d.records);
        const now: Record<string, string[]> = {};
        for (const o of dx.filter(o => !excluded.has(o.id) && knownAt(o, day('2026-03-10'), d.records).result === 'definite')) (now[o.provenance!.assertedBy!] ??= []).push(code(o));
        return { '2026-02-22': dx.filter(o => knownAt(o, day('2026-02-22'), d.records).result === 'definite').map(code), '2026-03-10': now };
      },
      expected: { '2026-02-22': ['bronchitis'], '2026-03-10': { 'dr-ito': ['pneumonia'], 'dr-hale': ['asthma'] } },
    },
    {
      question: 'When could the cough have started?',
      run: d => {
        const b = bounds(ofType(d, 'observation', `${ns}.symptom`)[0]!.time as TemporalExtent);
        return b.earliest.kind === 'known' ? (b.earliest.position as { value: string }).value : b.earliest.kind;
      },
      expected: '2026-02-07',
    },
    {
      question: 'Was the patient on amoxicillin on 1 March and on 3 March?',
      run: d => Object.fromEntries(['2026-03-01', '2026-03-03'].map(date => [date, holdsAt(ofType(d, 'relationship', `${ns}.course`)[0]!.validity, day(date))])),
      expected: { '2026-03-01': 'definite', '2026-03-03': 'impossible' },
    },
    {
      question: 'Is the family-history note still asserted, and is it still in the record?',
      run: d => ({ excludedBy: exclusions(d.records).excluded.get('note-1')?.map(e => `${e.relation} by ${e.by}`), retained: d.records.some(r => r.id === 'note-1') }),
      // Withdrawn, so no longer asserted. Erasing it is the clinic's decision, not the model's.
      expected: { excludedBy: ['withdraws by note-1-withdrawn'], retained: true },
    },
    {
      question: 'When would the course have ended as prescribed, and is that a fact?',
      run: () => derive('2026-03-03', {
        operation: 'projection.course-end', inputs: ['course-1'],
        assumptions: ['Seven days from the first dose, as prescribed', 'Taken every day without interruption'],
      }),
      // A projection is derived, with its assumptions; the course itself ended on 2 March.
      expected: {
        derived: true, value: '2026-03-03',
        derivation: { operation: 'projection.course-end', inputs: ['course-1'], assumptions: ['Seven days from the first dose, as prescribed', 'Taken every day without interruption'] },
      },
    },
  ],
  gaps: [
    {
      need: 'An onset estimated from what the patient said',
      handling: 'direct',
      how: 'basis "estimated", an approximate start with a stated tolerance of three days, and the patient\'s words as the original value.',
      addressedBy: 'SPEC.md §5.2, §6.5, §12.1',
    },
    {
      need: 'A diagnosis revised by the same doctor, and a second opinion that differs',
      handling: 'direct',
      how: 'The revision corrects the earlier diagnosis within her own assertion context; the second opinion is another party\'s claim and both stand.',
      addressedBy: 'SPEC.md §12.2',
    },
    {
      need: 'A dose in the right unit',
      handling: 'direct',
      how: 'The dose type declares milligrams; a dose in millilitres is an error.',
      addressedBy: 'SPEC.md §9.1, §13.5',
    },
    {
      need: 'A note taken off the record at the patient\'s request',
      handling: 'direct',
      how: 'A core.withdrawal with reason "private" by the note\'s author. It is no longer asserted from then on. Whether to erase it is the clinic\'s decision; the model never requires keeping it.',
      addressedBy: 'SPEC.md §12.3, §19',
    },
    {
      need: 'A projected end of treatment',
      handling: 'direct',
      how: 'derive() marks the value as derived with its inputs and assumptions; it is never recorded as an observation.',
      addressedBy: 'SPEC.md §6.5, §14.6',
    },
    {
      need: 'Who may see which records (consent, roles, sharing)',
      handling: 'workaround',
      how: 'Not modelled. Access is an application or storage concern; operations work over whatever subset the application supplies.',
      addressedBy: 'By design: SPEC.md §19',
    },
  ],
};
