/**
 * Garden creature: a child finds something long and green on a fig tree,
 * describes it before knowing what it is, calls it a worm, corrects that to a
 * caterpillar, watches it become a winged insect, and disagrees with her
 * brother about whether it is a moth or a butterfly. He recorded the same
 * caterpillar on his own; she asserts the two records are the same creature.
 */
import {
  CLASSIFICATION, EXISTENCE, SAME_SUBJECT, appliesAt, assertedIdentity, calendar, classificationsOf, classifiedType,
  correctionContexts, interval, knownAt, point,
  type ObservationRecord, type TemporalRecord, type TypeDefinition,
} from '../../implementations/typescript/src/index.ts';
import { classify, describe, type Example } from '../example.ts';

const ns = 'org.example.garden';
const v = '1.0.0';
const t = (name: string) => ({ id: `${ns}.${name}`, version: v });
const day = calendar;

const definitions: TypeDefinition[] = [
  ...['worm', 'larva', 'insect', 'moth', 'butterfly', 'tree', 'person'].map((name): TypeDefinition => ({ id: `${ns}.${name}`, version: v, kind: 'entity' })),
  { id: `${ns}.appearance`, version: v, kind: 'observation', semantics: { valueKinds: ['text'], seriesType: 'state' } },
  { id: `${ns}.behaviour`, version: v, kind: 'observation', semantics: { valueKinds: ['text'] } },
  { id: `${ns}.length`, version: v, kind: 'observation', semantics: { valueKinds: ['quantity'], unit: 'cm', seriesType: 'gauge', interpolation: 'none' } },
  {
    id: `${ns}.feeds-on`, version: v, kind: 'relationship', directionality: 'directed',
    roles: [
      { id: 'eater', cardinality: { min: 1, max: 1 }, types: [`${ns}.larva`] },
      { id: 'food', cardinality: { min: 1, max: 1 }, types: [`${ns}.tree`] },
    ],
    temporal: { validity: 'required' },
  },
  { id: `${ns}.photograph`, version: v, kind: 'occurrence', roles: [{ id: 'subject' }, { id: 'photographer' }] },
];

const nora = { assertedBy: 'nora' };
const eli = { assertedBy: 'eli' };
const june14to30 = interval(day('2026-06-14'), day('2026-07-01'));
/** From the day it emerged, still flying when last seen. */
const winged = interval(day('2026-07-09'), { kind: 'unknown', includes: day('2026-08-10') });

/** A classification of the creature with its own id, recorded on a given day. */
const kindOf = (id: string, type: string, extra: Partial<ObservationRecord>, recorded: string) =>
  classify('creature', t(type), { id, recordedAt: day(recorded), ...extra });

