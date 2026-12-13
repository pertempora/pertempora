/**
 * Contested hypothesis (fictional): two researchers propose that orchard
 * blight is caused by a soil fungus, against the growers' long-held view that
 * late frost causes it. A greenhouse trial supports the one and contradicts
 * the other; the growers' assessments change; a review panel later asserts
 * the cause. The hypothesis exists from its formulation, whether or not it is
 * true, and the proposed causal claim stays beside the later asserted one.
 */
import {
  EXISTENCE, appliesAt, baselineSelection, calendar, existsAt, interval, knownAt, point, window,
  type Dataset, type ObservationRecord, type RelationshipRecord, type TemporalRecord, type TypeDefinition,
} from '../../implementations/typescript/src/index.ts';
import { classify, describe, ofType, type Example } from '../example.ts';

const ns = 'org.example.orchard-science';
const v = '1.0.0';
const t = (name: string) => ({ id: `${ns}.${name}`, version: v });
const year = calendar;

const authors = 'halloran-and-okafor';
const growers = 'growers-society';
const panel = 'blight-review-panel';

const definitions: TypeDefinition[] = [
  ...['researcher', 'organism', 'disease', 'hypothesis'].map((name): TypeDefinition => ({ id: `${ns}.${name}`, version: v, kind: 'entity' })),
  { id: `${ns}.proposition`, version: v, kind: 'observation', semantics: { valueKinds: ['text'], subject: { types: [`${ns}.hypothesis`] } } },
  {
    // A party's view of a hypothesis, over time. One view per party: the dimension names whose view it is.
    id: `${ns}.assessment`, version: v, kind: 'observation',
    semantics: {
      valueKinds: ['category'], seriesType: 'state', concurrentMax: 1,
      categories: { closed: true, codes: { supported: {}, contested: {}, accepted: {}, rejected: {} } },
      subject: { types: [`${ns}.hypothesis`] },
    },
  },
  {
    id: `${ns}.causes`, version: v, kind: 'relationship', directionality: 'directed',
    roles: [
      { id: 'cause', cardinality: { min: 1, max: 1 }, types: [`${ns}.organism`] },
      { id: 'effect', cardinality: { min: 1, max: 1 }, types: [`${ns}.disease`] },
    ],
  },
  // Evidence is an occurrence (a trial, a survey); what it bears on is a hypothesis.
  ...['supports', 'contradicts'].map((name): TypeDefinition => ({
    id: `${ns}.${name}`, version: v, kind: 'relationship', directionality: 'directed',
    roles: [
      { id: 'evidence', cardinality: { min: 1, max: 1 }, recordKinds: ['occurrence'] },
      { id: 'claim', cardinality: { min: 1, max: 1 }, types: [`${ns}.hypothesis`] },
    ],
  })),
  { id: `${ns}.publication`, version: v, kind: 'occurrence', roles: [{ id: 'author' }, { id: 'work', types: [`${ns}.hypothesis`] }] },
  { id: `${ns}.trial`, version: v, kind: 'occurrence', roles: [{ id: 'investigator' }, { id: 'subject' }] },
];

/** Still the view when last checked. */
const stillIn2026 = { kind: 'unknown' as const, includes: year('2026') };

const assessment = (id: string, hypothesis: string, party: string, view: string, from: string, until: 'superseded' | 'open'): ObservationRecord =>
  describe(hypothesis, t('assessment'), { kind: 'category', value: view }, {
    id, time: interval(year(from), until === 'superseded' ? { kind: 'superseded' } : stillIn2026),
    dimensions: { assessor: party }, provenance: { assertedBy: party },
  });

const causes = (id: string, extra: Partial<RelationshipRecord>): RelationshipRecord => ({
  id, kind: 'relationship', type: t('causes'), basis: 'reported',
  participants: [{ recordId: 'rootmould', role: 'cause' }, { recordId: 'blight', role: 'effect' }],
  // A general causal claim: no period of validity is recorded, which is not "always" (§7.6).
  validity: [], ...extra,
});

const bearsOn = (id: string, how: 'supports' | 'contradicts', hypothesis: string): RelationshipRecord => ({
  id, kind: 'relationship', type: t(how), basis: 'reported', provenance: { assertedBy: authors },
  participants: [{ recordId: 'greenhouse-trial', role: 'evidence' }, { recordId: hypothesis, role: 'claim' }], validity: [],
});

