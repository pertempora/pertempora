/**
 * Land registry (fictional parcel): a sale that takes effect at closing but
 * reaches the register two and a half weeks later; joint buyers with unequal
 * shares; a lease that lapsed and was renewed; and a right of way granted in
 * perpetuity.
 */
import {
  appliesAt, calendar, holdsAt, holdsDuring, interval, knownAt, unbounded, wholePeriod,
  type Dataset, type RelationshipRecord, type TemporalRecord, type TypeDefinition,
} from '../../implementations/typescript/src/index.ts';
import { classify, describe, ofType, type Example } from '../example.ts';

const ns = 'org.example.land';
const v = '1.0.0';
const t = (name: string) => ({ id: `${ns}.${name}`, version: v });
const day = calendar;
const register = { assertedBy: 'land-register' };

const definitions: TypeDefinition[] = [
  { id: `${ns}.parcel`, version: v, kind: 'entity' },
  { id: `${ns}.party`, version: v, kind: 'entity' },
  {
    id: `${ns}.ownership`, version: v, kind: 'relationship', directionality: 'directed',
    roles: [{ id: 'owner', cardinality: { min: 1 }, types: [`${ns}.party`] }, { id: 'parcel', cardinality: { min: 1, max: 1 }, types: [`${ns}.parcel`] }],
    temporal: { validity: 'required', maxValidityExtents: 1 },
  },
  {
    id: `${ns}.lease`, version: v, kind: 'relationship', directionality: 'directed',
    roles: [{ id: 'tenant', cardinality: { min: 1 }, types: [`${ns}.party`] }, { id: 'parcel', cardinality: { min: 1, max: 1 }, types: [`${ns}.parcel`] }],
    temporal: { validity: 'required' },
  },
  {
    id: `${ns}.right-of-way`, version: v, kind: 'relationship', directionality: 'directed',
    roles: [{ id: 'holder', cardinality: { min: 1, max: 1 }, types: [`${ns}.party`] }, { id: 'parcel', cardinality: { min: 1, max: 1 }, types: [`${ns}.parcel`] }],
    temporal: { validity: 'required' },
  },
  // One owner's share of an ownership: about the relationship, with the owner as a dimension.
  { id: `${ns}.share`, version: v, kind: 'observation', semantics: { valueKinds: ['decimal'], seriesType: 'state', concurrentMax: 1, subject: { recordKinds: ['relationship'], types: [`${ns}.ownership`] } } },
];

const owners = (id: string, who: string[], from: string, until: string | undefined, recorded: string): RelationshipRecord => ({
  id, kind: 'relationship', type: t('ownership'), basis: 'reported', provenance: register, recordedAt: day(recorded),
  participants: [...who.map(recordId => ({ recordId, role: 'owner' })), { recordId: 'plot-17', role: 'parcel' }],
  validity: [interval(day(from), until ? day(until) : { kind: 'unknown', includes: day('2026-12-01') })],
});

const lease: RelationshipRecord = {
  id: 'dara-lease', kind: 'relationship', type: t('lease'), basis: 'contractual', provenance: register,
  participants: [{ recordId: 'dara', role: 'tenant' }, { recordId: 'plot-17', role: 'parcel' }],
  // Lapsed for seventeen months between the two terms.
  validity: [interval(day('2015-01-01'), day('2017-01-01')), interval(day('2018-06-01'), day('2021-06-01'))],
};

const records: TemporalRecord[] = [
  { id: 'plot-17', kind: 'entity', basis: 'reported', label: 'Plot 17, Mill Lane' },
  classify('plot-17', t('parcel')),
  ...[['ana', 'Ana Ruiz'], ['ben', 'Ben Okoro'], ['cora', 'Cora Lind'], ['dara', 'Dara Quinn'], ['water-co', 'Valley Water Company']]
    .flatMap(([id, label]) => [{ id, kind: 'entity', basis: 'reported', label } as TemporalRecord, classify(id!, t('party'))]),

  owners('owned-by-ana', ['ana'], '2010-05-01', '2024-03-15', '2010-05-20'),
  // In effect at closing on 15 March 2024; on the register from 2 April.
  owners('owned-by-ben-and-cora', ['ben', 'cora'], '2024-03-15', undefined, '2024-04-02'),
  describe('owned-by-ben-and-cora', t('share'), { kind: 'decimal', value: '0.6' }, { id: 'share-ben', dimensions: { owner: 'ben' }, provenance: register, recordedAt: day('2024-04-02') }),
  describe('owned-by-ben-and-cora', t('share'), { kind: 'decimal', value: '0.4' }, { id: 'share-cora', dimensions: { owner: 'cora' }, provenance: register, recordedAt: day('2024-04-02') }),

  lease,
  {
    id: 'pipeline-easement', kind: 'relationship', type: t('right-of-way'), basis: 'contractual', provenance: register,
    participants: [{ recordId: 'water-co', role: 'holder' }, { recordId: 'plot-17', role: 'parcel' }],
    // Granted in perpetuity: explicitly without an end, which is not the same as an unknown one.
    validity: [interval(day('2012-09-01'), unbounded)],
  },
];

