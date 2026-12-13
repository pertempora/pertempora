/**
 * Historical reconstruction: one person's life from three sources that
 * disagree. A parish register, a census return and a gravestone each imply a
 * birth date; two of them are incompatible. The records keep every account,
 * attributed, and a researcher's identity claim joins two person records
 * without merging them. All data is synthetic.
 */
import {
  SAME_SUBJECT, appliesAt, approximately, assertedIdentity, between, calendar, calendarAge, compare, evaluateAssertions, intersects, point, toEDTF, interval,
  type Dataset, type OccurrenceRecord, type TemporalPosition, type TemporalRecord, type TypeDefinition,
} from '../../implementations/typescript/src/index.ts';
import { byId, classifiedAs, classify, describe, ofType, type Example } from '../example.ts';

const ns = 'org.example.genealogy';
const v = '1.0.0';
const t = (name: string) => ({ id: `${ns}.${name}`, version: v });
const lifeEvent = (name: string, role: string): TypeDefinition => ({
  id: `${ns}.${name}`, version: v, kind: 'occurrence', temporal: { extentKinds: ['point'] },
  roles: [{ id: role, cardinality: { min: 1, max: 1 }, types: [`${ns}.person`] }],
});

const definitions: TypeDefinition[] = [
  { id: `${ns}.person`, version: v, kind: 'entity' },
  { id: `${ns}.document`, version: v, kind: 'source' },
  {
    // A name as a source gives it, in its language. A person may have several.
    id: `${ns}.name`, version: v, kind: 'observation',
    semantics: { valueKinds: ['text'], seriesType: 'state', subject: { types: [`${ns}.person`] } },
  },
  {
    // How firmly a researcher holds an identity claim. About the core identity assertion itself,
    // so the claim stays a core.identity.same-subject that assertedIdentity reads.
    id: `${ns}.confidence`, version: v, kind: 'observation',
    semantics: {
      valueKinds: ['category'], seriesType: 'state', concurrentMax: 1,
      categories: { closed: true, codes: { tentative: {}, probable: {}, proven: {} } },
      subject: { recordKinds: ['relationship'], types: [SAME_SUBJECT.id] },
    },
  },
  lifeEvent('birth', 'child'),
  lifeEvent('death', 'deceased'),
  {
    id: `${ns}.marriage`, version: v, kind: 'relationship', directionality: 'symmetric',
    roles: [{ id: 'spouse', cardinality: { min: 2, max: 2 }, types: [`${ns}.person`] }],
    temporal: { validity: 'required', maxValidityExtents: 1 },
  },
  {
    id: `${ns}.parent-child`, version: v, kind: 'relationship', directionality: 'directed',
    roles: [{ id: 'parent', cardinality: { min: 1, max: 1 } }, { id: 'child', cardinality: { min: 1, max: 1 } }],
    temporal: { validity: 'optional' },
  },
];

const doc = (id: string, label: string, citation: string, created: string): TemporalRecord[] =>
  [{ id, kind: 'source', basis: 'reported', label, citation, created: point(created) }, classify(id, t('document'))];
const person = (id: string, label: string, extra: Partial<TemporalRecord> = {}): TemporalRecord[] =>
  [{ id, kind: 'entity', basis: 'reported', label, ...extra } as TemporalRecord, classify(id, t('person'))];
const birth = (id: string, child: string, at: TemporalPosition, source: string, original: string): OccurrenceRecord => ({
  id, kind: 'occurrence', type: t('birth'), basis: 'reported', time: point(at),
  participants: [{ recordId: child, role: 'child' }],
  provenance: { sourceIds: [source], original: { value: original } },
});

