/**
 * Sports results: a championship final and its heat. Eighteen months later the
 * federation disqualifies the winner for doping: it withdraws her result and
 * corrects the others' places. The athlete disputes it; her withdrawal of the
 * federation's withdrawal is her claim, not a reinstatement. Two athletes share
 * a name, and the federation asserts they are different people.
 */
import {
  DISTINCT_SUBJECT, PRECEDES, WITHDRAWAL, assertedIdentity, calendar, exclusions, knownAt, point,
  type Dataset, type ObservationRecord, type RelationshipRecord, type TemporalRecord, type TypeDefinition,
} from '../../implementations/typescript/src/index.ts';
import { classify, describe, ofType, type Example } from '../example.ts';

const ns = 'org.example.athletics';
const v = '1.0.0';
const t = (name: string) => ({ id: `${ns}.${name}`, version: v });
const day = calendar;
const federation = { assertedBy: 'federation' };

const definitions: TypeDefinition[] = [
  { id: `${ns}.athlete`, version: v, kind: 'entity' },
  { id: `${ns}.race`, version: v, kind: 'occurrence', roles: [{ id: 'competitor' }] },
  {
    id: `${ns}.placing`, version: v, kind: 'relationship', directionality: 'directed',
    roles: [
      { id: 'race', cardinality: { min: 1, max: 1 }, recordKinds: ['occurrence'] },
      { id: 'athlete', cardinality: { min: 1, max: 1 }, types: [`${ns}.athlete`] },
    ],
  },
  // A placing's rank is about the placing, and holds whenever it does: at the final.
  { id: `${ns}.rank`, version: v, kind: 'observation', semantics: { valueKinds: ['integer'], seriesType: 'state', concurrentMax: 1, subject: { recordKinds: ['relationship'], types: [`${ns}.placing`] } } },
];

const athletes: [string, string][] = [['julie-moreau', 'Julie Moreau'], ['jean-moreau', 'Jean Moreau'], ['lindqvist', 'Sara Lindqvist'], ['abara', 'Ngozi Abara']];

const placing = (athlete: string): RelationshipRecord => ({
  id: `final.${athlete}`, kind: 'relationship', type: t('placing'), basis: 'reported', provenance: federation, recordedAt: day('2019-08-25'),
  // The placing is the result of the final, so it holds at the final.
  participants: [{ recordId: 'final', role: 'race' }, { recordId: athlete, role: 'athlete' }], validity: [point(day('2019-08-25'))],
});
const rank = (athlete: string, value: number, extra: Partial<ObservationRecord> = {}) =>
  describe(`final.${athlete}`, t('rank'), { kind: 'integer', value: String(value) }, { provenance: federation, recordedAt: day('2019-08-25'), ...extra });

const withdrawal = (id: string, of: string, reason: string, by: string, recorded: string): ObservationRecord => ({
  id, kind: 'observation', type: { ...WITHDRAWAL }, basis: 'reported', subjectId: of, time: { kind: 'unknown' },
  value: { kind: 'category', value: reason }, provenance: { assertedBy: by }, recordedAt: day(recorded),
});

const records: TemporalRecord[] = [
  ...athletes.flatMap(([id, label]) => [{ id, kind: 'entity', basis: 'reported', label } as TemporalRecord, classify(id, t('athlete'))]),
  // Same surname, same initial, same event: the federation says they are different people.
  {
    id: 'two-moreaus', kind: 'relationship', type: { ...DISTINCT_SUBJECT }, basis: 'reported', provenance: federation,
    participants: [{ recordId: 'julie-moreau', role: 'record' }, { recordId: 'jean-moreau', role: 'record' }], validity: [],
  },
  {
    id: 'heat', kind: 'occurrence', type: t('race'), basis: 'reported', time: point(day('2019-08-23')), label: 'Semi-final heat', provenance: federation,
    participants: ['julie-moreau', 'jean-moreau', 'lindqvist', 'abara'].map(recordId => ({ recordId, role: 'competitor' })),
  },
  {
    id: 'final', kind: 'occurrence', type: t('race'), basis: 'reported', time: point(day('2019-08-25')), label: '10,000 m final', provenance: federation,
    participants: ['julie-moreau', 'lindqvist', 'abara'].map(recordId => ({ recordId, role: 'competitor' })),
  },
  {
    id: 'heat-before-final', kind: 'relationship', type: { ...PRECEDES }, basis: 'reported', provenance: federation,
    participants: [{ recordId: 'heat', role: 'earlier' }, { recordId: 'final', role: 'later' }], validity: [],
  },
  placing('julie-moreau'), rank('julie-moreau', 1),
  placing('lindqvist'), rank('lindqvist', 2),
  placing('abara'), rank('abara', 3),

  // 2021: disqualified. Her placing is withdrawn (nothing replaces it); the others' ranks are corrected.
  withdrawal('dq-moreau', 'final.julie-moreau', 'disqualified', 'federation', '2021-03-10'),
  rank('lindqvist', 1, { id: 'final.lindqvist.rank.2', recordedAt: day('2021-03-10'), lineage: [{ recordId: 'final.lindqvist.rank', relation: 'corrects' }] }),
  rank('abara', 2, { id: 'final.abara.rank.2', recordedAt: day('2021-03-10'), lineage: [{ recordId: 'final.abara.rank', relation: 'corrects' }] }),
  // Her appeal: she withdraws the federation's withdrawal. Another party's withdrawal is a disagreement.
  withdrawal('appeal-moreau', 'dq-moreau', 'disputed', 'julie-moreau', '2021-05-02'),
];