const ownersAt = (d: Dataset, date: string) => ofType(d, 'relationship', `${ns}.ownership`)
  .filter(r => appliesAt(r, day(date), d.records).result === 'definite')
  .flatMap(r => r.participants.filter(p => p.role === 'owner').map(p => p.recordId));

export const example: Example = {
  name: 'land-registry',
  summary: 'A sale in effect before it is registered, joint owners with shares, a lease that lapsed and resumed, and a right of way in perpetuity.',
  definitions,
  records,
  invalid: [
    {
      description: 'an ownership with no owner',
      code: 'incomplete-cardinality', severity: 'warning',
      records: [{ ...owners('owned-by-ana', [], '2010-05-01', '2024-03-15', '2010-05-20') }],
    },
    {
      description: 'an ownership with two periods (one validity extent at most: a new period is a new ownership)',
      code: 'discontinuous-validity',
      records: [{ ...owners('owned-by-ana', ['ana'], '2010-05-01', '2024-03-15', '2010-05-20'), validity: [interval(day('2010-05-01'), day('2012-01-01')), interval(day('2013-01-01'), day('2024-03-15'))] }],
    },
  ],
  queries: [
    {
      question: 'Who owned plot 17 on 20 March 2024, and whom did the register show?',
      run: d => ({
        owners: ownersAt(d, '2024-03-20'),
        // On record then: only records already registered, whether or not they still applied.
        registered: ofType(d, 'relationship', `${ns}.ownership`).filter(r => knownAt(r, day('2024-03-20'), d.records).result === 'definite').map(r => r.id),
      }),
      expected: { owners: ['ben', 'cora'], registered: ['owned-by-ana'] },
    },
    {
      question: 'What are the joint owners\' shares?',
      run: d => Object.fromEntries(ofType(d, 'observation', `${ns}.share`).map(o => [o.dimensions!.owner, (o.value as { value: string }).value])),
      expected: { ben: '0.6', cora: '0.4' },
    },
    {
      question: 'Was plot 17 leased in mid-2017 and in 2019?',
      run: d => Object.fromEntries(['2017-06-01', '2019-01-01'].map(date => [date, holdsAt(ofType(d, 'relationship', `${ns}.lease`)[0]!.validity, day(date))])),
      expected: { '2017-06-01': 'impossible', '2019-01-01': 'definite' },
    },
    {
      question: 'Was plot 17 leased at some time in 2017, and throughout 2015–2020?',
      run: d => {
        const validity = ofType(d, 'relationship', `${ns}.lease`)[0]!.validity;
        return { 'some time in 2017': holdsDuring(validity, '2017', 'some'), 'throughout 2015–2020': holdsDuring(validity, wholePeriod('2015', '2020'), 'every') };
      },
      // The first term ended on 1 January 2017 and the second began in June 2018; 2015–2020 includes that gap.
      expected: { 'some time in 2017': 'impossible', 'throughout 2015–2020': 'impossible' },
    },
    {
      question: 'Does the water company\'s right of way hold in 2090?',
      run: d => holdsAt(ofType(d, 'relationship', `${ns}.right-of-way`)[0]!.validity, day('2090-01-01')),
      expected: 'definite',
    },
  ],
  gaps: [
    {
      need: 'A sale in effect at closing but registered later',
      handling: 'direct',
      how: 'The ownership\'s validity starts at closing; its recordedAt is the registration day. appliesAt and knownAt answer "who owned it" and "what did the register show" separately.',
      addressedBy: 'SPEC.md §6.4, §12.4',
    },
    {
      need: 'Joint owners',
      handling: 'direct',
      how: 'Two participants in the owner role of one ownership.',
      addressedBy: 'SPEC.md §7.5',
    },
    {
      need: 'Each joint owner\'s share',
      handling: 'workaround',
      how: 'A share observation about the ownership, with the owner named in a dimension. Validation cannot check that the dimension names a participant, or that the shares add up to one.',
      addressedBy: 'Not specified (SPEC.md §21): ownership shares; typed references',
    },
    {
      need: 'A lease that lapsed and was renewed',
      handling: 'direct',
      how: 'Two validity extents on one lease; between them it definitely did not hold. The ownership type allows only one extent, so a gap there is reported.',
      addressedBy: 'SPEC.md §7.6, §13.4',
    },
    {
      need: 'A right granted in perpetuity',
      handling: 'direct',
      how: 'An unbounded end: explicitly without a constraint, unlike an unknown end. It states the grant, not that the pipeline will always be there.',
      addressedBy: 'SPEC.md §5.4',
    },
  ],
};