const records: TemporalRecord[] = [
  ...doc('register', 'Parish register', 'St. Example baptisms 1842, entry 31', '1842-03-14'),
  ...doc('census', 'Census return', 'Census 1850, district 4, sheet 12', '1850-06-01'),
  ...doc('gravestone', 'Gravestone', 'Old churchyard, row C', '1901'),

  ...person('johann', 'Johann Müller', { provenance: { sourceIds: ['register'] } }),
  describe('johann', t('name'), { kind: 'text', value: 'Johann Müller', language: 'de' }, { time: point('1842-03-14'), provenance: { sourceIds: ['register'] } }),
  ...person('john', 'John Miller', { provenance: { sourceIds: ['census'] } }),
  describe('john', t('name'), { kind: 'text', value: 'John Miller', language: 'en' }, { time: point('1850-06-01'), provenance: { sourceIds: ['census'] } }),
  ...person('maria', 'Maria Weber'),
  ...person('anna', 'Anna Miller'),

  birth('birth-register', 'johann', calendar('1842-03-10'), 'register', 'born the tenth of March'),
  // Aged 8 on census day 1850-06-01: born 1841-06-02 … 1842-06-01.
  birth('birth-census', 'john', between('1841-06-02', '1842-06-01'), 'census', 'age 8'),
  // Died 1901-02-02 "aged 59": born 1841-02-03 … 1842-02-02.
  birth('birth-gravestone', 'johann', between('1841-02-03', '1842-02-02'), 'gravestone', 'aged 59 years'),
  {
    id: 'death', kind: 'occurrence', type: t('death'), basis: 'reported', time: point('1901-02-02'),
    participants: [{ recordId: 'johann', role: 'deceased' }], provenance: { sourceIds: ['gravestone'] },
  },
  {
    id: 'marriage', kind: 'relationship', type: t('marriage'), basis: 'reported',
    participants: [{ recordId: 'john', role: 'spouse' }, { recordId: 'maria', role: 'spouse' }],
    validity: [interval('1866-05-12', '1901-02-02')],
  },
  {
    id: 'anna-parent', kind: 'relationship', type: t('parent-child'), basis: 'reported',
    participants: [{ recordId: 'john', role: 'parent' }, { recordId: 'anna', role: 'child' }],
    validity: [],
  },
  {
    id: 'birth-anna', kind: 'occurrence', type: t('birth'), basis: 'reported', time: point(approximately('1868', 'P2Y')),
    participants: [{ recordId: 'anna', role: 'child' }],
    provenance: { original: { value: 'abt. 1868' }, procedure: 'Researcher convention: "abt." read as within two years' },
  },
  {
    id: 'johann-is-john', kind: 'relationship', type: SAME_SUBJECT, basis: 'reported',
    participants: [{ recordId: 'johann', role: 'record' }, { recordId: 'john', role: 'record' }],
    validity: [],
    provenance: { assertedBy: 'researcher', method: 'inferred', procedure: 'Same parish, spouse and occupation; anglicized name' },
  },
  describe('johann-is-john', t('confidence'), { kind: 'category', value: 'probable' }, { provenance: { assertedBy: 'researcher' } }),
];

/** Every birth account for a person, following identity assertions one step (never transitively). */
function birthAccounts(d: Dataset, person: string) {
  const records = d.records as TemporalRecord[];
  const people = new Set([person, ...classifiedAs(d, `${ns}.person`)
    .filter(other => other !== person && assertedIdentity(records, person, other).same.length)]);
  return ofType(d, 'occurrence', `${ns}.birth`).filter(o => o.participants?.some(p => people.has(p.recordId)));
}
const positionOf = (o: OccurrenceRecord) => { if (o.time.kind !== 'point') throw new Error('shape'); return o.time.position; };