/** The champion as on record at a day: the rank-1 placings known then, not excluded by their own party. */
function championOnRecord(d: Dataset, date: string) {
  const at = (r: TemporalRecord) => knownAt(r, day(date), d.records).result === 'definite';
  const placings = ofType(d, 'relationship', `${ns}.placing`).filter(at);
  return ofType(d, 'observation', `${ns}.rank`)
    .filter(o => at(o) && o.value.kind === 'integer' && o.value.value === '1' && placings.some(p => p.id === o.subjectId))
    .map(o => placings.find(p => p.id === o.subjectId)!.participants.find(p => p.role === 'athlete')!.recordId);
}

export const example: Example = {
  name: 'sports-results',
  summary: 'A championship result withdrawn for doping, places corrected, a disputed appeal, two athletes with one name, and a heat that precedes the final.',
  definitions,
  records,
  invalid: [
    {
      description: 'an ordering between an athlete and a race (precedes relates occurrences)',
      code: 'record-kind',
      records: [{
        id: 'heat-before-final', kind: 'relationship', type: { ...PRECEDES }, basis: 'reported', provenance: federation,
        participants: [{ recordId: 'abara', role: 'earlier' }, { recordId: 'final', role: 'later' }], validity: [],
      }],
    },
    {
      description: 'the federation withdrawing its own withdrawal, and the athlete\'s appeal withdrawing that: a cycle',
      code: 'withdrawal-cycle',
      records: [withdrawal('appeal-moreau', 'dq-moreau', 'disputed', 'federation', '2021-05-02'), withdrawal('dq-moreau', 'appeal-moreau', 'disqualified', 'federation', '2021-03-10')],
    },
  ],
  queries: [
    {
      question: 'Who was the 2019 champion, as on record in 2020 and in 2022?',
      run: d => ({ 2020: championOnRecord(d, '2020-01-01'), 2022: championOnRecord(d, '2022-01-01') }),
      expected: { 2020: ['julie-moreau'], 2022: ['lindqvist'] },
    },
    {
      question: 'What does the federation no longer assert, and does the athlete\'s appeal change that?',
      run: d => {
        const { excluded } = exclusions(d.records);
        return Object.fromEntries([...excluded].sort(([a], [b]) => a.localeCompare(b)).map(([id, by]) => [id, by.map(e => `${e.relation} by ${e.by}`)]));
      },
      // The appeal is outside the federation's assertion context, so the withdrawal stands, and so do the corrections.
      expected: {
        'final.abara.rank': ['corrects by final.abara.rank.2'],
        'final.julie-moreau': ['withdraws by dq-moreau'],
        'final.lindqvist.rank': ['corrects by final.lindqvist.rank.2'],
      },
    },
    {
      question: 'Are Julie Moreau and Jean Moreau the same athlete?',
      run: d => assertedIdentity(d.records, 'julie-moreau', 'jean-moreau'),
      expected: { same: [], distinct: ['two-moreaus'] },
    },
    {
      question: 'Is the disqualified placing still in the dataset?',
      run: d => d.records.some(r => r.id === 'final.julie-moreau'),
      expected: true,
    },
  ],
  gaps: [
    {
      need: 'A result taken away, with nothing replacing it',
      handling: 'direct',
      how: 'A core.withdrawal of the placing by the federation (reason "disqualified"), recorded in 2021. The placing is kept and excluded from evaluation from then on; its rank inherits the placing\'s time, which becomes unknown.',
      addressedBy: 'SPEC.md §12.3, §12.4',
    },
    {
      need: 'An athlete disputes the disqualification',
      handling: 'direct',
      how: 'Her withdrawal of the federation\'s withdrawal is outside its assertion context: kept, reported, and a disagreement. Only the federation could reinstate the result by withdrawing its own withdrawal.',
      addressedBy: 'SPEC.md §12.2, §12.3',
    },
    {
      need: 'Two athletes with the same name',
      handling: 'direct',
      how: 'core.identity.distinct-subject, attributed to the federation. Nothing is inferred from the matching names either way.',
      addressedBy: 'SPEC.md §6.2, §12.5',
    },
    {
      need: 'The heat came before the final',
      handling: 'direct',
      how: 'core.time.precedes between the two occurrences, validated to relate occurrences. Operations do not use it to narrow either time.',
      addressedBy: 'SPEC.md §12.7',
    },
    {
      need: 'An external authority (an arbitration court) overruling the federation',
      handling: 'workaround',
      how: 'A correction or withdrawal may declare authority beyond its own context (provenance.authority), but the declaration is preserved and reported, never acted on. Whose ruling prevails is the application\'s decision.',
      addressedBy: 'By design: SPEC.md §12.2 (declared authority is not an established privilege)',
    },
  ],
};
