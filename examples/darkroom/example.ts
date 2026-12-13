import {
  CLASSIFICATION, EXISTENCE, appliesAt, between, bounded, calendar, holdsAt, interval, knownAt,
  point, quantity, seriesOf, valueAt,
  type Dataset, type EntityRecord, type LineageLink, type ObservationRecord,
  type RelationshipRecord, type TemporalExtent, type TypeDefinition,
} from '../../implementations/typescript/src/index.ts';
import { byId, ofType, type Example } from '../example.ts';

const namespace = 'org.example.darkroom';
const ref = (name: string) => ({ id: `${namespace}.${name}`, version: '1.0.0' });
const date = (day: string) => calendar(`2026-${day}`);

const definitions: TypeDefinition[] = [
  { ...ref('enlarger'), kind: 'entity', labels: { en: 'Enlarger' } },
  { ...ref('lens'), kind: 'entity', labels: { en: 'Lens' } },
  {
    ...ref('lens-mount'), kind: 'relationship', directionality: 'directed', labels: { en: 'Lens mount' },
    roles: [
      { id: 'equipment', types: [ref('enlarger').id], cardinality: { min: 1, max: 1 } },
      { id: 'lens', types: [ref('lens').id], cardinality: { min: 1, max: 1 } },
    ],
  },
  {
    ...ref('alignment-offset'), kind: 'observation', labels: { en: 'Alignment offset' },
    semantics: { valueKinds: ['quantity'], unit: 'mm', seriesType: 'gauge', interpolation: 'none',
      subject: { types: [ref('enlarger').id] } },
  },
];

const equipment: EntityRecord[] = [
  { id: 'enlarger', label: 'Studio enlarger', kind: 'entity', basis: 'reported' },
  { id: 'lens-a', label: 'Lens A', kind: 'entity', basis: 'reported' },
  { id: 'lens-b', label: 'Lens B', kind: 'entity', basis: 'reported' },
];

const classify = (id: string, name: string): ObservationRecord => ({
  id: `${id}-class`, kind: 'observation', basis: 'reported', type: CLASSIFICATION, subjectId: id, time: { kind: 'subject' },
  value: { kind: 'category', scheme: 'pertempora', value: ref(name).id, version: ref(name).version },
});

// The studio log attests to continuous existence over these dates. It has no manufacture or disposal dates.
const lifecycle = (id: string, firstConfirmed: string, lastConfirmed: string): ObservationRecord => ({
  id: `${id}-life`, kind: 'observation', basis: 'reported', type: EXISTENCE, subjectId: id,
  time: interval({ kind: 'unknown', includes: date(firstConfirmed) }, { kind: 'unknown', includes: date(lastConfirmed) }),
  value: { kind: 'category', value: 'lifecycle' }, provenance: { sourceIds: ['log'] },
});

const mount = (id: string, lens: string, extent: TemporalExtent): RelationshipRecord => ({
  id, kind: 'relationship', basis: 'reported', type: ref('lens-mount'), validity: [extent],
  participants: [{ recordId: 'enlarger', role: 'equipment' }, { recordId: lens, role: 'lens' }],
});

const sample = (id: string, offset: string, day: string, recorded: string, lineage?: LineageLink[]): ObservationRecord => ({
  id, kind: 'observation', basis: 'reported', type: ref('alignment-offset'), subjectId: 'enlarger',
  time: point(date(day)), recordedAt: date(recorded), value: quantity(offset, 'mm'),
  provenance: { assertedBy: 'studio', sourceIds: ['log'] }, ...(lineage && { lineage }),
});

const oldMount = mount('mount-a', 'lens-a', interval(date('01-01'), date('02-01')));
const newMount = mount('mount-b', 'lens-b', interval(
  bounded(between(date('02-01'), date('02-03'))),
  { kind: 'unknown', includes: date('03-01') },
));

/** Read the series definition and observations from the imported dataset. */
function offsetAsKnownOn(dataset: Dataset, day: string) {
  const definition = dataset.typeDefinitions.find(type => type.id === ref('alignment-offset').id)!;
  const current = ofType(dataset, 'observation', definition.id).filter(record =>
    record.subjectId === 'enlarger' && knownAt(record, date(day), dataset.records).result === 'definite');
  return seriesOf(current, definition);
}

export const example: Example = {
  name: 'darkroom',
  summary: 'A fictional darkroom tracks an enlarger, its interchangeable lenses, and dated alignment readings with a recorded correction.',
  definitions,
  records: [
    ...equipment,
    ...equipment.map(({ id }) => classify(id, id === 'enlarger' ? 'enlarger' : 'lens')),
    lifecycle('enlarger', '01-01', '03-01'),
    lifecycle('lens-a', '01-01', '01-31'),
    lifecycle('lens-b', '02-03', '03-01'),
    { id: 'log', kind: 'source', basis: 'reported', label: 'Fictional studio log' },
    oldMount, newMount,
    sample('original', '1.4', '02-10', '02-11'),
    sample('correction', '0.4', '02-10', '02-13', [{ relation: 'corrects', recordId: 'original' }]),
    sample('later', '0.6', '02-20', '02-20'),
  ],
  invalid: [{
    description: 'an enlarger occupying the lens role',
    records: [mount(newMount.id, 'enlarger', newMount.validity[0]!)],
    code: 'participant-type',
  }],
  queries: [
    {
      question: 'Which lens might have been mounted on each date?',
      run: dataset => {
        const holds = (id: string, day: string) =>
          holdsAt((byId(dataset, id) as RelationshipRecord).validity, date(day));
        return [
          holds('mount-a', '01-31'), holds('mount-a', '02-01'), holds('mount-b', '02-02'),
          holds('mount-b', '03-01'), holds('mount-b', '03-02'),
        ];
      },
      expected: ['definite', 'impossible', 'possible', 'definite', 'possible'],
    },
    {
      question: 'When does the log confirm Lens B existed?',
      run: dataset => ['01-01', '02-03', '03-01', '03-02'].map(day =>
        appliesAt(byId(dataset, 'lens-b-life'), date(day), dataset.records).result),
      expected: ['possible', 'definite', 'definite', 'possible'],
    },
    {
      question: 'What was the February 10 reading as known on February 12 and 14?',
      run: dataset => ['02-12', '02-14'].map(day => {
        const result = valueAt(offsetAsKnownOn(dataset, day), date('02-10'));
        return result.kind === 'observed' ? result.observations.map(o => o.value) : result.kind;
      }),
      expected: [[quantity('1.4', 'mm')], [quantity('0.4', 'mm')]],
    },
    {
      question: 'What is the alignment offset between observations?',
      run: dataset => valueAt(offsetAsKnownOn(dataset, '02-21'), date('02-15')).kind,
      expected: 'unknown',
    },
  ],
  gaps: [
    { need: 'Custom equipment and typed replaceable parts', handling: 'direct', how: 'Classify each entity and constrain the roles of a mount relationship.', addressedBy: 'SPEC.md §7.3, §13.2' },
    { need: 'Keep earlier readings available after a correction', handling: 'direct', how: 'Store both assertions and select the series with known at.', addressedBy: 'SPEC.md §12.2–12.4' },
  ],
};