export const example: Example = {
  name: 'historical-reconstruction',
  summary: 'One life from three disagreeing sources: every account kept and attributed, compatibility evaluated, identity asserted but not merged.',
  definitions,
  records,
  invalid: [
    {
      description: 'an identity claim naming only one record (incomplete, not invalid)',
      code: 'incomplete-cardinality', severity: 'warning',
      records: [{ ...(records.find(r => r.id === 'johann-is-john')!), participants: [{ recordId: 'johann', role: 'record' }] } as TemporalRecord],
    },
    {
      description: 'an identity claim held with confidence "certain" (not in the vocabulary)',
      code: 'category-code',
      records: [describe('johann-is-john', t('confidence'), { kind: 'category', value: 'certain' }, { provenance: { assertedBy: 'researcher' } })],
    },
  ],
  queries: [
    {
      question: 'Which birth accounts can both be true?',
      run: d => {
        const accounts = birthAccounts(d, 'johann');
        const pairs: Record<string, string> = {};
        for (let i = 0; i < accounts.length; i++) for (let j = i + 1; j < accounts.length; j++) {
          pairs[`${accounts[i]!.id} & ${accounts[j]!.id}`] = intersects(accounts[i]!.time, accounts[j]!.time);
        }
        return pairs;
      },
      // The register (10 March 1842) and the gravestone (by 2 February 1842) cannot both be right.
      expected: {
        'birth-register & birth-census': 'possible',
        'birth-register & birth-gravestone': 'impossible',
        'birth-census & birth-gravestone': 'possible',
      },
    },
    {
      question: 'Was he born before 1 March 1842? (evaluated per account, never combined)',
      run: d => evaluateAssertions(birthAccounts(d, 'johann'), o => compare(positionOf(o), calendar('1842-03-01')).before),
      expected: {
        assertions: [
          { recordId: 'birth-register', result: 'impossible' },
          { recordId: 'birth-census', result: 'possible' },
          { recordId: 'birth-gravestone', result: 'definite' },
        ],
        agreement: 'conflicting',
      },
    },
    {
      question: 'How old was he at his marriage, by each account?',
      run: d => Object.fromEntries(birthAccounts(d, 'johann').map(o => {
        const age = calendarAge(positionOf(o), calendar('1866-05-12'), { leapDay: 'march-1' }).value;
        return [o.provenance!.sourceIds![0], [age.minimum, age.maximum]];
      })),
      expected: { register: [24, 24], census: [23, 24], gravestone: [24, 25] },
    },
    {
      question: 'Was Anna born before the marriage? ("abt. 1868")',
      run: d => ({
        // As written in the source: "about" alone carries no tolerance, and the model will not invent one.
        asWritten: compare(approximately('1868'), calendar('1866-05-12')).before,
        // With the researcher's stated convention (within two years: 1866–1870), recorded on the record.
        withConvention: compare(positionOf(byId(d, 'birth-anna') as OccurrenceRecord), calendar('1866-05-12')).before,
      }),
      expected: { asWritten: 'indeterminate', withConvention: 'possible' },
    },
    {
      question: 'The census account in EDTF, with what the conversion loses',
      run: d => toEDTF((byId(d, 'birth-census') as OccurrenceRecord).time),
      expected: { value: '[1841-06-02..1842-06-01]', losses: [] },
    },
    {
      question: 'Which name observations apply on the parish entry date and on census day?',
      run: d => Object.fromEntries(ofType(d, 'observation', `${ns}.name`).map(o => [
        o.id, ['1842-03-14', '1850-06-01'].map(day => appliesAt(o, calendar(day), d.records).result),
      ])),
      expected: { 'johann.name': ['definite', 'impossible'], 'john.name': ['impossible', 'definite'] },
    },
    {
      question: 'Who claims Johann and John are the same person, and how firmly?',
      run: d => ofType(d, 'relationship', SAME_SUBJECT.id).map(r => ({
        people: r.participants.map(p => p.recordId), assertedBy: r.provenance?.assertedBy,
        confidence: ofType(d, 'observation', `${ns}.confidence`).filter(o => o.subjectId === r.id).map(o => o.value.kind === 'category' ? o.value.value : '?'),
      })),
      expected: [{ people: ['johann', 'john'], assertedBy: 'researcher', confidence: ['probable'] }],
    },
  ],
  gaps: [
    {
      need: 'Identity across records, and evaluation per account',
      handling: 'direct',
      how: 'core.identity.same-subject, read with assertedIdentity, and evaluateAssertions/agreement for per-account results ("conflicting" for the birth date).',
      addressedBy: 'SPEC.md §12.5, §12.6',
    },
    {
      need: 'A constrained confidence vocabulary on identity claims (tentative / probable / proven)',
      handling: 'direct',
      how: 'Confidence is an observation about the claim, with a closed vocabulary and a subject constraint naming the core type. The claim stays a core identity assertion; its confidence is validated ("certain" is rejected); a later reassessment is another observation, attributed and correctable.',
      addressedBy: 'SPEC.md §7.9, §13.3, §13.5',
    },
    {
      need: 'Dates derived from a stated age ("aged 59" on a date of death)',
      handling: 'workaround',
      how: 'The between range was computed by hand and the wording kept in provenance.original. The core has calendarAge (date → age) but no inverse (age at a date → birth range).',
      addressedBy: 'Not specified (SPEC.md §21): future work, calendars and dating (future/calendars-and-dating.md), age conventions',
    },
    {
      need: '"About 1868" with a conventional tolerance (genealogists often read ±2 years)',
      handling: 'direct',
      how: 'approximately(1868, P2Y), with the convention recorded in provenance. "About" with no stated tolerance stays indeterminate.',
      addressedBy: 'SPEC.md §5.2',
    },
  ],
};
