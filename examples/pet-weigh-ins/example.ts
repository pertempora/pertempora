/**
 * Pet weigh-ins: a dog weighed every Sunday morning at home. Two ordinary
 * readings, then one mistyped (41.6 kg for 14.6 kg) and corrected by the same
 * person three days later, then a morning when the owner and a visiting vet
 * weigh the dog at the same moment on different scales and get different
 * values. The mistyped reading is kept but no longer asserted; the two
 * people's readings both stand.
 */
import {
  aggregate, compareQuantities, evaluateAssertions, excludedRecords, exclusions, instant, interval, knownAt, point, seriesOf,
  type Dataset, type ObservationRecord, type TemporalRecord, type TypeDefinition,
} from '../../implementations/typescript/src/index.ts';
import { classify, describe, ofType, type Example } from '../example.ts';

const ns = 'org.example.pet-care';
const v = '1.0.0';
const t = (name: string) => ({ id: `${ns}.${name}`, version: v });
const owner = { assertedBy: 'owner' };
const vet = { assertedBy: 'vet' };

const weightSemantics = { valueKinds: ['quantity' as const], unit: 'kg', seriesType: 'gauge' as const, interpolation: 'none' as const, subject: { types: [`${ns}.animal`] } };
const definitions: TypeDefinition[] = [
  { id: `${ns}.animal`, version: v, kind: 'entity' },
  { id: `${ns}.weight`, version: v, kind: 'observation', semantics: weightSemantics },
];

/** A reading at an exact moment (scale timestamps are to the millisecond), recorded when it was typed in. */
const reading = (id: string, at: string, kg: string, by: { assertedBy: string }, recorded: string, extra: Partial<ObservationRecord> = {}) =>
  describe('biscuit', t('weight'), { kind: 'quantity', value: kg, unit: 'kg' }, {
    id, time: point(instant(`${at}.000Z`)), provenance: by, recordedAt: instant(`${recorded}.000Z`), ...extra,
  });

const records: TemporalRecord[] = [
  { id: 'biscuit', kind: 'entity', basis: 'reported', label: 'Biscuit (a dog)' },
  classify('biscuit', t('animal')),
  // Ordinary readings first.
  reading('w-03-01', '2026-03-01T09:00:00', '14.2', owner, '2026-03-01T09:02:00'),
  reading('w-03-08', '2026-03-08T09:00:00', '14.4', owner, '2026-03-08T09:01:00'),
  // Mistyped: 41.6 for 14.6. On record from Sunday morning until the owner noticed on Wednesday evening.
  reading('w-03-15', '2026-03-15T09:00:00', '41.6', owner, '2026-03-15T09:05:00'),
  reading('w-03-15-corrected', '2026-03-15T09:00:00', '14.6', owner, '2026-03-18T20:00:00', { lineage: [{ recordId: 'w-03-15', relation: 'corrects' }] }),
  // The same moment, two people, two scales: a disagreement, not a correction.
  reading('w-03-22', '2026-03-22T09:00:00', '14.8', owner, '2026-03-22T09:03:00'),
  reading('w-03-22-vet', '2026-03-22T09:00:00', '15.2', { ...vet, method: 'clinic scale brought on a home visit' } as { assertedBy: string }, '2026-03-22T09:30:00'),
];

const readings = (d: Dataset) => ofType(d, 'observation', `${ns}.weight`);
const kg = (o: ObservationRecord) => (o.value as { value: string }).value;
const march = interval(instant('2026-03-01T00:00:00.000Z'), instant('2026-04-01T00:00:00.000Z'));
/**
 * The mean of the readings given. aggregate() and seriesOf() count whatever they are given and apply
 * no exclusions, so the caller removes records their own party no longer asserts before calling.
 */
const meanOf = (selected: ObservationRecord[]) => {
  const mean = aggregate(seriesOf(selected, weightSemantics), 'mean', { window: march });
  return { value: (mean.value as { value: string }).value, inputs: mean.derivation.inputs };
};