const records: TemporalRecord[] = [
  // Described before anyone knows what it is: an unclassified entity is valid, and can be described and related.
  { id: 'creature', kind: 'entity', basis: 'reported', label: 'the long green thing on the fig tree', provenance: nora, recordedAt: day('2026-06-14') },
  {
    id: 'creature.existence', kind: 'observation', type: { ...EXISTENCE }, basis: 'reported', subjectId: 'creature',
    time: interval(day('2026-06-14'), { kind: 'unknown', includes: day('2026-08-10') }), value: { kind: 'category', value: 'existed' },
    provenance: nora, recordedAt: day('2026-06-14'),
  },
  describe('creature', t('appearance'), { kind: 'text', value: 'Long, green and soft, with tiny feet' }, { time: june14to30, provenance: nora, recordedAt: day('2026-06-14') }),
  describe('creature', t('behaviour'), { kind: 'text', value: 'Moves slowly along a leaf and eats it' }, { time: point(day('2026-06-14')), provenance: nora, recordedAt: day('2026-06-14') }),
  describe('creature', t('length'), { kind: 'quantity', value: '4', unit: 'cm' }, { time: point(day('2026-06-14')), provenance: nora, recordedAt: day('2026-06-14') }),

  // Understanding corrected: the worm was never right. Same entity; the earlier claim stays as evidence.
  kindOf('creature.kind.worm', 'worm', { provenance: { ...nora, method: 'guessed' } }, '2026-06-15'),
  kindOf('creature.kind.larva', 'larva', {
    time: june14to30, provenance: { ...nora, method: 'looked it up' }, lineage: [{ recordId: 'creature.kind.worm', relation: 'corrects' }],
  }, '2026-06-16'),
  // The thing changed: explicit, consecutive times, and nothing corrected. Nothing is recorded for the pupa in between.
  kindOf('creature.kind.insect', 'insect', { time: winged, provenance: { ...nora, method: 'saw it emerge' } }, '2026-07-09'),
  kindOf('creature.kind.butterfly', 'butterfly', { time: winged, provenance: { ...nora, method: 'identified from a book' } }, '2026-07-10'),
  // Disagreement: her brother says moth, and says she is wrong. His correction is his claim; hers stands.
  kindOf('creature.kind.moth', 'moth', {
    time: winged, provenance: { ...eli, method: 'identified from a book' }, lineage: [{ recordId: 'creature.kind.butterfly', relation: 'corrects' }],
  }, '2026-07-11'),

  { id: 'fig', kind: 'entity', basis: 'reported', label: 'the fig tree by the back fence', provenance: nora },
  classify('fig', t('tree'), { provenance: nora }),
  { id: 'nora', kind: 'entity', basis: 'reported', label: 'Nora' },
  classify('nora', t('person')),
  {
    id: 'creature-eats-fig', kind: 'relationship', type: t('feeds-on'), basis: 'reported', provenance: nora,
    participants: [{ recordId: 'creature', role: 'eater' }, { recordId: 'fig', role: 'food' }], validity: [june14to30],
  },
  {
    id: 'photo', kind: 'occurrence', type: t('photograph'), basis: 'reported', time: point(day('2026-06-20')), label: 'Nora photographs it for a school project',
    participants: [{ recordId: 'creature', role: 'subject' }, { recordId: 'nora', role: 'photographer' }], provenance: nora,
  },

  // Her brother found the same caterpillar and recorded it himself. Identity is her attributed claim, never a merge.
  { id: 'elis-caterpillar', kind: 'entity', basis: 'reported', label: 'the caterpillar Eli found', provenance: eli, recordedAt: day('2026-06-18') },
  classify('elis-caterpillar', t('larva'), { provenance: eli, recordedAt: day('2026-06-18') }),
  {
    id: 'same-caterpillar', kind: 'relationship', type: { ...SAME_SUBJECT }, basis: 'reported', provenance: nora, recordedAt: day('2026-06-20'),
    participants: [{ recordId: 'creature', role: 'record' }, { recordId: 'elis-caterpillar', role: 'record' }], validity: [],
  },
];

const kinds = (records: readonly TemporalRecord[]) => records.filter((r): r is ObservationRecord =>
  r.kind === 'observation' && r.type.id === CLASSIFICATION.id && r.subjectId === 'creature');
const typeName = (o: ObservationRecord) => classifiedType(o)!.slice(ns.length + 1);

/** What each party currently says it is at a day: classifications its own party has not corrected, definitely applying. */
function whatItIs(records: readonly TemporalRecord[], date: string) {
  const out: Record<string, string[]> = {};
  for (const c of classificationsOf('creature', records)) {
    if (appliesAt(c, day(date), records).result !== 'definite') continue;
    (out[c.provenance!.assertedBy!] ??= []).push(typeName(c));
  }
  for (const list of Object.values(out)) list.sort();
  return out;
}

