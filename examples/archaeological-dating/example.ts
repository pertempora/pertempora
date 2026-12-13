/**
 * Archaeological dating (fictional site): three layers in a trench, dated by
 * calibrated radiocarbon ranges; a coin whose catalogue dates its minting to
 * "about 1300, give or take ten years"; layers that lie in a known order even
 * where their dates overlap; occupation attested only by finds; and a hearth
 * from about 450 BCE.
 */
import {
  EXISTENCE, PRECEDES, approximately, bounds, calendar, existsAt, existsDuring, intersects, point, wholePeriod, window,
  type Dataset, type OccurrenceRecord, type TemporalRecord, type TypeDefinition,
} from '../../implementations/typescript/src/index.ts';
import { classify, ofType, type Example } from '../example.ts';

const ns = 'org.example.excavation';
const v = '1.0.0';
const t = (name: string) => ({ id: `${ns}.${name}`, version: v });
const year = calendar;
const team = { assertedBy: 'kettle-hill excavation' };

const definitions: TypeDefinition[] = [
  { id: `${ns}.site`, version: v, kind: 'entity' },
  { id: `${ns}.layer`, version: v, kind: 'entity' },
  { id: `${ns}.find`, version: v, kind: 'entity' },
  { id: `${ns}.deposition`, version: v, kind: 'occurrence', roles: [{ id: 'layer', types: [`${ns}.layer`] }] },
  { id: `${ns}.minting`, version: v, kind: 'occurrence', roles: [{ id: 'object', types: [`${ns}.find`] }] },
  { id: `${ns}.burning`, version: v, kind: 'occurrence', roles: [{ id: 'site', types: [`${ns}.site`] }] },
];

/** A calibrated radiocarbon range, kept as an estimated window with the laboratory's result as the original. */
const deposition = (layer: string, from: string, to: string, lab: string): OccurrenceRecord => ({
  id: `${layer}.deposited`, kind: 'occurrence', type: t('deposition'), basis: 'estimated', time: window(year(from), year(to)),
  participants: [{ recordId: layer, role: 'layer' }],
  provenance: { ...team, method: 'radiocarbon, calibrated 95% range', original: { value: lab } },
});
const order = (earlier: string, later: string): TemporalRecord => ({
  id: `${earlier}-before-${later}`, kind: 'relationship', type: { ...PRECEDES }, basis: 'reported', provenance: { ...team, method: 'stratigraphy' },
  participants: [{ recordId: earlier, role: 'earlier' }, { recordId: later, role: 'later' }], validity: [],
});

const records: TemporalRecord[] = [
  { id: 'kettle-hill', kind: 'entity', basis: 'reported', label: 'Kettle Hill settlement' },
  classify('kettle-hill', t('site')),
  ...['layer-1', 'layer-2', 'layer-3'].flatMap(id => [{ id, kind: 'entity', basis: 'reported', label: `Trench A, ${id}` } as TemporalRecord, classify(id, t('layer'))]),
  deposition('layer-1', '1080', '1200', '870 ± 30 BP'),
  deposition('layer-2', '1150', '1250', '820 ± 30 BP'),
  // Layer 3 holds the coin, so it was laid down after the coin was minted.
  deposition('layer-3', '1280', '1400', '640 ± 35 BP'),
  order('layer-1.deposited', 'layer-2.deposited'),
  order('layer-2.deposited', 'layer-3.deposited'),

  { id: 'coin', kind: 'entity', basis: 'reported', label: 'Silver penny from layer 3' },
  classify('coin', t('find')),
  {
    id: 'coin.minted', kind: 'occurrence', type: t('minting'), basis: 'reported', participants: [{ recordId: 'coin', role: 'object' }],
    // The catalogue states its own bound: a tolerance, not a probability.
    time: point(approximately(year('1300'), 'P10Y')), provenance: { sourceIds: ['coin-catalogue'] },
  },
  { id: 'coin-catalogue', kind: 'source', basis: 'reported', label: 'Regional coin catalogue, entry 412' },
  order('coin.minted', 'layer-3.deposited'),

  // Occupation is attested by finds, at moments within each range; nothing says when it began or ended.
  ...[['1', '1080', '1200'], ['2', '1150', '1250'], ['3', '1280', '1400']].map(([n, from, to]): TemporalRecord => ({
    id: `kettle-hill.occupied-${n}`, kind: 'observation', type: { ...EXISTENCE }, basis: 'estimated', subjectId: 'kettle-hill',
    time: window(year(from!), year(to!)), value: { kind: 'category', value: 'existed' }, provenance: { ...team, method: `finds in layer ${n}` },
  })),

  // The fictional report supplies an explicit calendar estimate alongside its radiocarbon measurement.
  {
    id: 'hearth.burnt', kind: 'occurrence', type: t('burning'), basis: 'estimated', time: point(approximately('-000449', 'P10Y')), label: 'Hearth below layer 1',
    participants: [{ recordId: 'kettle-hill', role: 'site' }], provenance: { ...team, method: 'radiocarbon', original: { value: '2400 ± 35 BP. Calendar estimate: about 450 BCE, within ten years.' } },
  },
  order('hearth.burnt', 'layer-1.deposited'),
];

const occurrence = (d: Dataset, id: string) => d.records.find(r => r.id === id) as OccurrenceRecord;

