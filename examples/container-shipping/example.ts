/**
 * Container shipping (fictional vessel): a crossing from Rotterdam to Halifax.
 * Port calls are in each port's local time; the Halifax arrival was planned
 * and then happened late; positions are reported at instants along the way.
 * The ship's log is kept in ship's time, which the crew moves back an hour at
 * a time on the westbound crossing, so each entry is evaluated in the zone the
 * ship was keeping then.
 */
import {
  PRECEDES, TemporalError, appliesAt, compare, instant, interval, intersects, local, point, prepare, seriesOf, valueAt,
  type Dataset, type ObservationRecord, type OccurrenceRecord, type SpatialReference, type TemporalPosition, type TemporalRecord, type TypeDefinition,
} from '../../implementations/typescript/src/index.ts';
import { classify, describe, ofType, type Example } from '../example.ts';

const ns = 'org.example.shipping';
const v = '1.0.0';
const t = (name: string) => ({ id: `${ns}.${name}`, version: v });
const line = { assertedBy: 'alder-line operations' };

const positionSemantics = { valueKinds: ['geometry' as const], seriesType: 'gauge' as const, interpolation: 'none' as const, subject: { types: [`${ns}.vessel`] } };
const definitions: TypeDefinition[] = [
  { id: `${ns}.vessel`, version: v, kind: 'entity' },
  { id: `${ns}.port`, version: v, kind: 'entity' },
  { id: `${ns}.position`, version: v, kind: 'observation', semantics: positionSemantics },
  { id: `${ns}.port-call`, version: v, kind: 'occurrence', roles: [{ id: 'vessel', types: [`${ns}.vessel`] }, { id: 'port', types: [`${ns}.port`] }] },
  { id: `${ns}.log-entry`, version: v, kind: 'occurrence', roles: [{ id: 'vessel', types: [`${ns}.vessel`] }] },
];

const at = (lon: number, lat: number): SpatialReference => ({ kind: 'geometry', geometry: { type: 'Point', coordinates: [lon, lat] }, role: 'observed', uncertaintyMeters: 30, coordinateDecimals: 4 });
const position = (when: string, lon: number, lat: number) =>
  describe('alder', t('position'), { kind: 'geometry', value: at(lon, lat) }, { id: `alder.position.${when.slice(5, 10)}`, time: point(instant(when)), provenance: { assertedBy: 'AIS receiver' } });

const call = (id: string, port: string, start: string, end: string, zone: string, extra: Partial<OccurrenceRecord> = {}): OccurrenceRecord => ({
  id, kind: 'occurrence', type: t('port-call'), basis: 'reported', provenance: line,
  time: interval(local(start, zone), local(end, zone)),
  participants: [{ recordId: 'alder', role: 'vessel' }, { recordId: port, role: 'port' }], ...extra,
});
/** A log entry in ship's time: a local time with no zone. The zone the ship was keeping is the evaluation context. */
const logEntry = (id: string, when: string, label: string, shipsZone: string): OccurrenceRecord => ({
  id, kind: 'occurrence', type: t('log-entry'), basis: 'reported', time: point(local(when)), label, provenance: { assertedBy: 'master of MS Alder' },
  participants: [{ recordId: 'alder', role: 'vessel' }], extensions: { [ns]: { shipsTime: shipsZone } },
});

const records: TemporalRecord[] = [
  { id: 'alder', kind: 'entity', basis: 'reported', label: 'MS Alder' },
  classify('alder', t('vessel')),
  { id: 'rotterdam', kind: 'entity', basis: 'reported', label: 'Port of Rotterdam' },
  { id: 'halifax', kind: 'entity', basis: 'reported', label: 'Port of Halifax' },
  ...['rotterdam', 'halifax'].map(id => classify(id, t('port'))),

  call('call-rotterdam', 'rotterdam', '2026-03-02T06:00', '2026-03-03T18:00', 'Europe/Amsterdam'),
  call('plan-halifax', 'halifax', '2026-03-11T14:00', '2026-03-12T20:00', 'America/Halifax', { basis: 'planned' }),
  call('call-halifax', 'halifax', '2026-03-12T08:00', '2026-03-13T16:00', 'America/Halifax', { lineage: [{ recordId: 'plan-halifax', relation: 'fulfils' }] }),
  {
    id: 'rotterdam-before-halifax', kind: 'relationship', type: { ...PRECEDES }, basis: 'reported', provenance: line,
    participants: [{ recordId: 'call-rotterdam', role: 'earlier' }, { recordId: 'call-halifax', role: 'later' }], validity: [],
  },

  position('2026-03-04T12:00:00.000Z', -5.1, 49.6),
  position('2026-03-07T12:00:00.000Z', -28.4, 47.9),
  position('2026-03-10T12:00:00.000Z', -52.0, 45.1),

  // Ship's time: an hour behind Rotterdam on the 5th, three hours behind by the 9th.
  logEntry('log-storm', '2026-03-05T22:00', 'Heavy weather; speed reduced', 'Etc/GMT'),
  logEntry('log-repair', '2026-03-09T01:00', 'Steering gear repaired', 'Etc/GMT+2'),
];

