/**
 * Reproducible, heterogeneous synthetic datasets for scale benchmarks.
 *
 * A fixed seed gives identical output on every run and platform. The mix covers
 * all five record kinds; exact, partial, uncertain and unknown time; classification;
 * structured values; measurements and states; relationships and occurrences;
 * corrections; conflicting assertions; two versions of one definition; and
 * custom (Journey-scoped) vocabularies; across personal, historical, scientific
 * and infrastructure domains. Runs in Node and in browsers (no Node APIs).
 */
import type { TemporalExtent, TemporalPosition, TemporalRecord, TypeDefinition } from '../../implementations/typescript/src/index.ts';

/** mulberry32: small, fast, deterministic. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const V = '1.0.0';
const NS = 'bench';
const kinds = ['person', 'place', 'organization', 'device', 'artifact'] as const;
const domains = ['personal', 'historical', 'scientific', 'infrastructure'] as const;

export const definitions: TypeDefinition[] = [
  ...kinds.map(k => ({ id: `${NS}.${k}`, version: V, kind: 'entity' as const, labels: { en: k } })),
  { id: `${NS}.name`, version: V, kind: 'observation', semantics: { valueKinds: ['text'], seriesType: 'state' } },
  { id: `${NS}.condition`, version: V, kind: 'observation', semantics: { valueKinds: ['category'], seriesType: 'state', concurrentMax: 1, categories: { codes: { good: {}, fair: {}, poor: {} } } } },
  { id: `${NS}.condition`, version: '1.1.0', kind: 'observation', semantics: { valueKinds: ['category'], seriesType: 'state', concurrentMax: 1, categories: { codes: { good: {}, fair: {}, poor: {}, failed: {} } } } },
  { id: `${NS}.height`, version: V, kind: 'observation', semantics: { valueKinds: ['quantity'], unit: 'cm', seriesType: 'gauge', subject: { types: [`${NS}.person`] } } },
  { id: `${NS}.reading`, version: V, kind: 'observation', semantics: { valueKinds: ['quantity'], unit: 'Cel', seriesType: 'gauge' } },
  { id: `${NS}.counter`, version: V, kind: 'observation', semantics: { valueKinds: ['integer'], seriesType: 'cumulative' } },
  { id: `${NS}.blood-pressure`, version: V, kind: 'observation', semantics: { valueKinds: ['structured'], seriesType: 'gauge', subject: { types: [`${NS}.person`] }, fields: {
    systolic: { valueKinds: ['quantity'], unit: 'mm[Hg]', required: true }, diastolic: { valueKinds: ['quantity'], unit: 'mm[Hg]', required: true } } } },
  { id: `${NS}.membership`, version: V, kind: 'relationship', directionality: 'directed', roles: [{ id: 'member' }, { id: 'group', types: [`${NS}.organization`] }] },
  { id: `${NS}.located-at`, version: V, kind: 'relationship', directionality: 'directed', roles: [{ id: 'thing' }, { id: 'place', types: [`${NS}.place`] }] },
  { id: `${NS}.event`, version: V, kind: 'occurrence', roles: [{ id: 'participant' }] },
  // Custom, Journey-scoped vocabulary.
  ...Array.from({ length: 10 }, (_, i) => ({ id: `journey.j${i}.custom-${i}`, version: V, kind: 'observation' as const, semantics: { valueKinds: ['decimal' as const], seriesType: 'gauge' as const } })),
];

const pad = (n: number) => String(n).padStart(2, '0');

export function generate(count: number, seed = 20261208): TemporalRecord[] {
  const r = rng(seed);
  const pick = <T,>(list: readonly T[]) => list[Math.floor(r() * list.length)]!;
  const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  const day = (y: number) => `${y}-${pad(int(1, 12))}-${pad(int(1, 28))}`;
  const position = (y: number): TemporalPosition => {
    const p = r();
    if (p < 0.60) return { kind: 'calendar', value: day(y) };
    if (p < 0.80) return { kind: 'calendar', value: `${y}-${pad(int(1, 12))}` };
    if (p < 0.94) return { kind: 'calendar', value: String(y) };
    if (p < 0.97) return { kind: 'between', earliest: { kind: 'calendar', value: String(y) }, latest: { kind: 'calendar', value: String(y + int(1, 3)) } };
    return { kind: 'approximate', position: { kind: 'calendar', value: day(y) }, tolerance: { amount: 'P1M' } };
  };
  const point = (y: number): TemporalExtent => ({ kind: 'point', position: position(y) });
  const span = (y: number): TemporalExtent => {
    const p = r();
    const end = y + int(1, 30);
    if (p < 0.05) return { kind: 'unknown' };
    const start = { kind: 'bounded' as const, position: position(y) };
    if (p < 0.55) return { kind: 'interval', start, end: { kind: 'bounded', position: position(Math.min(end, 2026)) } };
    if (p < 0.80) return { kind: 'interval', start, end: { kind: 'unknown', includes: { kind: 'calendar', value: day(Math.min(end, 2026)) } } };
    if (p < 0.90) return { kind: 'interval', start, end: { kind: 'unknown' } };
    return { kind: 'window', start, end: { kind: 'bounded', position: { kind: 'calendar', value: String(Math.min(end, 2026) + 1) } } };
  };

  const records: TemporalRecord[] = [];
  const push = (record: object) => records.push(record as TemporalRecord);
  let n = 0;
  const id = (p: string) => `${p}${(n++).toString(36)}`;
  const organizations: string[] = [];
  const places: string[] = [];

  while (records.length < count) {
    const domain = pick(domains);
    const party = `${domain}:${int(1, 50)}`;
    const kind = domain === 'infrastructure' ? pick(['device', 'place'] as const) : pick(kinds);
    const entity = id('e');
    const born = int(1926, 2020);
    push({ id: entity, kind: 'entity', basis: 'reported', label: `${kind} ${entity}` });
    if (r() < 0.9) push({ id: id('k'), kind: 'observation', type: { id: 'core.classification', version: V }, basis: 'reported', subjectId: entity, time: { kind: 'subject' }, value: { kind: 'category', scheme: 'pertempora', value: `${NS}.${kind}` }, provenance: { assertedBy: party } });
    if (r() < 0.6) push({ id: id('x'), kind: 'observation', type: { id: 'core.entity.existence', version: V }, basis: 'reported', subjectId: entity, time: { kind: 'interval', start: { kind: 'bounded', position: position(born) }, end: r() < 0.7 ? { kind: 'unknown', includes: { kind: 'calendar', value: '2026-12-01' } } : { kind: 'bounded', position: position(Math.min(born + int(1, 80), 2026)) } }, value: { kind: 'category', value: 'lifecycle' } });
    if (kind === 'organization') organizations.push(entity);
    if (kind === 'place') places.push(entity);
    push({ id: id('n'), kind: 'observation', type: { id: `${NS}.name`, version: V }, basis: 'reported', subjectId: entity, time: r() < 0.3 ? { kind: 'subject' } : span(born), value: { kind: 'text', value: `Name ${n}` }, provenance: { assertedBy: party } });

    // Measurements and states, by domain.
    const samples = domain === 'infrastructure' ? int(4, 12) : int(1, 5);
    for (let i = 0; i < samples; i++) {
      const y = int(born, 2026);
      const t = { kind: 'point', position: { kind: 'calendar', value: day(y) } };
      if (domain === 'infrastructure') push(i % 3 === 0
        ? { id: id('c'), kind: 'observation', type: { id: `${NS}.counter`, version: V }, basis: 'reported', subjectId: entity, time: t, value: { kind: 'integer', value: String(1000 * i + int(0, 999)) } }
        : { id: id('m'), kind: 'observation', type: { id: `${NS}.reading`, version: V }, basis: 'reported', subjectId: entity, time: t, value: { kind: 'quantity', value: (r() * 40).toFixed(1), unit: 'Cel' } });
      else if (kind === 'person' && domain === 'personal' && i % 2 === 0) push({ id: id('b'), kind: 'observation', type: { id: `${NS}.blood-pressure`, version: V }, basis: 'reported', subjectId: entity, time: t, value: { kind: 'structured', fields: { systolic: { kind: 'quantity', value: String(int(100, 150)), unit: 'mm[Hg]' }, diastolic: { kind: 'quantity', value: String(int(60, 95)), unit: 'mm[Hg]' } } } });
      else if (kind === 'person') push({ id: id('h'), kind: 'observation', type: { id: `${NS}.height`, version: V }, basis: 'reported', subjectId: entity, time: t, value: { kind: 'quantity', value: String(int(50, 200)), unit: 'cm' } });
      else { const k = int(0, 9); push({ id: id('j'), kind: 'observation', type: { id: `journey.j${k}.custom-${k}`, version: V }, basis: 'reported', subjectId: entity, time: t, value: { kind: 'decimal', value: (r() * 100).toFixed(2) } }); }
    }
    // A state, sometimes under the newer definition version; occasionally corrected or contested.
    const condition = id('s');
    const version = r() < 0.3 ? '1.1.0' : V;
    push({ id: condition, kind: 'observation', type: { id: `${NS}.condition`, version }, basis: 'reported', subjectId: entity, time: span(int(born, 2025)), value: { kind: 'category', value: pick(['good', 'fair', 'poor']) }, provenance: { assertedBy: party } });
    if (r() < 0.04) push({ id: id('fix'), kind: 'observation', type: { id: `${NS}.condition`, version }, basis: 'reported', subjectId: entity, time: span(int(born, 2025)), value: { kind: 'category', value: 'fair' }, provenance: { assertedBy: party }, lineage: [{ recordId: condition, relation: 'corrects' }] });
    if (r() < 0.02) push({ id: id('alt'), kind: 'observation', type: { id: `${NS}.condition`, version }, basis: 'reported', subjectId: entity, time: span(int(born, 2025)), value: { kind: 'category', value: 'poor' }, provenance: { assertedBy: `${domain}:other` } });

    // Relationships and occurrences.
    if (organizations.length && r() < 0.5) push({ id: id('r'), kind: 'relationship', type: { id: `${NS}.membership`, version: V }, basis: 'reported', participants: [{ recordId: entity, role: 'member' }, { recordId: pick(organizations), role: 'group' }], validity: [span(int(born, 2025))] });
    if (places.length && r() < 0.4) push({ id: id('l'), kind: 'relationship', type: { id: `${NS}.located-at`, version: V }, basis: 'reported', participants: [{ recordId: entity, role: 'thing' }, { recordId: pick(places), role: 'place' }], validity: [span(int(born, 2025))] });
    if (r() < 0.5) push({ id: id('o'), kind: 'occurrence', type: { id: `${NS}.event`, version: V }, basis: r() < 0.9 ? 'reported' : 'planned', time: r() < 0.8 ? point(int(born, 2026)) : span(int(born, 2025)), participants: [{ recordId: entity, role: 'participant' }] });
    if (r() < 0.05) push({ id: id('src'), kind: 'source', basis: 'reported', label: 'A document', citation: `urn:example:${n}` });
  }
  return records.slice(0, count);
}