export const example: Example = {
  name: 'pet-weigh-ins',
  summary: 'Weekly readings at single moments: one mistyped and corrected by its author, and one moment where two people\'s readings disagree.',
  definitions,
  records,
  invalid: [
    {
      description: 'a reading in centimetres (a length) under a weight type measured in kilograms',
      code: 'incompatible-unit',
      records: [reading('w-03-08', '2026-03-08T09:00:00', '52', owner, '2026-03-08T09:01:00', { value: { kind: 'quantity', value: '52', unit: 'cm' } })],
    },
  ],
  queries: [
    {
      question: 'Which readings does their own author no longer assert?',
      run: d => Object.fromEntries([...exclusions(d.records).excluded].map(([id, by]) => [id, by.map(e => `${e.relation} by ${e.by}`)])),
      expected: { 'w-03-15': ['corrects by w-03-15-corrected'] },
    },
    {
      question: 'Was the mistyped 41.6 kg on record on Monday 16 March, and on Thursday 19 March?',
      run: d => {
        const typo = readings(d).find(o => o.id === 'w-03-15')!;
        return Object.fromEntries(['2026-03-16T12:00:00.000Z', '2026-03-19T12:00:00.000Z'].map(at => [at.slice(0, 10), knownAt(typo, instant(at), d.records).result]));
      },
      expected: { '2026-03-16': 'definite', '2026-03-19': 'impossible' },
    },
    {
      question: 'What did each reading say for 15 March, and which one counts now?',
      run: d => {
        const excluded = excludedRecords(d.records);
        return readings(d).filter(o => o.id.startsWith('w-03-15')).map(o => `${kg(o)} kg${excluded.has(o.id) ? ' (corrected, kept)' : ''}`);
      },
      expected: ['41.6 kg (corrected, kept)', '14.6 kg'],
    },
    {
      question: 'Did Biscuit weigh more than 15 kg at 09:00 on 22 March? Per reading',
      run: d => evaluateAssertions(readings(d).filter(o => o.id.startsWith('w-03-22')),
        o => compareQuantities(o.value as { value: string; unit: string }, { value: '15', unit: 'kg' }) > 0 ? 'definite' : 'impossible'),
      expected: { assertions: [{ recordId: 'w-03-22', result: 'impossible' }, { recordId: 'w-03-22-vet', result: 'definite' }], agreement: 'conflicting' },
    },
    {
      question: 'The owner\'s mean weight for March, with and without removing the corrected reading first',
      run: d => {
        const excluded = excludedRecords(d.records);
        const own = readings(d).filter(o => o.provenance?.assertedBy === 'owner');
        return { stillAsserted: meanOf(own.filter(o => !excluded.has(o.id))), unfiltered: meanOf(own) };
      },
      expected: {
        // 14.2, 14.4, 14.6 (the correction, not 41.6) and 14.8.
        stillAsserted: { value: '14.5000', inputs: ['w-03-01', 'w-03-08', 'w-03-15-corrected', 'w-03-22'] },
        // Given every record, the mean counts the mistyped 41.6 alongside its correction.
        unfiltered: { value: '19.9200', inputs: ['w-03-01', 'w-03-08', 'w-03-15', 'w-03-15-corrected', 'w-03-22'] },
      },
    },
  ],
  gaps: [
    {
      need: 'A reading mistyped and fixed by the person who took it',
      handling: 'direct',
      how: 'A new reading by the same party that corrects the mistyped one. The mistyped reading is kept and excluded; knownAt shows it was on record from when it was typed until the correction was recorded.',
      addressedBy: 'SPEC.md §6.4, §12.2, §12.4',
    },
    {
      need: 'Two people\'s readings of the same thing at the same moment',
      handling: 'direct',
      how: 'Both stand: neither is the other\'s party. A question about that moment is answered per reading, with the agreement (conflicting), never one combined weight.',
      addressedBy: 'SPEC.md §12.2, §12.6',
    },
    {
      need: 'A summary that leaves out corrected readings',
      handling: 'direct',
      how: 'The caller removes excluded records before aggregating; the mean is marked derived and lists its inputs. aggregate() itself applies no exclusions, so given every record it counts the mistyped reading too.',
      addressedBy: 'SPEC.md §10.3, §14.6',
    },
    {
      need: 'Which scale is more accurate',
      handling: 'workaround',
      how: 'Not computed. The vet\'s method is kept in provenance; weighing one reading against another is the reader\'s decision.',
      addressedBy: 'By design: SPEC.md §12.6 (agreement describes, it is not evidence)',
    },
  ],
};