const shipsZone = (o: OccurrenceRecord) => (o.extensions![ns] as { shipsTime: string }).shipsTime;

export const example: Example = {
  name: 'container-shipping',
  summary: 'A crossing with port calls in local time, a late arrival against its plan, positions at instants, and a log kept in ship\'s time.',
  definitions,
  records,
  invalid: [
    {
      description: 'a port call naming a vessel as its port',
      code: 'participant-type',
      records: [call('call-rotterdam', 'alder', '2026-03-02T06:00', '2026-03-03T18:00', 'Europe/Amsterdam')],
    },
  ],
  queries: [
    {
      question: 'Was the ship in Rotterdam at 12:00 UTC on 3 March, and in Halifax at 12:00 UTC on 12 March?',
      run: d => {
        const callAt = (id: string, when: string) => appliesAt(d.records.find(r => r.id === id)!, instant(when), d.records).result;
        return { rotterdam: callAt('call-rotterdam', '2026-03-03T12:00:00Z'), halifax: callAt('call-halifax', '2026-03-12T12:00:00Z') };
      },
      // 12:00 UTC is 13:00 in Rotterdam and 08:00 in Halifax: the arrival minute itself.
      expected: { rotterdam: 'definite', halifax: 'definite' },
    },
    {
      question: 'Did the Halifax call begin after its planned arrival?',
      run: d => {
        const start = (id: string) => ((d.records.find(r => r.id === id) as OccurrenceRecord).time as unknown as { start: { position: TemporalPosition } }).start.position;
        return compare(start('call-halifax'), start('plan-halifax'));
      },
      expected: { before: 'impossible', equal: 'impossible', after: 'definite' },
    },
    {
      question: 'Where was the ship at noon UTC on 7 March, and on 8 March?',
      run: d => {
        const series = seriesOf(ofType(d, 'observation', `${ns}.position`), positionSemantics);
        const where = (when: string) => {
          const r = valueAt(series, instant(when));
          return r.kind === 'observed' ? ((r.observations[0]!.value as { value: { geometry: { coordinates: number[] } } }).value.geometry.coordinates) : r.kind;
        };
        return { '7 March': where('2026-03-07T12:00:00.000Z'), '8 March': where('2026-03-08T12:00:00.000Z') };
      },
      // Receiver times are exact to the millisecond (.000). No interpolation along a great circle: between reports the position is unknown.
      expected: { '7 March': [-28.4, 47.9], '8 March': 'unknown' },
    },
    {
      question: 'Was the storm logged before the repair? And can the two entries be combined, each read in the ship\'s time it was written in?',
      run: d => {
        const [storm, repair] = ['log-storm', 'log-repair'].map(id => d.records.find(r => r.id === id) as OccurrenceRecord);
        const when = (o: OccurrenceRecord) => (o.time as unknown as { position: TemporalPosition }).position;
        const a = compare(when(storm!), when(repair!), { timeZone: shipsZone(storm!) });
        // Prepared extents carry their zone; combining two prepared under different zones is refused, not guessed.
        let mixed: string;
        try { intersects(prepare(storm!.time, { timeZone: shipsZone(storm!) }), prepare(repair!.time, { timeZone: shipsZone(repair!) })); mixed = 'combined'; }
        catch (e) { mixed = (e as TemporalError).code; }
        return { stormBeforeRepair: a.before, mixingZones: mixed };
      },
      expected: { stormBeforeRepair: 'definite', mixingZones: 'context-mismatch' },
    },
  ],
  gaps: [
    {
      need: 'Port calls in each port\'s own local time, compared with UTC',
      handling: 'direct',
      how: 'Local date-times with their IANA zone; comparisons with instants are exact.',
      addressedBy: 'SPEC.md §5.1, §5.5',
    },
    {
      need: 'Planned arrival and actual arrival',
      handling: 'direct',
      how: 'A planned port call and a reported one that fulfils it. The plan never becomes history because its date passed.',
      addressedBy: 'SPEC.md §6.5, §6.7',
    },
    {
      need: 'Ship\'s time: log entries in a zone that changes during the voyage',
      handling: 'workaround',
      how: 'Entries are local times without a zone; the zone the ship was keeping is kept in an extension and passed as the evaluation context. Prepared extents capture it, and mixing contexts is refused (context-mismatch). A position-level zone ("local, in the zone of record X") cannot be stated.',
      addressedBy: 'SPEC.md §14.4, §14.5; a per-record zone for a local time is not specified',
    },
    {
      need: 'The route between position reports',
      handling: 'workaround',
      how: 'Positions are a gauge series without interpolation; between reports the position is unknown. A possible trajectory would be derived by the application with its own interpolation and marked derived.',
      addressedBy: 'SPEC.md §11.1, §14.6',
    },
    {
      need: 'Port calls happen in order',
      handling: 'direct',
      how: 'core.time.precedes between the calls, represented and validated, not used to narrow either time.',
      addressedBy: 'SPEC.md §12.7',
    },
  ],
};
