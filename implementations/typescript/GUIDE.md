# pertempora TypeScript guide

Start with the [README](README.md) for a quick example and setup. This guide covers the TypeScript API and its implementation choices. The [specification](https://github.com/pertempora/pertempora/blob/main/SPEC.md) defines the portable records and reasoning semantics.

EDTF (the Extended Date/Time Format, ISO 8601-2) and the libraries built on it describe one uncertain *date*: `1950~`, `193X`, `1985/..`. pertempora works one level up. It describes the *records* those dates belong to: things, the relationships between them, events and observations, each with its own timeline, who said it, on what basis, and what has since been corrected. pertempora reads and writes a subset of EDTF and reports exactly what is lost each way (see [EDTF support](#edtf-support-a-documented-subset)). Use an EDTF library to parse and display date strings, and pertempora for what those dates are about.

### Application responsibilities

Applications choose how to store their records, what types to define, and how to act on conflicting evidence. The reference implementation delegates calendar arithmetic, time zones, and durations to the Temporal API through [`temporal-polyfill`](https://github.com/fullcalendar/temporal-polyfill). Its [private civil-time module](src/civil.ts) keeps Temporal types out of the public API and interchange.

### Who is this for

- **Archives, history and family history:** sources that are vague, contradict each other, and get revised.
- **Research data:** observations that need their basis, provenance and precision kept with them.
- **Audit trails and records management:** systems that must answer "what did we know, and when?"
- **Anyone exchanging time-based data** between systems that each handle uncertainty differently, and wanting the losses reported rather than hidden.

## Capabilities

| Area | Capabilities |
|---|---|
| Calendar | Proleptic Gregorian arithmetic for complete years `-271820` through `+275759`, including year zero. Explicit month-overflow and leap-day rules. Completed years. |
| Positions | Calendar dates at year, month or day precision. Local date-times. Instants. Approximate, `between` and unknown positions. |
| Extents | Points, intervals (durations), windows (possible occurrence ranges) and unknown extents. Boundaries can be known, uncertain, unknown or unbounded. |
| Reasoning | `compare`, `contains`, `intersects`, `within`, `intersection`, `duration`, `bounds`, `holdsAt`, `involvementAt`, `appliesAt`, `existsAt` and `knownAt`, and over a period, at some or every moment of it: `holdsDuring`, `involvementDuring`, `appliesDuring` and `existsDuring`. Temporal predicates use **definite / possible / impossible / indeterminate**. `prepare` validates an extent once into an immutable handle for repeated queries. `appliesSegments`, `holdsSegments` and `involvementSegments` divide the whole time axis into stretches of constant answer, for timelines drawn at any scale. |
| Values | Exact decimals (BigInt), quantities with UCUM-coded units, money, categories, references, structured values and an explicit `missing`. |
| Series | `none` / `step` / `linear` interpolation. Aggregation that respects gauge, cumulative, delta and state semantics. Results are always marked derived. |
| Records | Entity, relationship, occurrence, observation and source. Entities and sources are identity only; everything known about any record, including what kind of thing it is (`core.classification`), is an observation. Observations apply at an explicit time, whenever their subject holds, or at an unknown time. |
| Assertions | Corrections, restatement and withdrawal take effect only within a party's own assertion context. Identity assertions never merge records. Several accounts give one result each and an agreement classification; nothing is resolved. |
| Types | Declarative, versioned definitions. Roles, cardinality, direction, temporal constraints, value definitions (nested fields, open or closed categories, scalar bounds), subject constraints, state concurrency, localization and type packages. No inheritance: definitions are complete as written. Definitions are immutable per version; minor versions are compared, and records migrate by restatement. |
| Validation | Structural, type-specific, referential, temporal and spatial checks. Constraints it cannot evaluate are reported as `unsupported`, never passed silently. |
| Interchange | Lossless JSON datasets. EDTF import and export with explicit loss reports. |
| Spatial | GeoJSON validation and preservation, with coordinate precision and role (observed vs centroid). No geometry engine. |

## Examples

### Displaying BCE and expanded years

Pertempora stores Gregorian calendar dates with astronomical year numbering. Year `0000` is 1 BCE. Earlier years use a minus sign and six digits. Years beyond `9999` use a plus sign and six digits.

| Calendar date in a record | Example display label |
|---|---|
| `-000449` | 450 BCE |
| `0000` | 1 BCE |
| `+010000` | 10,000 CE |
| `+010000-03` | March 10,000 CE |

Use readable labels in interfaces and keep the original notation in records and exports. Match the recorded precision when displaying a date. March 10,000 CE represents a month.

The same year syntax works in local date-times and instants. Clock durations outside the exact integer millisecond range are reported as indeterminate.

### Uncertain dates without false certainty

```ts
import { interval, bounded, between, calendar, contains, duration, window } from 'pertempora';

// Began sometime 1900–1910, ended sometime 1970–1980.
const existence = interval(bounded(between('1900', '1910')), bounded(between('1970', '1980')));

contains(existence, calendar('1890')); // 'impossible'
contains(existence, calendar('1905')); // 'possible'
contains(existence, calendar('1950')); // 'definite'

duration(existence);
// { kind: 'duration', unit: 'day', minimum: 21551, maximum: 29584 }

duration(window('1800', bounded('1950', true)));
// { kind: 'not-a-duration', reason: 'A possible occurrence window is not a duration' }
```

### Unknown is not unbounded

```ts
import { interval, unknownBoundary, unbounded, contains, calendar } from 'pertempora';

contains(interval('2020', unknownBoundary), calendar('2050')); // 'possible'
contains(interval('2020', unbounded), calendar('2050'));       // 'definite'
```

### Civil dates are never silently instants

```ts
import { compare, calendar, instant } from 'pertempora';

compare(calendar('2026-01-01'), instant('2026-01-01T03:00:00Z'));
// all 'indeterminate': a time zone is required
compare(calendar('2026-01-01'), instant('2026-01-01T03:00:00Z'), { timeZone: 'America/Los_Angeles' });
// { before: 'impossible', equal: 'impossible', after: 'definite' }
```

### Calendar age is derived, with an explicit leap-day rule

```ts
import { calendarAge, calendar } from 'pertempora';

const age = calendarAge(calendar('2018-09'), calendar('2025-09-15'), { leapDay: 'march-1' });
age.value;      // { begun: 'definite', minimum: 6, maximum: 7 }
age.derived;    // true
age.derivation; // { operation: 'calendar-age', assumptions: [...], ... }
```

### Define and track your own thing

A studio wants to keep alignment readings for its enlarger. Define an **Enlarger** and an **Alignment offset**, then record a reading on the day it was taken. The offset is a sample, so a query between readings returns unknown.

```ts
import {
  CLASSIFICATION, TypeRegistry, calendar, createDataset, point, quantity,
  readDataset, seriesOf, validateDataset, valueAt, writeDataset,
  type ObservationRecord, type TemporalRecord, type TypeDefinition,
} from 'pertempora';

const enlarger: TypeDefinition = { id: 'example.darkroom.enlarger', version: '1.0.0', kind: 'entity' };
const offset: TypeDefinition = {
  id: 'example.darkroom.offset', version: '1.0.0', kind: 'observation',
  semantics: {
    subject: { types: [enlarger.id] }, valueKinds: ['quantity'], unit: 'mm',
    seriesType: 'gauge', interpolation: 'none',
  },
};
const reading: ObservationRecord = {
  id: 'alignment-1', kind: 'observation', basis: 'reported', subjectId: 'studio-enlarger',
  type: { id: offset.id, version: offset.version },
  time: point(calendar('2026-02-10')), value: quantity('0.4', 'mm'),
};
const records: TemporalRecord[] = [
  { id: 'studio-enlarger', label: 'Studio enlarger', kind: 'entity', basis: 'reported' },
  {
    id: 'enlarger-kind', kind: 'observation', basis: 'reported',
    type: CLASSIFICATION, subjectId: 'studio-enlarger', time: { kind: 'subject' },
    value: { kind: 'category', scheme: 'pertempora', value: enlarger.id, version: enlarger.version },
  },
  reading,
];

const dataset = createDataset(records, { registry: new TypeRegistry([enlarger, offset]) });
const imported = readDataset(writeDataset(dataset)).dataset!;
validateDataset(imported).valid; // true. The JSON carries its custom definitions.

const observations = imported.records.filter((record): record is ObservationRecord =>
  record.kind === 'observation' && record.subjectId === 'studio-enlarger'
  && typeof record.type === 'object' && record.type !== null && 'id' in record.type
  && record.type.id === offset.id);
const definition = imported.typeDefinitions.find(type => type.id === offset.id)!;
const series = seriesOf(observations, definition);
valueAt(series, calendar('2026-02-10')).kind; // 'observed'
valueAt(series, calendar('2026-02-11')).kind; // 'unknown'
```

The [full darkroom example](https://github.com/pertempora/pertempora/blob/main/examples/darkroom/example.ts) also tracks interchangeable lenses, an uncertain installation date, and a corrected reading. Its [portable dataset](https://github.com/pertempora/pertempora/blob/main/examples/darkroom/dataset.json) can be opened in the viewer.

### A custom relationship type

```ts
import { TypeRegistry, createDataset, validateDataset, SPECIFICATION_VERSION } from 'pertempora';

const registry = new TypeRegistry([{
  id: 'org.example.groups.membership', version: '1.0.0', kind: 'relationship',
  directionality: 'directed',
  roles: [
    { id: 'member', cardinality: { min: 1 } },
    { id: 'chair', concurrentMax: 1, participantValidity: 'allowed' },
    { id: 'organization', cardinality: { min: 1, max: 1 } },
  ],
}, {
  // Facts about a membership are observations whose subject is the membership.
  id: 'org.example.groups.membership-level', version: '1.0.0', kind: 'observation',
  semantics: {
    valueKinds: ['category'], seriesType: 'state', concurrentMax: 1,
    subject: { recordKinds: ['relationship'], types: ['org.example.groups.membership'] },
    categories: { closed: true, codes: { associate: {}, full: {}, emeritus: {} } },
  },
}]);

const result = validateDataset(createDataset(records, { registry }), { registry });
result.valid;       // no errors
result.complete;    // every declared constraint was evaluated
result.diagnostics; // { category, severity: 'error' | 'warning' | 'unsupported', code, message, path, recordId }

// Share the vocabulary without sharing any records:
registry.exportPackage({ namespace: 'org.example.groups', specificationVersion: SPECIFICATION_VERSION });
```

### Describe first, classify later

Identity never depends on classification. A child can describe something unfamiliar, learn what it is, and correct themselves, all on one entity:

```ts
import { appliesAt, classificationsOf, calendar } from 'pertempora';

const kind = (id: string, type: string, extra = {}) => ({
  id, kind: 'observation', type: { id: 'core.classification', version: '1.0.0' }, basis: 'reported',
  subjectId: 'thing', time: { kind: 'subject' }, value: { kind: 'category', scheme: 'pertempora', value: type },
  provenance: { assertedBy: 'child' }, ...extra,
});
const records = [
  { id: 'thing', kind: 'entity', basis: 'reported', label: 'the thing in the garden' },
  kind('k1', 'example.nature.worm'),
  kind('k2', 'example.nature.caterpillar', { lineage: [{ recordId: 'k1', relation: 'corrects' }] }),
];
classificationsOf('thing', records).map(r => r.id);   // ['k2']: the child's own correction withdraws 'worm'
appliesAt(records[2], calendar('2026-06-01'), records).result;   // 'possible': no existence recorded yet
```

A type constraint on an unclassified subject is *unknown*, never a failure. Classifications from different people that disagree are reported as *disputed*, never resolved.

### Repeated queries: prepare once

```ts
import { prepare, intersects, wholePeriod } from 'pertempora';

const extents = records.map(record => prepare(record.time));   // validated once, frozen, no reference to the record
const year2006 = prepare(wholePeriod('2006'));
const hits = extents.filter(extent => intersects(extent, year2006) !== 'impossible');
```

A prepared extent gives the same answers as the original and captures its evaluation context. Store the original extent in records you pass to `writeDataset`.

### Timelines at any scale: segments

```ts
import { appliesSegments } from 'pertempora';

// Where the answer changes, computed once. Zooming from centuries to minutes only maps these to pixels.
appliesSegments(larva, records, { timeZone: 'UTC' }).map(s => s.result);
// impossible, possible (hatched start), definite, possible (hatched end), impossible
```

Each segment is an interval with its result; at every position inside it, the result is exactly what `appliesAt` answers there.

### Assertions: represented, never resolved

```ts
import { evaluateAssertions, overlaps, existsAt, calendar } from 'pertempora';

// Three relatives' accounts of one vacation: evaluated one by one, with an agreement classification.
evaluateAssertions(accounts, account => overlaps(account.time, '1997'));
// { assertions: [{ recordId: 'account-a', result: 'impossible' }, { …'definite' }, { …'possible' }], agreement: 'conflicting' }

// Existence: only a lifecycle assertion can make existence impossible.
existsAt(existenceObservations, calendar('1975-01-01'));
```

Questions about a period name what they ask: at *some* moment of it, or at *every* moment.

```ts
import { appliesDuring, wholePeriod } from 'pertempora';

appliesDuring(maidenName, '2015', 'some', records).result;  // 'definite': she had it for part of 2015
appliesDuring(maidenName, '2015', 'every', records).result; // 'impossible': it changed on 20 June
appliesDuring(maidenName, wholePeriod('2010', '2014'), 'every', records).result; // 'definite': 1 Jan 2010 through 31 Dec 2014
```

A period written as `interval('2010', '2014')` is not the same question: as data, each year boundary is one unknown day of that year.

Open-ended periods keep what is known: `{ kind: 'unknown', includes: calendar('2026-12-31') }` says "still the case on 2026-12-31, end unknown". Approximate dates can carry a source-stated tolerance: `approximately('1950', 'P5Y')`.

### Series

```ts
import { aggregate, valueAt } from 'pertempora';

aggregate({ seriesType: 'gauge', observations }, 'sum');
// throws SemanticError 'aggregation-not-meaningful'
valueAt({ seriesType: 'gauge', interpolation: 'linear', observations }, calendar('2026-01-06'));
// { kind: 'interpolated', result: { derived: true, value: { kind: 'quantity', ... }, derivation } }
```

### EDTF with loss reports

```ts
import { fromEDTF, toEDTF } from 'pertempora';

fromEDTF('1985/..'); // interval with an unbounded end;  '1985/' has an unknown end
fromEDTF('1950?');   // { value: …1950…, losses: [{ code: 'uncertain-qualifier', … }] }
toEDTF(window('1800', bounded('1950', true)));
// { value: '1800/1950', losses: [{ code: 'window-as-interval', … }] }
```

## EDTF support (a documented subset)

pertempora reads and writes a subset of the Extended Date/Time Format (ISO 8601-2). It does not claim complete EDTF compliance. Every conversion returns the losses it knows about; anything unsupported throws `UnsupportedError` rather than being guessed.

| Feature | `fromEDTF` | `toEDTF` |
|---|---|---|
| Dates at year, month or day precision (`1986`, `1986-09`, `1986-09-15`) | Yes | Yes |
| Date-times and instants (`…T10:30:00`, `…Z`, offsets) | Yes | Yes; minute precision is written with `:00` and reported (`precision-increased`); fractional seconds are truncated and reported |
| Intervals `a/b`, inclusive ends | Yes | Yes; an exclusive day end is written as the previous day; other exclusive ends are reported |
| Unknown end `1985/` vs open end `1985/..` | Kept distinct | Kept distinct |
| Whole-expression qualifiers `~` (approximate), `?` (uncertain), `%` | Yes; `?` has no equivalent and is reported (`uncertain-qualifier`) | `~` only |
| Unspecified digits: `19XX`, `198X`, `1985-XX`, `1985-04-XX` | Yes; unspecified month and day are reported | — |
| One of a range `[1667..1668]` | Yes, as a bounded position | Yes |
| Possible occurrence windows | — | Written as an interval and reported (`window-as-interval`) |
| Unknown position | — | Written as `XXXX` and reported |
| Seasons and sub-year groupings (21–41) | Not supported | — |
| Sets and lists `{…}`, `[a, b]` | Not supported | — |
| Component-level qualifiers (`2004-06~-11`) | Not supported | — |
| Years outside 0000–9999, exponential and significant-digit years | Not supported | — |

## Semantics in one paragraph

Each determinate position denotes one *granule* from an inclusive range: a day for calendar dates, a millisecond for date-times. `1986` is some day in 1986, and `1986-09-15` is exactly that day. An interval occupies `[X, Y)`, where the start and exclusive end each come from their boundary's range. An unknown boundary is finite but unconstrained, and an unbounded boundary is ±∞. A proposition is **definite** if it holds in every admissible interpretation, **impossible** if it holds in none, **possible** otherwise, and **indeterminate** if the input cannot be classified. That last case covers approximate dates without bounds, and instants compared with civil dates when no time zone is given. Invalid input throws a `TemporalError`. See the header of [`src/reasoning.ts`](src/reasoning.ts) for the full model.

Choices the specification leaves open, made explicitly here:

- Calendar boundaries include or exclude **whole days**, even when compared with times of day.
- `inclusive` defaults to `true` for starts and `false` for ends (half-open).
- No default leap-day rule: `calendarAge` and `addYears` require `'march-1'` or `'february-28'`.
- No default time zone.

## Capability profiles

```ts
import { implementation } from 'pertempora';
implementation.profiles; // foundation, calendar, intervals, uncertainty, observations, series, spatial, provenance, interchange
```

Calendar, uncertainty, series, spatial and interchange support is **partial**. See the [capability declaration](src/capabilities.ts) for details.