export const example: Example = {
  name: 'garden-creature',
  summary: 'A child describes an unknown creature, corrects what she called it, sees it change, disagrees with her brother, and links his record of it to hers.',
  definitions,
  records,
  invalid: [
    {
      description: 'a classification naming an observation type (what it is, not what was measured)',
      code: 'classification-kind',
      records: [classify('fig', t('length'), { provenance: nora })],
    },
    {
      description: 'an existence that inherits its time (existence states a point, window or interval)',
      code: 'extent-kind',
      records: [{ ...records.find(r => r.id === 'creature.existence') as ObservationRecord, time: { kind: 'subject' } }],
    },
    {
      description: 'feeding as a caterpillar in late July, when it was asserted to be winged',
      code: 'participant-type',
      records: [{
        id: 'creature-eats-fig', kind: 'relationship', type: t('feeds-on'), basis: 'reported', provenance: nora,
        participants: [{ recordId: 'creature', role: 'eater' }, { recordId: 'fig', role: 'food' }], validity: [interval(day('2026-07-20'), day('2026-07-25'))],
      }],
    },
  ],
  queries: [
    {
      question: 'What had Nora recorded it as, by the end of June 14, 15 and 16? (described first, classified later, then corrected)',
      run: d => Object.fromEntries(['2026-06-14', '2026-06-15', '2026-06-16'].map(date => {
        const known = (r: TemporalRecord) => knownAt(r, day(date), d.records).result === 'definite';
        const mine = (d.records as TemporalRecord[]).filter((r): r is ObservationRecord => r.kind === 'observation' && r.subjectId === 'creature' && r.provenance?.assertedBy === 'nora' && known(r));
        return [date, {
          described: mine.filter(r => r.type.id.startsWith(ns)).length,
          classifiedAs: kinds(mine).map(typeName),
        }];
      })),
      expected: {
        '2026-06-14': { described: 3, classifiedAs: [] },
        '2026-06-15': { described: 3, classifiedAs: ['worm'] },
        '2026-06-16': { described: 3, classifiedAs: ['larva'] },
      },
    },
    {
      question: 'What is it, according to whom, on June 20, July 5 and July 20?',
      run: d => Object.fromEntries(['2026-06-20', '2026-07-05', '2026-07-20'].map(date => [date, whatItIs(d.records as TemporalRecord[], date)])),
      // Nothing is asserted for July 5: the larva has ended and the insect has not begun. Both brother and sister keep their answer.
      expected: { '2026-06-20': { nora: ['larva'] }, '2026-07-05': {}, '2026-07-20': { eli: ['moth'], nora: ['butterfly', 'insect'] } },
    },
    {
      question: 'Which records correct another, and within whose own claims?',
      run: d => correctionContexts(d.records).map(c => `${c.from} corrects ${c.to}: ${c.sharedContext ? 'same party' : 'another party'}`).sort(),
      expected: [
        'creature.kind.larva corrects creature.kind.worm: same party',
        'creature.kind.moth corrects creature.kind.butterfly: another party',
      ],
    },
    {
      question: 'Is Eli\'s caterpillar the same creature, and does saying so merge the records?',
      run: d => ({
        identity: assertedIdentity(d.records, 'creature', 'elis-caterpillar'),
        assertedBy: (d.records as TemporalRecord[]).find(r => r.id === 'same-caterpillar')!.provenance?.assertedBy,
        // Record-level results are identical with or without the identity claim.
        creatureClassifications: classificationsOf('creature', d.records).length,
        withoutIdentity: classificationsOf('creature', d.records.filter(r => r.id !== 'same-caterpillar')).length,
        elisCaterpillar: classificationsOf('elis-caterpillar', d.records).map(typeName),
      }),
      expected: {
        identity: { same: ['same-caterpillar'], distinct: [] }, assertedBy: 'nora',
        creatureClassifications: 4, withoutIdentity: 4, elisCaterpillar: ['larva'],
      },
    },
  ],
  gaps: [
    {
      need: 'Describe something before knowing what it is',
      handling: 'direct',
      how: 'An entity with only a label and descriptive observations is unclassified, which is valid; it can be described, related and photographed. Its classification arrives later as an observation of its own.',
      addressedBy: 'SPEC.md §7.1, §7.3',
    },
    {
      need: 'A mistaken classification corrected, as distinct from the creature changing',
      handling: 'direct',
      how: 'The caterpillar classification corrects the worm one (same party, so the worm is excluded and kept). Caterpillar and winged insect are consecutive, explicitly timed classifications; neither corrects the other, and the entity keeps its identity throughout.',
      addressedBy: 'SPEC.md §7.3, §12.2',
    },
    {
      need: 'Disagreement about what it is (moth or butterfly)',
      handling: 'direct',
      how: 'Classifications from different parties are both kept. The brother\'s "corrects" link is his claim about her record, outside her assertion context, so it is reported as such and excludes nothing.',
      addressedBy: 'SPEC.md §7.3, §12.2',
    },
    {
      need: 'Two children independently recorded the same caterpillar',
      handling: 'direct',
      how: 'core.identity.same-subject between the two entities, attributed to the one who asserts it. Nothing is merged: each record keeps its own classifications.',
      addressedBy: 'SPEC.md §7.3, §12.5',
    },
    {
      need: 'What had been recorded about it on a given day',
      handling: 'direct',
      how: 'recordedAt on each record and knownAt: the worm is on record from June 15 and excluded from June 16, when its correction was recorded.',
      addressedBy: 'SPEC.md §6.4, §12.4',
    },
    {
      need: 'That moth and butterfly cannot both be right, or that the caterpillar and the butterfly are one animal by metamorphosis',
      handling: 'workaround',
      how: 'Not computed. Classifications are not exclusive, and which kinds exclude each other or follow one another is the vocabulary\'s or the application\'s knowledge. Identity through the change is kept simply by classifying one entity.',
      addressedBy: 'By design: SPEC.md §7.3 (classifications are not exclusive)',
    },
  ],
};
