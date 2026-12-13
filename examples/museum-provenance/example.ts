/**
 * Museum provenance (fictional painting): a dealer from about 1922, a
 * collector who owned it "by 1932", a disputed loss in 1941 (the museum's
 * catalogue says a sale, the collector's heirs say a seizure that never
 * transferred title), seventeen years nobody can account for, a museum
 * purchase at auction in 1958, and restitution to the heirs in 2019.
 */
import {
  appliesAt, between, calendar, evaluateAssertions, interval, point, wholePeriod,
  type Dataset, type OccurrenceRecord, type RelationshipRecord, type TemporalRecord, type TypeDefinition,
} from '../../implementations/typescript/src/index.ts';
import { classify, ofType, type Example } from '../example.ts';

const ns = 'org.example.provenance';
const v = '1.0.0';
const t = (name: string) => ({ id: `${ns}.${name}`, version: v });
const year = calendar;
const museum = { assertedBy: 'museum-catalogue' };
const heirs = { assertedBy: 'amsel-heirs' };

const definitions: TypeDefinition[] = [
  { id: `${ns}.artwork`, version: v, kind: 'entity' },
  { id: `${ns}.party`, version: v, kind: 'entity' },
  {
    id: `${ns}.ownership`, version: v, kind: 'relationship', directionality: 'directed',
    roles: [{ id: 'owner', cardinality: { min: 1 }, types: [`${ns}.party`] }, { id: 'work', cardinality: { min: 1, max: 1 }, types: [`${ns}.artwork`] }],
    temporal: { validity: 'required', maxValidityExtents: 1 },
  },
  ...['sale', 'seizure', 'restitution'].map((name): TypeDefinition => ({ id: `${ns}.${name}`, version: v, kind: 'occurrence', roles: [{ id: 'work', types: [`${ns}.artwork`] }, { id: 'party', types: [`${ns}.party`] }] })),
];

const owned = (id: string, owner: string, start: Parameters<typeof interval>[0], end: Parameters<typeof interval>[1], by: object, sources: string[]): RelationshipRecord => ({
  id, kind: 'relationship', type: t('ownership'), basis: 'reported', provenance: { ...by, sourceIds: sources },
  participants: [{ recordId: owner, role: 'owner' }, { recordId: 'orchard', role: 'work' }], validity: [interval(start, end)],
});
const transfer = (id: string, type: string, when: string, party: string, by: object, sources: string[]): TemporalRecord => ({
  id, kind: 'occurrence', type: t(type), basis: 'reported', time: point(year(when)), provenance: { ...by, sourceIds: sources },
  participants: [{ recordId: 'orchard', role: 'work' }, { recordId: party, role: 'party' }],
});

const records: TemporalRecord[] = [
  { id: 'orchard', kind: 'entity', basis: 'reported', label: 'The Orchard at Dusk (oil on canvas)' },
  classify('orchard', t('artwork')),
  ...[['vos', 'Galerie Vos'], ['amsel', 'Ruth Amsel'], ['heirs', 'Heirs of Ruth Amsel'], ['museum', 'City Museum of Art']]
    .flatMap(([id, label]) => [{ id, kind: 'entity', basis: 'reported', label } as TemporalRecord, classify(id!, t('party'))]),
  { id: 'stock-book', kind: 'source', basis: 'reported', label: 'Galerie Vos stock book, 1920–1930', created: wholePeriod('1920', '1930') },
  { id: 'letter-1932', kind: 'source', basis: 'reported', label: 'Letter from Ruth Amsel describing the painting in her drawing room, 1932', created: point(year('1932')) },
  { id: 'auction-1958', kind: 'source', basis: 'reported', label: 'Auction catalogue, lot 88, 1958', created: point(year('1958')) },
  { id: 'claim-2016', kind: 'source', basis: 'reported', label: 'Restitution claim filed by the heirs, 2016', created: point(year('2016')) },

  owned('owned-by-vos', 'vos', between('1921', '1923'), between('1928', '1932'), museum, ['stock-book']),
  // In Vos's stock in 1928, in her drawing room "by 1932": the change of hands is somewhere between.
  owned('owned-by-amsel', 'amsel', between('1928', '1932'), year('1941'), museum, ['stock-book', 'letter-1932']),
  transfer('sale-1941', 'sale', '1941', 'amsel', museum, []),
  // The heirs' account: a seizure, which did not end her ownership; her title passed to her heirs and was restored in 2019.
  transfer('seizure-1941', 'seizure', '1941', 'amsel', heirs, ['claim-2016']),
  owned('owned-by-amsel-per-heirs', 'amsel', between('1928', '1932'), year('1950'), heirs, ['claim-2016']),
  owned('owned-by-heirs-per-heirs', 'heirs', year('1950'), { kind: 'unknown', includes: year('2026') }, heirs, ['claim-2016']),
  // Nothing is recorded from 1941 to 1958. That is a gap in knowledge, not a period of no owner.
  owned('owned-by-museum', 'museum', year('1958'), year('2019'), museum, ['auction-1958']),
  transfer('restitution-2019', 'restitution', '2019', 'heirs', museum, ['claim-2016']),
  owned('owned-by-heirs', 'heirs', year('2019'), { kind: 'unknown', includes: year('2026') }, museum, ['claim-2016']),
];