const records: TemporalRecord[] = [
  { id: 'halloran', kind: 'entity', basis: 'reported', label: 'Dr Ines Halloran' },
  { id: 'okafor', kind: 'entity', basis: 'reported', label: 'Dr Piet Okafor' },
  ...['halloran', 'okafor'].map(id => classify(id, t('researcher'))),
  { id: 'rootmould', kind: 'entity', basis: 'reported', label: 'rootmould, a soil fungus' },
  classify('rootmould', t('organism')),
  { id: 'blight', kind: 'entity', basis: 'reported', label: 'orchard blight' },
  classify('blight', t('disease')),

  // The hypotheses are things that exist. That says nothing about whether their propositions are true.
  { id: 'fungus-hypothesis', kind: 'entity', basis: 'reported', label: 'The fungus hypothesis' },
  classify('fungus-hypothesis', t('hypothesis')),
  {
    id: 'fungus-hypothesis.existence', kind: 'observation', type: { ...EXISTENCE }, basis: 'reported', subjectId: 'fungus-hypothesis',
    time: interval(year('2010'), stillIn2026), value: { kind: 'category', value: 'lifecycle' },
  },
  describe('fungus-hypothesis', t('proposition'), { kind: 'text', value: 'Rootmould in the soil causes orchard blight.' }),
  { id: 'frost-hypothesis', kind: 'entity', basis: 'reported', label: 'The frost hypothesis' },
  classify('frost-hypothesis', t('hypothesis')),
  {
    id: 'frost-hypothesis.existence', kind: 'observation', type: { ...EXISTENCE }, basis: 'reported', subjectId: 'frost-hypothesis',
    time: interval(year('1950'), stillIn2026), value: { kind: 'category', value: 'existed' },
  },
  describe('frost-hypothesis', t('proposition'), { kind: 'text', value: 'A late frost causes orchard blight.' }),

  // Proposing it is a reported occurrence. What it proposes is a hypothetical claim, attributed to its authors.
  {
    id: 'paper', kind: 'occurrence', type: t('publication'), basis: 'reported', time: window(year('2010'), year('2011')),
    label: 'Halloran and Okafor report rootmould in the soil of every blighted orchard they surveyed',
    participants: [{ recordId: 'halloran', role: 'author' }, { recordId: 'okafor', role: 'author' }, { recordId: 'fungus-hypothesis', role: 'work' }],
  },
  causes('proposed-cause', { basis: 'hypothetical', provenance: { assertedBy: authors }, recordedAt: year('2011') }),

  {
    id: 'greenhouse-trial', kind: 'occurrence', type: t('trial'), basis: 'reported', time: point(year('2013')),
    label: 'Halloran inoculates frost-free greenhouse trees with rootmould; blight appears',
    participants: [{ recordId: 'halloran', role: 'investigator' }, { recordId: 'rootmould', role: 'subject' }],
  },
  bearsOn('trial-supports-fungus', 'supports', 'fungus-hypothesis'),
  bearsOn('trial-contradicts-frost', 'contradicts', 'frost-hypothesis'),

  // Views over time, per party. Each holds until that party's next view begins.
  assessment('growers-on-frost.1', 'frost-hypothesis', growers, 'accepted', '1950', 'superseded'),
  assessment('growers-on-frost.2', 'frost-hypothesis', growers, 'rejected', '2016', 'open'),
  assessment('growers-on-fungus.1', 'fungus-hypothesis', growers, 'contested', '2011', 'superseded'),
  assessment('growers-on-fungus.2', 'fungus-hypothesis', growers, 'accepted', '2016', 'open'),
  assessment('authors-on-fungus', 'fungus-hypothesis', authors, 'supported', '2010', 'open'),

  // Later, the cause is asserted as fact by a review panel: a separate, reported claim. The hypothetical one remains.
  causes('asserted-cause', { provenance: { assertedBy: panel }, recordedAt: year('2016') }),
];

const causalClaims = (d: Dataset) => ofType(d, 'relationship', `${ns}.causes`);

function viewsIn(d: Dataset, at: string) {
  const out: Record<string, Record<string, string>> = {};
  for (const o of ofType(d, 'observation', `${ns}.assessment`)) {
    if (appliesAt(o, year(at), d.records).result !== 'definite' || o.value.kind !== 'category') continue;
    (out[o.subjectId] ??= {})[o.provenance!.assertedBy!] = o.value.value;
  }
  return out;
}

