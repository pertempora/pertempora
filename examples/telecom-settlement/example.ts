import { appliesAt, duration, instant, type OccurrenceRecord, type RelationshipRecord } from '../../implementations/typescript/src/index.ts';
import { byId, ofType, type Example } from '../example.ts';
import { definitions, records } from './records.ts';

export const example: Example = {
  name: 'telecom-settlement',
  summary: 'A synthetic call priced at authorization, with a later tariff change, conflicting usage reports, and a settlement payment.',
  definitions,
  records,
  queries: [
    {
      question: 'Which rate applied at authorization and when the new agreement took effect?',
      run: dataset => ['11:00:02.120', '11:02:00.000'].map(time =>
        ['rate-a-price', 'rate-b-price'].map(id =>
          appliesAt(byId(dataset, id), instant(`2026-12-12T${time}Z`), dataset.records).result)),
      expected: [['definite', 'impossible'], ['impossible', 'definite']],
    },
    {
      question: 'What durations did the two carriers report, and what duration does the call interval imply?',
      run: dataset => ({
        reports: ofType(dataset, 'observation', 'experiment.telecom.reported-duration').map(record =>
          [record.provenance?.assertedBy, record.value]),
        derived: duration((byId(dataset, 'media') as OccurrenceRecord).time),
      }),
      expected: {
        reports: [['carrier-a', { kind: 'quantity', value: '300', unit: 's' }],
          ['carrier-b', { kind: 'quantity', value: '298', unit: 's' }]],
        derived: { kind: 'duration', unit: 'millisecond', minimum: 300000, maximum: 300000 },
      },
    },
    {
      // This fictional contract locks the call's rate at authorization.
      question: 'Which agreement priced the call at authorization and at settlement?',
      run: dataset => ['authorize', 'obligation'].map(id =>
        (byId(dataset, id) as OccurrenceRecord).participants?.find(p => p.role === 'agreement')?.recordId),
      expected: ['rate-a', 'rate-a'],
    },
    {
      question: 'Which transaction is asserted to settle which obligation?',
      run: dataset => (byId(dataset, 'settles') as RelationshipRecord).participants,
      expected: [{ role: 'payment', recordId: 'pay-tx' }, { role: 'obligation', recordId: 'obligation' }],
    },
  ],
  gaps: [
    { need: 'Track signaling, contract validity, voice and settlement independently', handling: 'direct', how: 'Use separate occurrences and relationships with their own extents.', addressedBy: 'SPEC.md §6–8' },
    { need: 'Evidence that the invoice is correct or the payment final', handling: 'missing', how: 'The records preserve what each party reports and link the payment to the obligation. Billing and finality verification are domain logic.' },
  ],
};