export const example: Example = {
  name: 'archaeological-dating',
  summary: 'Layers dated by calibrated ranges, a coin dated with a stated tolerance, a known order that dates alone cannot show, and a hearth older than year 1.',
  definitions,
  records,
  invalid: [
    {
      description: 'a radiocarbon standard deviation written as a tolerance (a tolerance is a bound, not a distribution)',
      code: 'invalid-tolerance',
      records: [{ ...deposition('layer-2', '1150', '1250', '820 ± 30 BP'), time: point({ kind: 'approximate', position: year('1130'), tolerance: { amount: 'P30Y', standardDeviation: 'P30Y' } } as never) }],
    },
    {
      description: 'a negative year written with four digits instead of six',
      code: 'invalid-calendar-date',
      records: [{ ...occurrence({ records } as Dataset, 'hearth.burnt'), time: point({ kind: 'calendar', value: '-0449' }) }],
    },
  ],
  queries: [
    {
      question: 'Could layers 1 and 2 have been laid down at the same time, by their dates alone? And what does the stratigraphy say?',
      run: d => ({
        byDates: intersects(occurrence(d, 'layer-1.deposited').time, occurrence(d, 'layer-2.deposited').time),
        // Represented and validated, never used to narrow the dates.
        byStratigraphy: ofType(d, 'relationship', PRECEDES.id).filter(r => r.participants[0]!.recordId === 'layer-1.deposited').map(r => r.id),
      }),
      expected: { byDates: 'possible', byStratigraphy: ['layer-1.deposited-before-layer-2.deposited'] },
    },
    {
      question: 'When could the coin have been minted?',
      run: d => {
        const b = bounds(occurrence(d, 'coin.minted').time);
        const day = (x: typeof b.earliest) => x.kind === 'known' ? (x.position as { value: string }).value : x.kind;
        return { earliest: day(b.earliest), latest: day(b.latest) };
      },
      expected: { earliest: '1290-01-01', latest: '1310-12-31' },
    },
    {
      question: 'Was the settlement occupied in 1240, and in 1500?',
      run: d => Object.fromEntries(['1240', '1500'].map(y => {
        const r = existsAt(ofType(d, 'observation', EXISTENCE.id), year(y));
        return [y, r.assertions.map(a => a.result)];
      })),
      // Evidence of occupation is never evidence of absence: no assertion says impossible.
      expected: { 1240: ['possible', 'possible', 'possible'], 1500: ['possible', 'possible', 'possible'] },
    },
    {
      question: 'Was the settlement occupied at some time in the 12th and 13th centuries, and throughout them?',
      run: d => {
        const centuries = wholePeriod('1100', '1299');
        const evidence = ofType(d, 'observation', EXISTENCE.id);
        return { some: existsDuring(evidence, centuries, 'some').assertions.map(a => a.result), every: existsDuring(evidence, centuries, 'every').assertions.map(a => a.result) };
      },
      // Each find is evaluated on its own, never joined. Only layer 2's range (1150–1250) lies wholly inside the period, so only that one
      // definitely fell in it. Evidence of a moment never shows occupation throughout: every is at most possible.
      expected: { some: ['possible', 'definite', 'possible'], every: ['possible', 'possible', 'possible'] },
    },
    {
      question: 'What are the bounds of the hearth’s calendar estimate?',
      run: d => bounds(occurrence(d, 'hearth.burnt').time),
      expected: {
        earliest: { kind: 'known', position: calendar('-000459-01-01') },
        latest: { kind: 'known', position: calendar('-000439-12-31') },
      },
    },
    {
      question: 'Which dates are estimates?',
      run: d => d.records.filter(r => r.basis === 'estimated' && r.kind === 'occurrence').map(r => r.id),
      expected: ['layer-1.deposited', 'layer-2.deposited', 'layer-3.deposited', 'hearth.burnt'],
    },
  ],
  gaps: [
    {
      need: 'A date with a stated margin ("about 1300, give or take ten years")',
      handling: 'direct',
      how: 'An approximate position with a tolerance of P10Y: every year from 1290 to 1310 is equally admissible.',
      addressedBy: 'SPEC.md §5.2',
    },
    {
      need: 'Layers known to lie in order, even where their dates overlap',
      handling: 'direct',
      how: 'core.time.precedes between depositions, attributed to the stratigraphy. Kept and validated; operations do not use it to narrow the dates.',
      addressedBy: 'SPEC.md §12.7',
    },
    {
      need: 'Occupation attested only by finds',
      handling: 'direct',
      how: 'Existence observations ("existed") with windows: existence at some moment within each, and never evidence of absence elsewhere.',
      addressedBy: 'SPEC.md §7.2',
    },
    {
      need: 'A radiocarbon result (a probability distribution)',
      handling: 'workaround',
      how: 'Kept as an estimated window over the calibrated 95% range, with the laboratory\'s result as the original value. The distribution itself is lost; a tolerance must not carry one.',
      addressedBy: 'By design: SPEC.md §5.2 (a tolerance is a bound, not a probability)',
    },
    {
      need: 'Dates before year 1 (about 450 BCE)',
      handling: 'direct',
      how: '450 BCE is year -000449 in astronomical numbering. The calendar estimate carries its stated tolerance, and provenance preserves the source wording.',
      addressedBy: 'SPEC.md §5.2, §5.5',
    },
    {
      need: 'Using the order to narrow the dates (layer 3 after the coin, so after 1290)',
      handling: 'workaround',
      how: 'Not computed; the reader combines them.',
      addressedBy: 'Open question (SPEC.md §21): ordering semantics for core.time.precedes',
    },
  ],
};