const ownerships = (d: Dataset) => ofType(d, 'relationship', `${ns}.ownership`);
const ownerOf = (r: RelationshipRecord) => r.participants.find(p => p.role === 'owner')!.recordId;

export const example: Example = {
  name: 'museum-provenance',
  summary: 'A painting\'s chain of ownership with approximate dates, a gap nobody can account for, a disputed wartime loss, and restitution.',
  definitions,
  records,
  invalid: [
    {
      description: 'an ownership whose work is a person',
      code: 'participant-type',
      records: [{ ...owned('owned-by-vos', 'vos', between('1921', '1923'), between('1928', '1932'), museum, ['stock-book']), participants: [{ recordId: 'vos', role: 'owner' }, { recordId: 'amsel', role: 'work' }] }],
    },
  ],
  queries: [
    {
      question: 'Who owned the painting, according to the museum\'s catalogue, in 1925, 1935, 1950 and 1970?',
      run: d => Object.fromEntries(['1925', '1935', '1950', '1970'].map(y => {
        const results = ownerships(d).filter(r => r.provenance?.assertedBy === 'museum-catalogue').map(r => [ownerOf(r), appliesAt(r, year(y), d.records).result] as const);
        return [y, Object.fromEntries(results.filter(([, truth]) => truth !== 'impossible'))];
      })),
      // 1950: the catalogue has no record that could apply; the answer is no information, not "nobody".
      expected: { 1925: { vos: 'definite' }, 1935: { amsel: 'definite' }, 1950: {}, 1970: { museum: 'definite' } },
    },
    {
      question: 'Did Ruth Amsel own the painting in 1945? Per account',
      run: d => evaluateAssertions(ownerships(d).filter(r => ownerOf(r) === 'amsel'), r => appliesAt(r, year('1945'), d.records).result),
      expected: { assertions: [{ recordId: 'owned-by-amsel', result: 'impossible' }, { recordId: 'owned-by-amsel-per-heirs', result: 'definite' }], agreement: 'conflicting' },
    },
    {
      question: 'And in 1930, between the stock book and the letter?',
      run: d => Object.fromEntries(ownerships(d).filter(r => r.provenance?.assertedBy === 'museum-catalogue' && ['vos', 'amsel'].includes(ownerOf(r)))
        .map(r => [ownerOf(r), appliesAt(r, year('1930'), d.records).result])),
      // One of them owned it on any given day of 1930; the records cannot say which.
      expected: { vos: 'possible', amsel: 'possible' },
    },
    {
      question: 'What do the two accounts say happened in 1941, and on what evidence?',
      // "1941" is some day of that year, so each event only possibly fell on a given day of it: ask which could have.
      run: d => (d.records as TemporalRecord[]).filter((r): r is OccurrenceRecord => r.kind === 'occurrence' && appliesAt(r, year('1941'), d.records).result !== 'impossible')
        .map(r => `${r.type!.id.split('.').pop()} (${r.provenance?.assertedBy}; sources: ${(r.provenance?.sourceIds ?? []).join(', ') || 'none'})`),
      expected: ['sale (museum-catalogue; sources: none)', 'seizure (amsel-heirs; sources: claim-2016)'],
    },
  ],
  gaps: [
    {
      need: 'Seventeen years with no known owner',
      handling: 'direct',
      how: 'Nothing is recorded, and nothing is inferred: no ownership applies, which is no information, not a period without an owner.',
      addressedBy: 'SPEC.md §7.6',
    },
    {
      need: 'A change of hands known only to lie between two pieces of evidence (in stock in 1928; "in her collection by 1932")',
      handling: 'direct',
      how: 'The dealer\'s end and the collector\'s start are each between 1928 and 1932. Within those years either may have owned it; outside them the answer is definite.',
      addressedBy: 'SPEC.md §5.1, §5.4',
    },
    {
      need: 'A disputed loss: sale or seizure',
      handling: 'direct',
      how: 'Each account is its own records, attributed and sourced. Her ownership in 1945 is evaluated per account: conflicting.',
      addressedBy: 'SPEC.md §12.1, §12.6',
    },
    {
      need: 'Every claim tied to its evidence',
      handling: 'direct',
      how: 'Source records (stock book, letter, catalogue, claim) cited by provenance.sourceIds. A claim with no source says so.',
      addressedBy: 'SPEC.md §7.10, §12.1',
    },
    {
      need: 'Legal title vs. physical possession',
      handling: 'workaround',
      how: 'Only ownership is modelled here. Possession would be a second relationship type in the vocabulary, with its own validity; the core does not relate the two.',
      addressedBy: 'By design: application vocabulary',
    },
  ],
};
