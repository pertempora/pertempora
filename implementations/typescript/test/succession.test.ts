import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appliesAt, calendar, interval, unbounded, type ObservationRecord, type RelationshipRecord } from '../src/index.ts';

for (const [start, replacement] of [
  ['-000002-01-01', '-000001-01-01'],
  ['-000001-12-31', '0000-01-01'],
  ['9999-12-31', '+010000-01-01'],
] as const) {
  test(`observations and relationships are superseded in date order from ${start} to ${replacement}`, () => {
    const basis = 'reported';
    const observations: [ObservationRecord, ObservationRecord] = [
      { id: 'first-value', kind: 'observation', basis, subjectId: 'person', type: { id: 'example.name', version: '1.0.0' },
        time: interval(start, { kind: 'superseded' }), value: { kind: 'text', value: 'First' } },
      { id: 'next-value', kind: 'observation', basis, subjectId: 'person', type: { id: 'example.name', version: '1.0.0' },
        time: interval(replacement, unbounded), value: { kind: 'text', value: 'Next' } },
    ];
    const relationships: [RelationshipRecord, RelationshipRecord] = [
      { id: 'first-home', kind: 'relationship', basis, participants: [{ recordId: 'person', role: 'resident' }, { recordId: 'first', role: 'home' }],
        validity: [interval(start, { kind: 'superseded', roles: ['resident'] })] },
      { id: 'next-home', kind: 'relationship', basis, participants: [{ recordId: 'person', role: 'resident' }, { recordId: 'next', role: 'home' }],
        validity: [interval(replacement, unbounded)] },
    ];
    const records = [...relationships, ...observations].reverse();
    for (const [first, next] of [observations, relationships]) {
      assert.equal(appliesAt(first, calendar(start), records).result, 'definite', first.kind);
      assert.equal(appliesAt(first, calendar(replacement), records).result, 'impossible', first.kind);
      assert.equal(appliesAt(next, calendar(replacement), records).result, 'definite', next.kind);
    }
  });
}