export const example: Example = {
  name: 'contested-hypothesis',
  summary: 'A fictional scientific hypothesis: its existence, the claim it proposes, evidence for and against, changing views per party, and a later asserted cause.',
  definitions,
  records,
  invalid: [
    {
      description: 'the authors\' view filed under the growers\' assessor dimension (two concurrent views in one series)',
      code: 'concurrent-states', severity: 'warning',
      records: [{ ...assessment('authors-on-fungus', 'fungus-hypothesis', authors, 'supported', '2010', 'open'), dimensions: { assessor: growers } }],
    },
    {
      description: 'a researcher given as evidence (evidence is an occurrence)',
      code: 'record-kind',
      records: [{ ...bearsOn('trial-supports-fungus', 'supports', 'fungus-hypothesis'), participants: [{ recordId: 'halloran', role: 'evidence' }, { recordId: 'fungus-hypothesis', role: 'claim' }] }],
    },
    {
      description: 'an assessment outside the closed vocabulary ("proven")',
      code: 'category-code',
      records: [assessment('growers-on-fungus.2', 'fungus-hypothesis', growers, 'proven', '2016', 'open')],
    },
  ],
  queries: [
    {
      question: 'Did the fungus hypothesis exist in 2005 and in 2015?',
      run: d => Object.fromEntries(['2005', '2015'].map(y => [y,
        existsAt(ofType(d, 'observation', EXISTENCE.id).filter(o => o.subjectId === 'fungus-hypothesis'), year(y)).assertions.map(a => a.result)])),
      // A lifecycle: it did not exist before it was formulated. Existing says nothing about being true.
      expected: { 2005: ['impossible'], 2015: ['definite'] },
    },
    {
      question: 'Which claims that rootmould causes blight were on record in 2012 and in 2017, and on what basis?',
      run: d => Object.fromEntries(['2012', '2017'].map(y => [y, causalClaims(d)
        .filter(r => knownAt(r, year(y), d.records).result === 'definite')
        .map(r => `${r.id}: ${r.basis}, by ${r.provenance?.assertedBy}`)])),
      expected: {
        2012: [`proposed-cause: hypothetical, by ${authors}`],
        2017: [`proposed-cause: hypothetical, by ${authors}`, `asserted-cause: reported, by ${panel}`],
      },
    },
    {
      question: 'Which causal claims are in the baseline, and which are only contemplated?',
      run: d => {
        const baseline = new Set(baselineSelection(d.records).map(r => r.id));
        return { baseline: causalClaims(d).filter(r => baseline.has(r.id)).map(r => r.id), contemplated: causalClaims(d).filter(r => !baseline.has(r.id)).map(r => r.id) };
      },
      expected: { baseline: ['asserted-cause'], contemplated: ['proposed-cause'] },
    },
    {
      question: 'What did each party think of each hypothesis in 2013 and in 2018?',
      run: d => ({ 2013: viewsIn(d, '2013'), 2018: viewsIn(d, '2018') }),
      expected: {
        2013: { 'frost-hypothesis': { [growers]: 'accepted' }, 'fungus-hypothesis': { [growers]: 'contested', [authors]: 'supported' } },
        2018: { 'frost-hypothesis': { [growers]: 'rejected' }, 'fungus-hypothesis': { [growers]: 'accepted', [authors]: 'supported' } },
      },
    },
    {
      question: 'What evidence bears on each hypothesis, and which way?',
      run: d => Object.fromEntries(['supports', 'contradicts'].map(how => [how, ofType(d, 'relationship', `${ns}.${how}`)
        .map(r => `${r.participants.find(p => p.role === 'evidence')!.recordId} → ${r.participants.find(p => p.role === 'claim')!.recordId}`)])),
      expected: { supports: ['greenhouse-trial → fungus-hypothesis'], contradicts: ['greenhouse-trial → frost-hypothesis'] },
    },
  ],
  gaps: [
    {
      need: 'A hypothesis that exists, distinct from whether it is true',
      handling: 'direct',
      how: 'The hypothesis is an entity with a lifecycle from its formulation; its proposition is an observation about it. Nothing about its existence evaluates the proposition.',
      addressedBy: 'SPEC.md §7.1, §7.2',
    },
    {
      need: 'A proposed causal claim, and the same claim later asserted as fact, both kept',
      handling: 'direct',
      how: 'Two causes relationships: one with basis "hypothetical", attributed to the authors; one reported, attributed to the panel. Neither corrects the other. baselineSelection separates them, and recordedAt with knownAt says when each was on record.',
      addressedBy: 'SPEC.md §6.4, §6.5, §12.4',
    },
    {
      need: 'Evidence for one hypothesis and against another',
      handling: 'direct',
      how: 'supports and contradicts relationships whose evidence role accepts only occurrences (recordKinds) and whose claim role accepts hypotheses.',
      addressedBy: 'SPEC.md §7.5, §13.3',
    },
    {
      need: 'Each party\'s view, changing over time',
      handling: 'direct',
      how: 'Assessment observations in a closed vocabulary, attributed to the party, each holding until that party\'s next view begins (a superseded end).',
      addressedBy: 'SPEC.md §8.3, §9.2, §12.1',
    },
    {
      need: 'One current view per party, with views from different parties not counted as conflicting states',
      handling: 'workaround',
      how: 'An "assessor" dimension repeats the asserting party, so each party\'s views form their own state series with concurrentMax 1. Without it, the authors\' "supported" and the growers\' "contested" would be one series, reported as concurrent states.',
      addressedBy: 'Open question (SPEC.md §21): series identity and dimension semantics. By design, §10.5 reports disagreement between parties as concurrency',
    },
    {
      need: 'A general claim with no period of its own ("rootmould causes blight")',
      handling: 'workaround',
      how: 'The causes relationships record no validity, which means "not recorded", not "always"; whether they hold at a time is indeterminate. When each was claimed is its recording time.',
      addressedBy: 'SPEC.md §7.6 (empty validity is unrecorded)',
    },
    {
      need: 'Which hypothesis is right',
      handling: 'workaround',
      how: 'Not computed. The records hold the claims, the evidence and every party\'s view; weighing them is the reader\'s.',
      addressedBy: 'By design: SPEC.md §12.6 (agreement describes, it is not evidence)',
    },
  ],
};
