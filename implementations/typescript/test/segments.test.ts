/**
 * Segments (SPEC §14.8) must give, at every position, exactly the per-position answer. Checked against every
 * record of every example dataset, at the edges of every segment and at random positions in between.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { appliesAt, appliesSegments, contains, parsePosition, holdsAt, holdsSegments, involvementAt, involvementSegments, interval, readDataset,
  type EvaluationContext, type Segment, type TemporalPosition } from '../src/index.ts';

const root = new URL('../../../examples/', import.meta.url).pathname;
const datasets = readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory() && existsSync(`${root}${d.name}/dataset.json`)).map(d => d.name);

/** The segment containing a position: exactly one must definitely contain it. */
function at(segments: Segment[], position: TemporalPosition, context: EvaluationContext) {
  const hits = segments.filter(s => contains(s.extent, position, context) === 'definite');
  assert.equal(hits.length, 1, `exactly one segment contains ${JSON.stringify(position)}`);
  return hits[0]!.result;
}

/** Positions to probe: each segment's first position and the one before it, plus random days and instants. */
function probes(segments: Segment[], seed: number): TemporalPosition[] {
  const out: TemporalPosition[] = [];
  for (const s of segments) {
    if (s.extent.kind === 'interval' && s.extent.start.kind === 'bounded') out.push(s.extent.start.position);
    if (s.extent.kind === 'interval' && s.extent.end.kind === 'bounded') out.push(s.extent.end.position);
  }
  let x = seed;
  const next = () => (x = (x * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
  for (let i = 0; i < 40; i++) {
    const ms = Date.UTC(1850, 0) + next() * (Date.UTC(2080, 0) - Date.UTC(1850, 0));
    out.push(next() < 0.5 ? { kind: 'calendar', value: new Date(ms).toISOString().slice(0, 10) } : { kind: 'instant', value: new Date(ms).toISOString() });
  }
  return out;
}

for (const name of datasets) {
  test(`${name}: segments agree with appliesAt, holdsAt and involvementAt everywhere`, () => {
    const dataset = readDataset(readFileSync(`${root}${name}/dataset.json`, 'utf8')).dataset!;
    const records = dataset.records;
    const context = { timeZone: 'UTC' };
    let checked = 0;
    records.forEach((record, i) => {
      const segments = appliesSegments(record as never, records, context);
      for (let k = 1; k < segments.length; k++) assert.notEqual(segments[k]!.result, segments[k - 1]!.result, `${record.id}: adjacent segments differ`);
      for (const position of probes(segments, i + 1)) {
        assert.equal(at(segments, position, context), appliesAt(record as never, position, records, context).result, `${record.id} at ${JSON.stringify(position)}`);
        checked++;
      }
      const r = record as { kind: string; validity?: never[]; participants?: { recordId: string }[] };
      if (r.kind === 'relationship' && r.validity?.length) {
        const held = holdsSegments(r.validity, context);
        for (const position of probes(held, i + 7)) assert.equal(at(held, position, context), holdsAt(r.validity, position, context), `${record.id} holds`);
        for (const id of new Set((r.participants ?? []).map(p => p.recordId))) {
          const involved = involvementSegments(r as never, id, context);
          for (const position of probes(involved, i + 13)) assert.equal(at(involved, position, context), involvementAt(r as never, id, position, context), `${record.id} involves ${id}`);
        }
      }
    });
    assert.ok(checked > 0);
  });
}

test('segments of a value held until superseded, named on its own axis', () => {
  const name = (id: string, start: string) => ({ id, kind: 'observation', type: { id: 'example.name', version: '1.0.0' }, basis: 'reported',
    subjectId: 'p', time: interval(start, { kind: 'superseded' }), value: { kind: 'text', value: id } });
  const records = [{ id: 'p', kind: 'entity', basis: 'reported' },
    { id: 'life', kind: 'observation', type: { id: 'core.entity.existence', version: '1.0.0' }, basis: 'reported', subjectId: 'p',
      time: interval('1991-04-15', { kind: 'unknown', includes: { kind: 'calendar', value: '2026-12-08' } }), value: { kind: 'category', value: 'lifecycle' } },
    name('reyes', '1991-04-15'), name('wayford', '2015-06-20')] as any[];
  const show = (s: Segment) => [s.extent.kind === 'interval' && s.extent.start.kind === 'bounded' ? (s.extent.start.position as { value: string }).value : '…',
    s.extent.kind === 'interval' && s.extent.end.kind === 'bounded' ? (s.extent.end.position as { value: string }).value : '…', s.result];
  assert.deepEqual(appliesSegments(records[2], records).map(show), [['…', '1991-04-15', 'impossible'], ['1991-04-15', '2015-06-20', 'definite'], ['2015-06-20', '…', 'impossible']]);
  assert.deepEqual(appliesSegments(records[3], records).map(show), [['…', '2015-06-20', 'impossible'], ['2015-06-20', '2026-12-09', 'definite'], ['2026-12-09', '…', 'possible']]);
  assert.deepEqual(holdsSegments([]).map(s => s.result), ['indeterminate']);
});

test('segments and per-position queries agree across signed year transitions', () => {
  for (const [before, from, to] of [
    ['-000001-12-30', '-000001-12-31', '0000-01-02'],
    ['9999-12-31T23:59:59.998Z', '9999-12-31T23:59:59.999Z', '+010000-01-01T00:00:00.001Z'],
  ] as const) {
    const validity = [interval(from, to)];
    const segments = holdsSegments(validity);
    assert.deepEqual(segments.map(s => s.result), ['impossible', 'definite', 'impossible']);
    for (const value of [before, from, to]) {
      const position = parsePosition(value);
      assert.equal(at(segments, position, {}), holdsAt(validity, position));
    }
  }
});
