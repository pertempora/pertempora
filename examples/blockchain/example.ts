import { appliesAt, holdsAt, instant, knownAt, type RelationshipRecord } from '../../implementations/typescript/src/index.ts';
import { byId, ofType, type Example } from '../example.ts';
import { definitions, records } from './records.ts';

export const example: Example = {
  name: 'blockchain',
  summary: 'Synthetic asset movements, execution and fees, staking, and two nodes’ accounts of a chain reorganization.',
  definitions,
  records,
  queries: [
    {
      question: 'What did each node say was canonical immediately after the reorganization?',
      run: dataset => {
        const at = instant('2026-12-12T10:12:01.000Z');
        return Object.fromEntries(ofType(dataset, 'observation', 'experiment.crypto.canonical-status')
          .filter(record => appliesAt(record, at, dataset.records).result === 'definite')
          .map(record => [record.provenance?.assertedBy, record.value]));
      },
      expected: { 'node-a': { kind: 'category', value: 'not-included' }, 'node-b': { kind: 'category', value: 'included' } },
    },
    {
      question: 'Was the pending status already on record before and at the recording instant?',
      run: dataset => ['10:09:00.899', '10:09:00.900'].map(time =>
        knownAt(byId(dataset, 'pending-seen'), instant(`2026-12-12T${time}Z`), dataset.records).result),
      expected: ['impossible', 'definite'],
    },
    {
      question: 'Does the staking position certainly continue past the last confirmed instant?',
      run: dataset => {
        const { validity } = byId(dataset, 'stake-position') as RelationshipRecord;
        return ['10:30:00.000', '10:30:00.001'].map(time => holdsAt(validity, instant(`2026-12-12T${time}Z`)));
      },
      expected: ['definite', 'possible'],
    },
  ],
  gaps: [
    { need: 'Exact digital asset amounts', handling: 'workaround', how: 'Use a structured asset reference and exact decimal amount.', addressedBy: 'SPEC.md §9' },
    { need: 'Independent accounts of chain inclusion', handling: 'direct', how: 'Keep the inclusion occurrences and each node’s attributed status observations.', addressedBy: 'SPEC.md §12' },
  ],
};
