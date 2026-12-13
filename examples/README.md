# Reference examples

These 26 synthetic datasets show how applications can define their own record types and query how information changes over time. Each example supplies its type definitions, records, queries with expected answers, and modeling gaps in `example.ts`. Its generated `dataset.json` carries the definitions needed to read it against [specification 0.0.1](../SPEC.md).

Run `npm run examples:show temporal-knowledge-graph` to see a worked example, or `npm run examples:show all` to run them all. Open a `dataset.json` in the [pertempora viewer](https://github.com/pertempora/viewer) to inspect the timeline.

| Example | Domain | Exercises |
|---|---|---|
| [temporal-knowledge-graph](temporal-knowledge-graph/example.ts) | AI / knowledge graphs | Temporally qualified assertions, planned vs. reported, provenance, identity claims, qualified context for a language model |
| [organizational-history](organizational-history/example.ts) | Organizations | Past org charts, one-at-a-time roles, a renamed company, an acquisition, one employment surviving a change of employer |
| [historical-reconstruction](historical-reconstruction/example.ts) | Genealogy / history | Three disagreeing sources, pairwise compatibility, age ranges per account, identity without merging, EDTF |
| [incident-analysis](incident-analysis/example.ts) | Operations | Instants vs. wall-clock times and zones, a changing dependency, a gauge series with a gap, association without causation |
| [ecological-observations](ecological-observations/example.ts) | Ecology | Real zeros vs. missed surveys, arrival windows, a state series, GeoJSON places, uncertain establishment |
| [asset-lifecycle](asset-lifecycle/example.ts) | Asset management | Ownership, a contractual warranty, planned vs. performed maintenance, a counter with a reset, interpolation |
| [fictional-world](fictional-world/example.ts) | Fiction / games | Rulers, a renamed character, a realm that splits, an alternative history beside the canonical one |
| [nonlinear-recording](nonlinear-recording/example.ts) | Oral history / field notes | When something happened vs. when it was told, recorded or found; an interview told out of order; a day-precision log and a corrected identification, as known at Wednesday noon, Thursday and Friday |
| [fruit-fly-colony](fruit-fly-colony/example.ts) | Biology | Lives in days, stages that hold until the next begins, development at three temperatures, overlapping generations |
| [garden-creature](garden-creature/example.ts) | Everyday knowledge | Describing something before knowing what it is, a corrected classification vs. a real change of kind, disagreement between two children, identity without merging |
| [contested-hypothesis](contested-hypothesis/example.ts) | Science | A hypothesis that exists whether or not it is true, a proposed claim beside the later asserted one, evidence for and against, each party's changing view |
| [archaeological-dating](archaeological-dating/example.ts) | Archaeology | BCE dates, calibrated windows, stated tolerances, and stratigraphic ordering |
| [clinical-record](clinical-record/example.ts) | Clinical records | Attributed observations and changes to the record |
| [container-shipping](container-shipping/example.ts) | Logistics | Planned and recorded movement through ports |
| [elections](elections/example.ts) | Elections | Reported, revised and certified results |
| [land-registry](land-registry/example.ts) | Property | Ownership and recorded changes over time |
| [legislation](legislation/example.ts) | Legislation | Suspended and resumed validity, retroactive fines, and when changes were on record |
| [museum-provenance](museum-provenance/example.ts) | Collections | Ownership history, sources and uncertain periods |
| [pet-weigh-ins](pet-weigh-ins/example.ts) | Personal records | Measurements over time and a corrected reading |
| [restated-earnings](restated-earnings/example.ts) | Finance | Corrections, definition restatements, and same-currency aggregation |
| [school-timetable](school-timetable/example.ts) | Education | Scheduled periods and participation |
| [software-releases](software-releases/example.ts) | Software | Release events and support periods |
| [sports-results](sports-results/example.ts) | Sports | Results, corrections and dated events |
| [blockchain](blockchain/example.ts) | Distributed ledgers | Exact asset amounts, transaction execution and fees, staking, and conflicting chain inclusion claims |
| [telecom-settlement](telecom-settlement/example.ts) | Telecommunications | SIP signaling, a rate locked at authorization, conflicting usage reports, and later settlement |
| [darkroom](darkroom/example.ts) | Community studio | Custom equipment, interchangeable lenses, uncertain installation, and corrected measurements |

## How to read the answers

An answer is `definite` when the question holds in every interpretation allowed by the evidence, `possible` when the allowed interpretations give different answers, and `impossible` when it holds in none. A result of `indeterminate` means the question cannot be evaluated as asked, for example when comparing a wall-clock time with an instant without an applicable time zone. [Four-valued results](../SPEC.md#142-four-valued-results).

- **Time precision and uncertainty.** A year-precision position denotes an unspecified day in that year. A year queried as a period denotes the whole year. In the knowledge graph, Alice definitely worked at Company A at some point in 2020, while employment on June 1 is possible because her hire date is known only to the year. The archaeology example represents 450 BCE as `-000449` and keeps the source’s stated calendar tolerance. [Positions and tolerance](../SPEC.md#51-temporal-positions), [calendars](../SPEC.md#55-calendars-and-time-zones), [period questions](../SPEC.md#147-evaluation-over-a-period).
- **Evidence for continuation.** An unknown end can include a date confirmed by a source. Alice's Company B job is definite on the March 2024 HR snapshot and possible afterward. An empty relationship validity yields an indeterminate answer. An observation that inherits time takes its answer from its subject. That answer is possible when the subject is an entity with no existence record. [Boundaries](../SPEC.md#54-boundaries), [relationship validity](../SPEC.md#76-relationship-validity), [inherited time](../SPEC.md#82-inherited-time).
- **Shared boundaries and segments.** A superseded end meets the next member at the same boundary, even when the exact time is uncertain. The fruit-fly stages and the fictional-world names use this rule. The TypeScript segment tests also check that timeline segments give the same results as per-position queries at sampled positions, including segment boundaries. Segments are derived from the records. [Holding until superseded](../SPEC.md#83-holding-until-superseded), [segments](../SPEC.md#148-segments).
- **Applicability and recording time.** The land-registry deed applies from closing and appears on record from registration. The nonlinear recording example also distinguishes the event, observation, recording, and later discovery of a source. `knownAt` evaluates whether a particular record was on record at a selected position and how its own party's corrections, restatements, or withdrawals affect that answer. [Recording time](../SPEC.md#64-recording-and-revision-time), [known at](../SPEC.md#124-known-at).
- **Basis, scenarios, and disagreement.** A retirement plan stays planned as its date passes. The fictional-world example uses `baselineSelection` to exclude hypothetical records and records associated with scenarios, then applies its own scenario rules. The genealogy example evaluates each birth account separately and reports agreement. Identity assertions preserve separate records and references. [Basis and scenarios](../SPEC.md#65-assertion-basis), [identity](../SPEC.md#125-identity-assertions), [agreement](../SPEC.md#126-agreement).
- **Measurements and money.** Ecology distinguishes a count of zero from a missed survey. The asset example leaves readings between a counter reset and the preceding reading unknown. Restated earnings shows corrections, changes in definition versions, and aggregation within one currency. Derived summaries carry their assumptions. [Interpolation](../SPEC.md#102-interpolation), [aggregation](../SPEC.md#103-aggregation), [restatement](../SPEC.md#1310-revision-and-restatement), [derived information](../SPEC.md#146-derived-information).

## Limits illustrated by the examples

| Case | How the example handles it | Specification |
|---|---|---|
| A participant's involvement ends with the relationship | Organizational history and asset lifecycle keep independently stated bounds. Validation can warn that a participant period may outlast the relationship. | [Participants and roles](../SPEC.md#75-participants-and-roles), [open questions](../SPEC.md#21-open-questions) |
| A commitment recurs or starts a stated time after an event | The timetable writes out each lesson. Legislation records a worked-out commencement date and preserves the relative wording in provenance. | [Open questions](../SPEC.md#21-open-questions) |
| A scenario replaces part of a baseline | The fictional world carries replacement rules in an application extension. | [Scenarios](../SPEC.md#66-scenarios) |
| A vocabulary connects multiple subjects or defines required records | Ecology uses a dimension to identify a site in its counts. Incident analysis leaves completeness rules such as requiring a ticket to the application. | [Observation definitions](../SPEC.md#79-observations), [open questions](../SPEC.md#21-open-questions) |
| Multiple parties report different states | The hypothesis example identifies each assessor in a series dimension. Different values within one series can trigger a concurrency warning, with both claims preserved. | [State concurrency](../SPEC.md#105-state-concurrency) |
| Evidence supplies an order or a separate sequence | Archaeology records stratigraphic order with `core.time.precedes`. Temporal operations evaluate the dates independently. An authored reveal order belongs to the application. | [Ordering](../SPEC.md#127-ordering) |
| An in-world calendar uses different year lengths | The fictional-world example maps its year labels onto Gregorian years. Its mapping assumes Gregorian year lengths. | [Future calendar work](../future/calendars-and-dating.md) |

These examples demonstrate how the shared model represents and queries synthetic data across domains. Compatibility with external formats and real datasets needs separate importer and interchange tests.

## What is tested

The [example suite](../implementations/typescript/test/examples.test.ts) checks that each example:

1. Uses the public TypeScript API.
2. Matches its generated `dataset.json` and round-trips through JSON.
3. Validates with its bundled definitions and no external registry, with only the listed warnings.
4. Reports the specified error or warning code for each deliberate variant.
5. Produces the expected answers from the dataset read back from JSON.

The [segment suite](../implementations/typescript/test/segments.test.ts) compares the viewer-facing segment operations with the corresponding per-position operations using these datasets.

## Adding an example

Create `examples/<name>/example.ts` exporting an [`Example`](example.ts). Define the vocabulary and records with the [public TypeScript API](../implementations/typescript/src/index.ts), write queries with expected answers, and document any gaps. Run `npm run examples:write` to regenerate the portable data and `npm test` to check it.
