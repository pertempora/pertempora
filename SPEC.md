# pertempora Specification

**Version:** 0.0.1

**Status:** Experimental  
**Date:** December 9, 2026

## 1. Introduction

pertempora defines an extensible information model for representing, exchanging and reasoning about entities, relationships, occurrences and observations through time.

It accommodates precise and uncertain temporal information, evolving relationships, changing states, spatial information, historical assertions, future intentions and provenance. It establishes foundational primitives and their semantics without prescribing an exhaustive vocabulary, application architecture, programming language or storage engine, and is intended to be independently implementable across technological environments and domains.

The rationale for the model is given in DESIGN.md, which is not normative.

## 2. Scope

The specification addresses:

- Entity identity.
- Typed relationships.
- Temporal positions and extents.
- Occurrences.
- Observations and changing states.
- Spatial references.
- Temporal uncertainty.
- Provenance and attribution.
- Extensible semantic definitions.
- Temporal operations.
- Serialization and interoperability.

The specification does not prescribe:

- A universal ontology.
- A physical database architecture.
- A programming language.
- A user interface.
- An application-specific authorization model.
- A particular query language.
- A comprehensive classification of human experience.
- General-purpose calendar arithmetic, time-zone rules, duration arithmetic, date parsing, calendar conversion, localization or recurrence expansion.

### 2.1 Relationship to time standards

pertempora is an information model, not a date and time library. Where this specification relies on calendar or time computation, it relies on established standards:

| Concern | Standard |
|---|---|
| Calendar dates, date-times, instants | ISO 8601-1, RFC 3339 |
| Calendar and time-zone annotations | RFC 9557, BCP 47 calendar identifiers |
| Time zones | IANA Time Zone Database |
| Durations | ISO 8601-1 durations |
| Extended date and time expressions | ISO 8601-2 (EDTF) |

Calendar arithmetic, including month-end and leap-day handling, follows these standards, except where this specification defines a semantic convention explicitly (for example, the leap-day convention of calendar age, §14.6). Implementations SHOULD use established implementations of these standards rather than reimplement them.

This specification defines only what those standards do not: the semantics of partial, uncertain and constrained temporal information, its evaluation, and its relationship to entities, assertions and observations.

## 3. Conformance terminology

The key words MUST, MUST NOT, SHOULD, SHOULD NOT and MAY are to be interpreted as described in RFC 2119 when they appear in capitals.

As an experimental specification, these requirements remain subject to revision.

A conforming implementation need not implement every optional capability, but MUST declare the specification version and capability profiles it supports (§17).

Unsupported information MUST NOT be silently misrepresented.

## 4. Design principles

1. **Identity is independent of state.** An identifiable entity may persist while its attributes, location, relationships and circumstances change.
2. **Time is a first-class dimension.** Information must be capable of expressing when it applies, rather than merely when it was recorded.
3. **Uncertainty is information.** Incomplete, approximate and uncertain information must remain representable without requiring fabricated precision.
4. **Different assertions may coexist.** Multiple accounts or interpretations of the same subject may remain independently represented. Reconciliation is not a prerequisite for representation.
5. **The future is distinct from the past.** Intentions, estimates, contractual commitments and hypothetical scenarios must not be treated as established historical occurrences.
6. **Extensibility is foundational.** New semantic types should ordinarily be introduced without modifying foundational record structures.
7. **Representation is not prescription.** The model provides mechanisms for representing information without determining its importance, desirability or meaning to an individual.
8. **Represent disagreement; do not resolve it.** Identity, corrections, assertion contexts and provenance are in scope insofar as they affect temporal interpretation.
9. **Portability is intentional.** Information should remain interpretable independently of its originating application.

Principle 8 is normative. Implementations MUST NOT decide which competing assertion is true or preferable, treat any party or declaration as authoritative, reconcile identities automatically, or infer facts beyond what the admissible interpretations of the selected records establish. Implementations MAY evaluate a temporal proposition separately against each selected assertion, describe how those evaluations relate, and report structural facts about assertions. Applications select records, assertion contexts, scenarios and interpretation policies.

## 5. Time model

### 5.1 Temporal positions

A temporal position describes a location or possible location in time. The forms are:

| Form | Example | Meaning |
|---|---|---|
| Calendar date | `1986`, `1986-09`, `1986-09-15` | A day of the stated year or month, or the stated day |
| Local date-time | `1986-09-15T10:30` | A wall-clock time without an established time zone |
| Instant | `2026-12-07T12:00:00Z` | An absolute instant |
| Approximate | Approximately 1950 | A position known only approximately (§5.2) |
| Bounded | Between 1900 and 1910 | Some position within stated bounds |
| Unknown | Unknown | No established temporal position |

A calendar position's value is an ISO 8601 calendar date at year (`1986`), month (`1986-09`) or day (`1986-09-15`) precision. The form of the value is its precision; no separate precision member is used, so the two can never disagree.

Partial calendar dates MUST NOT be silently converted into more precise dates.

Uncertainty and original information are represented independently of the value's form: bounded uncertainty, approximation and unknown boundaries by their own constructs, and a source's original wording by provenance (§12.1). A day-precision value with uncertain bounds and a year-precision value are different assertions.

### 5.2 Stated tolerance

An approximate position MAY carry a tolerance stated by its source: an amount, which is an ISO 8601 calendar duration (§9.4), and optional provenance of its own.

```json
{ "kind": "approximate", "position": { "kind": "calendar", "value": "1950" }, "tolerance": { "amount": "P5Y" } }
```

- With a tolerance, the admissible granules run from the position's earliest granule less the amount to its latest granule plus the amount, by calendar arithmetic. A day missing from the target month resolves to that month's last day unless an explicit evaluation context states otherwise.
- The amount MUST be preserved in its stated units.
- A tolerance is a bound, not a probability. Every admissible granule is equally admissible. Statistical uncertainty (confidence intervals, standard errors, distributions) MUST NOT be represented as a tolerance, and a tolerance with distributional members is invalid.
- "1950 ± 5 years" and "between 1945 and 1955" are different assertions and MUST round-trip distinctly, even when they admit the same granules.
- A tolerance applies to calendar and local positions. An instant has no calendar to apply it in.

An approximate position without a stated tolerance MUST NOT be assigned an arbitrary numerical tolerance; operations that need its bounds are indeterminate (§14.2).

### 5.3 Temporal extents

A temporal extent is one of:

| Extent | Meaning |
|---|---|
| Point | A single temporal position |
| Interval | A duration: the extent holds throughout, from its start to its end |
| Window | A possible occurrence window: something happened at some moment within it |
| Unknown | No established temporal extent |

The following statements have different semantics:

1. An organism occupied a region from 1900 to 1950.
2. An organism was first observed sometime between 1900 and 1950.

The first describes a duration (an interval). The second describes uncertainty about an occurrence (a window). Implementations MUST preserve this distinction.

### 5.4 Boundaries

The boundaries of an interval or window may be:

| Boundary | Meaning |
|---|---|
| Known | A stated position, inclusive or exclusive |
| Uncertain | A position within stated bounds |
| Unknown | Finite but not established |
| Unbounded | Explicitly without a constraint |
| Superseded | An interval end that holds until the next member of a series begins (§8.3) |

An unknown boundary MUST NOT be interpreted as an infinite boundary. An unbounded representation does not establish that the represented phenomenon continues indefinitely.

**Known inclusion.** An unknown boundary of an interval MAY state a position the extent is known to include:

```json
{ "kind": "unknown", "includes": { "kind": "calendar", "value": "2026-12-31" } }
```

- On either boundary of an interval `[X, Y)`, `includes: P` restricts admissible interpretations to `X ≤ P < Y`.
- An imprecise P denotes one unknown granule of its range: including `2026` guarantees some day of 2026, not every day.
- The boundary remains unknown. `includes` establishes no maximum and no bounded position.
- An `includes` incompatible with the other boundary makes the extent invalid. It is not permitted on window boundaries.
- `includes` states continuity asserted by the record. It MUST NOT be derived from separate observations.

**Now-relative statements.** "Still current" MUST be represented by an `includes` position anchored to an explicit date, normally the assertion date. A represented state MUST NOT advance with the system clock or with an evaluation position.

### 5.5 Calendars and time zones

Temporal positions SHOULD identify their applicable calendar or temporal reference system when it is not implied by the supported profile. Calendars are identified by BCP 47 / RFC 9557 calendar identifiers. `iso8601`, the proleptic Gregorian calendar with ISO year numbering, is implied when no calendar is identified.

A position in a calendar an implementation does not support MUST be preserved and reported, not evaluated as if it were `iso8601`.

Calendar dates and absolute instants MUST remain distinguishable. A local date-time without an established time zone MUST NOT silently become an absolute instant.

The ISO calendar profile uses astronomical year numbering. Year `0000` denotes 1 BCE and `-000001` denotes 2 BCE. Write years `0000` through `9999` with four digits and years outside that interval with a sign and six digits, such as `-000449` and `+010000`. This applies to calendar dates, local date-times and instants. The year format leaves month, day and clock precision unchanged.

The profile covers complete Gregorian years `-271820` through `+275759`, inclusive. An instant must stay within these years when resolved to UTC. A stated tolerance whose bounds exceed this range is out of range. Implementations may support additional years in the same syntax and declare their limits. Further calendars and temporal reference systems are future work (`future/calendars-and-dating.md`).

### 5.6 Computational intervals

Exact normalized intervals SHOULD use half-open semantics, `[start, end)`. Adjacent half-open intervals meet without overlapping.

Original boundary semantics MUST be preserved where necessary for faithful interchange.

Uncertain intervals MUST NOT be normalized into exact intervals without retaining their uncertainty.

### 5.7 Temporal dimensions

The model distinguishes several potentially independent temporal dimensions:

| Dimension | Meaning |
|---|---|
| Occurrence time | When something happened |
| Valid time | When information applies |
| Observation time | When something was observed |
| Result time | When a result became available |
| Recording time | When information entered a system (§6.4) |
| Revision time | When recorded information changed (§6.4) |
| Scenario time | When a hypothetical condition applies |

Not every record requires every dimension. The specification does not mandate event sourcing, immutable persistence or a bitemporal database.

## 6. Records

### 6.1 Record kinds

The model has five record kinds:

| Record kind | Responsibility |
|---|---|
| Entity | Independently identifiable subject |
| Relationship | Association between participants |
| Occurrence | Something that happens or is contemplated |
| Observation | Information about a subject |
| Source | Origin of information or supporting material |

Supporting primitives are identity (§6.2), time (§5), space (§11), values (§9), semantic types (§13), provenance (§12.1) and assertion basis (§6.5).

Higher-order concepts, such as time series, trajectories, recurring activities, transformations, collections and hypothetical scenarios, are composed from these primitives (§7.11).

### 6.2 Identity

Every independently identifiable record MUST possess a stable identifier.

Identifiers MUST NOT depend upon mutable attributes such as names, labels or locations.

Records describing apparently identical subjects MUST NOT automatically be treated as identical. Identity reconciliation, merging and splitting MAY be supported through explicitly defined operations (§12.5).

Imported identifiers MUST be preserved or mapped through documented identity mappings.

Semantic types MUST also possess stable identifiers and explicit versions (§13.9).

### 6.3 Common envelope

Every record shares a common envelope:

```json
{
  "id": "record-001",
  "kind": "observation",
  "type": { "id": "example.environment.temperature", "version": "1.0.0" },
  "subjectId": "river-001",
  "time": { "kind": "point", "position": { "kind": "calendar", "value": "2026-12-07" } },
  "value": { "kind": "quantity", "value": "11.5", "unit": "Cel" },
  "basis": "reported",
  "recordedAt": { "kind": "instant", "value": "2026-12-07T12:00:00Z" },
  "provenance": { "method": "measured" }
}
```

The envelope consists of:

- A stable identifier (`id`).
- The record kind (`kind`).
- A versioned semantic type (`type`): required on observations, whose type is what their value means; optional on relationships and occurrences (§7.4, §7.8); absent on entities and sources, whose classification is asserted information (§7.3).
- An assertion basis (`basis`, §6.5), required on every record.
- An optional scenario association (`scenarioId`, §6.6).
- Optional recording metadata (`recordedAt`, `revisedAt`, §6.4).
- Optional provenance (§12.1).
- Optional lineage links (§6.7).
- Optional extension information (`extensions`), namespaced.

Records carry no inline attributes. Descriptive information is represented by observations (§7.9). A member a record kind does not define is preserved and reported, not interpreted.

### 6.4 Recording and revision time

Recording timestamps MUST NOT be confused with the time at which represented information applies.

Unknown original recording timestamps MUST NOT be fabricated.

Recording time (`recordedAt`) and revision time (`revisedAt`) are temporal positions, like observation and result times: an instant, or a calendar day or month, a range or an approximate position when only that is known (a paper log "entered on Wednesday"). A record whose recording time is unknown omits it; the unknown position is not used. A string is not a recording time (`invalid-recording-time`).

### 6.5 Assertion basis

Every record states its assertion basis: its relationship to reality.

| Basis | Meaning |
|---|---|
| `reported` | Information asserted about the world |
| `planned` | An intended occurrence or condition |
| `contractual` | Information established by an agreement |
| `estimated` | Information derived from an estimation |
| `hypothetical` | A contemplated possibility, asserted neither as fact nor as intention |

Assertion basis is independent of temporal precision and provenance. A precisely dated plan is not necessarily a more certain outcome than an approximately dated historical occurrence.

Mental states (a hope, a belief, a fear, an intention) are representable like any other information: as observations or relationships in a consumer's vocabulary, attributed to whoever holds them. A desire is therefore not an assertion basis; *Grandma hopes to visit Taiwan with her grandchildren* is a relationship between Grandma and a hypothetical occurrence.

A planned occurrence MUST NOT automatically become a reported occurrence merely because its anticipated date has passed.

Derived projections MUST retain their assumptions.

### 6.6 Scenarios

Any record MAY carry a `scenarioId`. Basis and scenario are orthogonal: a reported record used by a scenario remains reported, and a hypothetical record without a scenario remains hypothetical.

A baseline selection (records that are neither hypothetical nor associated with a scenario) MUST yield results that do not depend on records outside it.

Composing, comparing and displaying scenarios are application concerns.

### 6.7 Lineage

Any record MAY carry lineage links (`lineage`) to earlier records, each with a `recordId` and a `relation`:

| Relation | Meaning |
|---|---|
| `continues` | The same association, recorded anew |
| `succeeds` | A successor replacing a predecessor |
| `derives-from` | A branch, fork or division of an earlier record |
| `corrects` | The record's party revises a claim it considers incorrect (§12.2) |
| `restates` | The record's party re-expresses the same claim under a later definition, without saying it was wrong (§13.10) |
| `results-from` | The party asserts that the record's information came about through the referenced occurrence (a value that changed at an event) |
| `fulfils` | Asserts that this occurrence realized the referenced plan; does not verify that every planned condition was met |
| `cancels` | Asserts that the referenced plan was cancelled; does not establish that the planned occurrence cannot happen |

The relation vocabulary is open. A lineage link does not assert identity between records.

## 7. Record kinds

### 7.1 Entities

An entity represents an independently identifiable subject: physical, biological, organizational, geographic, conceptual or otherwise. Examples include a person, a river, a spacecraft, a musical composition, an organization, an ecosystem, a language and a research project.

An entity record carries identity only: a stable identifier, an assertion basis and, optionally, a `label`, the author's non-temporal handle for it (*the thing in the garden*). Everything known about an entity (its names, measurements, states and what kind of thing it is) is represented by observations (§7.9) and relationships (§7.4).

```json
{ "id": "thing-001", "kind": "entity", "basis": "reported", "label": "the thing in the garden" }
```

An entity's identity MUST remain independent of what is known about it, including its classification.

The model MUST NOT assume that every entity has a known beginning or ending.

### 7.2 Existence

Existence is represented by observations of the core type `core.entity.existence` about an entity. What begins or ends existence is defined by the entity's type, not by this specification.

| Form | Representation | Establishes | Does not establish |
|---|---|---|---|
| Existence observation | value `existed`; time is a point or window | Existence at the denoted moment, or at some moment within the window | Existence elsewhere; non-existence anywhere |
| Continuous existence | value `existed`; time is an interval | Existence throughout the interval | Anything outside it |
| Lifecycle | value `lifecycle`; time is an interval whose boundaries are the beginning and end of existence | Existence throughout, and non-existence before its start and from its end | Anything beyond its boundaries' semantics |

Only a lifecycle supports conclusions of non-existence. The absence of recorded existence is not evidence of non-existence.

Existence evaluated at a position is evaluated per assertion (§12.6): for observation and continuous forms, definite where the assertion's extent definitely contains the position and possible otherwise, never impossible; for a lifecycle, its interval's own result.

Existence and relationship validity are independent: a relationship MAY extend beyond a participant's existence, and existence implies no participation. Existence assertions derived from beginning or ending occurrences SHOULD record their inputs.

Sources MAY also be the subject of existence assertions. Existence observations state their own time; they MUST NOT inherit it (§8.2).

### 7.3 Classification

What kind of thing an entity or source is, is asserted information: an observation of the core type `core.classification` about it. Its value is a category (§9.2): the scheme `pertempora` with a type identifier (and optional `version`) as the code, or a code from any other classification, identified by its scheme. A classification naming a type of another record kind is an error.

Classification is timed, attributed, correctable and disputable like any other assertion:

| Situation | Representation |
|---|---|
| Understanding corrected (*I thought it was a worm; it is a caterpillar*) | A new classification that `corrects` the earlier one. The entity keeps its identity; the earlier claim remains as evidence. |
| The thing changed (*the caterpillar became a butterfly*) | Classifications with explicit, consecutive times. Neither corrects the other. |
| Disagreement (*she says moth; he says butterfly*) | Classifications from different parties. Both are kept (§4, principle 8). |
| Several kinds at once | Several classifications hold. Classifications are not exclusive. |

A classification usually applies whenever its subject exists (inherited time, §8.2).

An entity with no classification is **unclassified**. It is valid, can be described, related and referenced, and its applicability to type constraints is unknown (§13.3).

`core.identity.same-subject` relates independently identified records (two people recorded the same caterpillar). It is never required for reclassification.

### 7.4 Relationships

A relationship represents an association between identifiable participants. It has:

- Its own stable identity.
- Participants, each with an independently identifiable role (§7.5).
- Temporal validity: zero or more extents (§7.6).
- An assertion basis.
- An optional semantic type defining roles and directionality. Without one the relationship is **unclassified** and its role identifiers are uninterpreted.
- Optional lineage, related records (`relatedRecordIds`) and provenance.

Facts about a relationship, such as the terms of an agreement, are observations whose subject is the relationship.

Relationship identity MUST remain distinguishable from its participants, the observations about it and its temporal validity. Changing any of them MUST NOT by itself change the relationship's identifier.

```json
{
  "id": "relationship-001",
  "kind": "relationship",
  "type": { "id": "example.research.collaboration", "version": "1.0.0" },
  "participants": [
    {
      "recordId": "researcher-001",
      "role": "collaborator",
      "validity": [
        {
          "kind": "interval",
          "start": { "kind": "bounded", "position": { "kind": "calendar", "value": "2020" } },
          "end": { "kind": "bounded", "position": { "kind": "calendar", "value": "2024-06" } }
        }
      ]
    },
    { "recordId": "researcher-002", "role": "collaborator" },
    { "recordId": "project-001", "role": "project" }
  ],
  "validity": [
    {
      "kind": "interval",
      "start": { "kind": "bounded", "position": { "kind": "calendar", "value": "2020" }, "inclusive": true },
      "end": { "kind": "unknown" }
    }
  ],
  "basis": "reported",
  "relatedRecordIds": ["publication-007"]
}
```

A relationship MAY involve more than two participants.

Different accounts of the same association MAY be represented as separate relationship records, each with its own provenance and basis. Reconciliation is not a prerequisite for representation.

### 7.5 Participants and roles

A participant references a record (`recordId`) and a role identifier defined by the relationship's or occurrence's semantic type. A participant references an entity unless its role's definition permits other record kinds (§13.3).

Role identifiers MUST be stable and independent of localized display labels.

The same record MAY participate in several roles. Several records MAY share one role.

A participant MAY be marked `certainty: "uncertain"` when participation itself is in doubt. Involvement evaluated for that participant is then at most possible. The certainty of the relationship or occurrence, and of other participants, is unaffected.

A participant MAY record its own period of involvement (`validity`). When omitted, the participant is involved for the relationship's whole validity.

### 7.6 Relationship validity

Validity is a list of temporal extents. Several extents represent discontinuous validity: a relationship that held, lapsed and resumed. Each boundary MAY be known, uncertain, unknown, unbounded or, on the last extent, superseded (§5.4, §8.3).

An empty validity list means validity has not been recorded. It MUST NOT be interpreted as "never held" or "always held".

Relationship continuity MUST NOT be inferred solely from the presence or absence of recorded activity. In particular, the absence of related occurrences or observations MUST NOT establish that a relationship has concluded.

Whether a relationship holds at a position is evaluated over its validity extents with the four-valued model of §14.2. With no recorded validity the result is indeterminate.

### 7.7 Direction and symmetry

A directed relationship distinguishes its roles (for example, mentor and mentee). A symmetric relationship has a single interchangeable role (for example, collaborators).

A definition MAY describe the inverse reading of a directed relationship as labels. An inverse is an interpretation of the same record; it MUST NOT require a duplicate record or another type.

### 7.8 Occurrences

An occurrence represents something that happens, happened or is contemplated: a volcanic eruption, a graduation, a conversation, a scientific discovery, an equipment failure, a planned expedition, a software release, a seasonal migration. It has:

- Identity.
- An optional semantic type defining roles. Without one the occurrence is **unclassified** (*something happened at the lake*).
- A temporal extent (`time`).
- An assertion basis.
- Optional participants (§7.5).
- Optional spatial references (§11).
- Optional associated records, expression and provenance.

An occurrence MAY be instantaneous, extended, approximately dated or temporally unknown. It MAY describe an ordinary experience without requiring external verification or measurable significance. Occurrences MAY be connected to relationships, observations and other occurrences.

**Plans and outcomes.** A plan keeps its planned basis whatever its outcome records assert (`fulfils`, `cancels`, §6.7). Plans MAY have several fulfilling occurrences, or conflicting outcome assertions from different parties; implementations represent them and resolve none.

### 7.9 Observations

An observation represents information about an identifiable subject at a particular time or during a particular period. It has:

- Identity.
- A semantic type, required: it is what the value means.
- A subject reference (`subjectId`): any record kind its definition permits.
- Temporal applicability (`time`, §8).
- A typed value (§9).
- An assertion basis.
- Optional dimensions, provenance, observation time (`observedAt`) and result time (`resultTime`).

```json
{
  "id": "observation-001",
  "kind": "observation",
  "type": { "id": "example.environment.water-level", "version": "1.0.0" },
  "subjectId": "river-001",
  "time": { "kind": "point", "position": { "kind": "calendar", "value": "2026-12-07" } },
  "value": { "kind": "quantity", "value": "3.42", "unit": "m" },
  "basis": "reported",
  "provenance": { "method": "measured" }
}
```

Observations are the canonical mechanism for descriptive information: names, measurements, states, classification and existence. They are not restricted to numerical measurements; they may represent categorical, textual, geographic, subjective or structured information.

The time at which an observation applies MAY differ from the time at which its result becomes available.

### 7.10 Sources

A source represents a document, photograph, recollection, device, dataset or other supporting material from which information originates. A source record has identity, an assertion basis, and optionally a `label`, a `citation` and the time it was created (`created`). Like an entity's, its classification is asserted (§7.3), and it MAY be the subject of existence assertions (§7.2). Provenance refers to sources (§12.1).

### 7.11 Composition

Records MAY be composed into higher-order structures: collections, episodes, activities, scenarios, historical narratives, research datasets, related observation series and semantic groupings.

Composition SHOULD reference existing records rather than unnecessarily duplicate their authoritative information. Application-specific composition and presentation are outside this specification.

## 8. Applicability

### 8.1 Forms of applicability

An observation always states when it applies, in exactly one of three forms. Absence carries no meaning: `time` is required.

| Form | `time` | Meaning |
|---|---|---|
| Explicit | An extent (point, interval or window) | Applies as the extent says |
| Inherited | `{ "kind": "subject" }` | Applies whenever the subject holds |
| Unknown | `{ "kind": "unknown" }` | Applies at some time not recorded; possible at every position |

### 8.2 Inherited time

A subject holds:

| Subject | Holds | Unknown when |
|---|---|---|
| Occurrence | During its time | Its time is unknown |
| Relationship | During the union of its validity extents | No validity is recorded |
| Entity or source | While it exists, per existence assertion (§7.2) | No existence is asserted |
| Observation | Whenever that observation applies, recursively | As that observation's |

- A correction to the subject's time applies to every observation that inherits it.
- A chain of inherited time that returns to a record already on it is a referential error; records on the cycle evaluate as indeterminate.
- An unresolved subject makes applicability unknown. So does a subject its own party no longer asserts (§12.2).
- Gauge, cumulative and delta readings are samples and MUST state their own time. Existence observations MUST NOT inherit.
- With several existence assertions, applicability is evaluated per assertion within the applicable correction context and reported with its agreement (§12.6). A single summary is definite only if every informative assertion is definite, impossible only if every one is impossible, and possible otherwise. The summary represents disagreement; it does not resolve it.
- Observations inheriting from the same subject share its uncertainty: they hold together or not at all.

### 8.3 Holding until superseded

Many things hold until something newer is recorded: a name until it changes, a colour until a repaint, a home until a move. A known end would be invented; an unknown end would make the current value only *possible* the day after it began. An interval end MAY therefore be `{ "kind": "superseded" }`: the extent holds until the next member of its **series** begins, or, when none has been recorded, until what the series is about ends.

| Record | Series | Without a next member, ends with |
|---|---|---|
| Observation in a state series (§10.1) | Same type, subject, basis, scenario and dimensions | Its subject (§8.2): an entity's single lifecycle, a relationship's single validity extent, an occurrence's interval |
| Relationship (last validity extent) | Same type, basis and scenario, and the same participants in the roles the boundary names: `{ "kind": "superseded", "roles": ["resident"] }` | The single participant in those roles, as above |

- **Ordering.** Members are ordered by where they may begin at the earliest. The next member is the first that may begin later. Members their own party no longer asserts (§12.2) take no part.
- **One shared boundary.** A superseded end resolves to the next member's start as the same boundary, exclusive where that start is inclusive. A member and the one that supersedes it never overlap, whatever the precision of the shared boundary. Within a coarse boundary, which of the two holds remains *possible* for each.
- **The subject's own uncertainty is kept.** An entity whose lifecycle end is unknown but `includes` a position holds definitely through that position. A record's creation does not make anything "still true today".
- **Without records**, where only an extent is evaluated, a superseded end is an unknown end. EDTF cannot express it (§16.4).

Successive states of a state series with `concurrentMax` (§10.5) that share a superseded boundary are not concurrent.

### 8.4 Successions

A relationship type MAY declare `temporal.succession: { "roles": [...] }`: relationships sharing the participants in those roles hold one at a time. Overlap within a succession is reported (`concurrent-succession`, or `concurrent-succession-possible` when it may overlap), except between a member and the one that supersedes it. A superseded end on such a type MUST name exactly those roles (`succession-mismatch`).

### 8.5 Placement of superseded boundaries

A superseded boundary is an error (`superseded-not-permitted`) on:

- a start, or in a window;
- an occurrence's time or a source's creation;
- any relationship validity extent but the last;
- a relationship end without `roles`;
- an observation end with `roles`;
- an observation whose type is not a state series.

## 9. Values and units

### 9.1 Value kinds

The model accommodates:

- Booleans.
- Integers.
- Floating-point numbers.
- Exact decimals.
- Text, with an optional language.
- Categories (§9.2).
- Quantities: an exact decimal with a unit.
- Monetary amounts: an exact decimal with a currency (ISO 4217).
- References to records.
- Geographic geometries (§11).
- Structured values: named fields, each a value.
- Temporal values: a claim about time, carrying exactly one of a position or an extent.
- Calendar durations (§9.4).
- An explicit missing value.

Quantities MUST retain their units. Incompatible units MUST NOT be silently combined.

Exact decimal values MUST NOT lose precision through serialization.

Non-finite numerical values require explicit representation or rejection.

Missing information MUST remain distinct from zero, false and an empty value.

### 9.2 Categories

A category value is a code. It MAY name the classification it comes from (`scheme`) and the version of the code's definition (`version`). Two codes are equal only when their schemes and codes are equal; no mapping between schemes is assumed.

### 9.3 Equivalence

Value equivalence is four-valued, and used where values are compared (§10.5, §13.10):

| Values | Equivalent | Unknown |
|---|---|---|
| Quantities | Same unit and equal (exact decimal) | Different but compatible units |
| Numbers | Numerically equal (exact decimal), whatever their kinds: integer `5`, decimal `5.0` and float `5` are one value. A float is read in its shortest decimal form, so float `0.1` equals decimal `0.1`. | — |
| Money | Same currency and numerically equal (exact decimal) | — |
| Booleans | Same value | — |
| Durations | Identical duration strings | — |
| Text | Identical after Unicode NFC normalization, same or no language | Different languages |
| Categories | Same scheme and code | Different schemes |
| References | Same record | — |
| Structured | Every field equivalent | A field present in only one, or any field unknown |
| Temporal and geometry | Structurally identical | Otherwise |

### 9.4 Durations

A fixed length of time (90 minutes, 3 days of elapsed time) is a quantity with a time unit.

A calendar-relative amount (3 months, 1 year 2 months) is a calendar duration: an ISO 8601 duration string restricted to non-negative integer years, months, weeks and days (`P3M`, `P1Y2M`). Its length depends on where it is applied: a month is 28–31 days, a year 365 or 366. Its arithmetic is ISO 8601 calendar arithmetic.

Comparing a calendar duration with a fixed length is four-valued: `P1M` against 30 days is possibly less, equal or greater; `P1M` against 27 days is definitely greater.

### 9.5 Currency

The currency of a monetary amount is part of its value. Amounts in different currencies are different values: currencies are never converted, because exchange rates are attributed and change over time. A value definition constrains currency through its `unit` (§13.5).

## 10. Series

### 10.1 Series semantics

A time series is a logically related collection of observations, identified through their subject, observation type, measurement dimensions, explicit series identity and compatible value semantics.

| Series type | Description |
|---|---|
| Gauge | Independently observed values |
| Cumulative | Accumulated values |
| Delta | Change over a defined period |
| State | Values effective over time |

The model SHOULD accommodate regular, irregular and event-driven sampling.

### 10.2 Interpolation

Interpolation policies are none, stepwise, linear, and additional explicitly defined methods.

The default interpretation of an unobserved value is unknown.

Interpolated values MUST remain distinguishable from recorded observations.

Interpolation MUST NOT be applied to incompatible value types.

### 10.3 Aggregation

Aggregation semantics depend upon the observation type. Operations MAY include count, sum, minimum, maximum, mean, difference, duration and rate.

Aggregation MUST consider relevant units, temporal coverage, sampling behavior and measurement semantics.

Monetary amounts are aggregated only within one currency, and the result is an amount in that currency. Amounts in different currencies, or amounts and plain numbers, are not combined (`incompatible-currency`, §9.5).

### 10.4 States

A state represents a value or condition effective during a temporal extent. States are represented by temporally qualified observations.

A state transition does not necessarily establish that a corresponding occurrence has been recorded.

A state observed only at a moment (an inspection) does not establish that the state continued: after the observation it is last recorded, and its current value is unknown. A state that holds until the next one begins says so with a superseded end (§8.3).

### 10.5 State concurrency

A definition MAY declare `concurrentMax` for a state series: the most distinct values that may hold at once for one subject. Exceeding it is reported as a **warning**, never an error. No evidence is removed and no value is chosen.

Observations are compared when they share the type identifier and major version (§13.9), subject, basis, scenario and dimension map. Records their own party no longer asserts (§12.2) are excluded; disagreement between parties is exactly what the warning reports. Equivalent values (§9.3) count once; missing values are not counted. The excess is:

- **definite** when every admissible joint interpretation of the records' uncertain times has a moment where the limit is exceeded;
- **possible** when some, but not all, interpretations do.

Joint possibility differs from individual possibility: each record possibly overlapping the others does not imply that they can all overlap at once. For records with one extent each and independent uncertainty, pairwise results are exact (Helly's theorem on the line). Where they are not (shared inherited time with explicit time, unions of extents, ordering constraints, different dimension keys) an implementation MUST evaluate jointly or report the comparison as unsupported. It MUST NOT infer joint possibility from individual possibilities. An excess involving values of unknown equivalence is at most possible.

## 11. Spatial information

Spatial information is an optional first-class dimension. Spatial references may be named places, geographic points, paths, regions, geometries, descriptive locations, approximate locations or unknown locations.

Geometry representations SHOULD adopt established geographic interchange standards where applicable.

Coordinate reference systems MUST be declared or unambiguously implied.

Spatial precision MUST remain independent of temporal precision.

A geographic centroid MUST NOT automatically be interpreted as an exact observed position.

### 11.1 Trajectories

A trajectory associates spatial positions with temporal information. A geometric path without timestamps does not necessarily constitute a trajectory. Trajectories MAY be composed from spatial observations and explicit interpolation semantics.

### 11.2 Changing geometry

An entity MAY retain its identity while its geometry changes: a glacier, coastline, river or administrative region.

## 12. Assertions

### 12.1 Provenance and sources

Provenance describes how information became known, recorded or derived. It MAY identify an asserting party (`assertedBy`), a source, a measurement procedure (`method`), an import origin, derivation inputs, original representations and recording metadata.

Formal external citations are not required for every kind of information.

Multiple assertions about the same subject MAY retain separate provenance.

A derived record SHOULD identify its relevant inputs and assumptions.

Provenance MUST NOT be treated as a universal guarantee of truth.

### 12.2 Assertion contexts and corrections

Two records share an assertion context only when both identify their asserting party and the identities are equal. A missing asserting party never matches anything, including another missing party.

A `corrects` link is a claim by the correcting record's party. Implementations report whether it lies within a shared assertion context. A link outside one remains a valid assertion and is not an error.

A correction MAY declare authority beyond its own context (`provenance.authority`). The declaration is an attributed assertion, not an established privilege: implementations preserve and report it and never act on it.

This specification defines no selection of "current knowledge". Whatever applications decide, a correction MUST NOT be applied to records it does not reference. Correction cycles are invalid. Retaining corrected records is optional, and lineage MUST NOT be used to reconstruct deleted records.

**What a party no longer asserts.** Correction, restatement (§13.10) and withdrawal (§12.3) take effect alike: within a shared assertion context the earlier record is excluded from evaluation and retained, and outside one it is a disagreement. This one rule decides what a party no longer asserts.

### 12.3 Withdrawal

A party withdraws a claim, with nothing replacing it, by an observation of the core type `core.withdrawal` about the withdrawn record.

- Its value is a category giving the reason (open vocabulary: `mistaken`, `duplicate`, `obsolete`, `private` and so on).
- Its time is unknown: a withdrawal has no applicability of its own. When it took effect is its recording time.
- A withdrawal within the withdrawn record's assertion context excludes it from evaluation. Another party's withdrawal is a disagreement.
- Withdrawing a withdrawal reinstates the record. A cycle of withdrawals is invalid (`withdrawal-cycle`) and withdraws nothing.
- Records that depend on a withdrawn record are not withdrawn with it. Time inherited from it becomes unknown (§8.2).
- Retaining withdrawn records is optional, as for corrections. A withdrawal states that a claim is no longer asserted; whether to erase it is an application's decision.

### 12.4 Known at

Known at asks whether a record was on record, and not yet corrected, restated or withdrawn by its own party, at a position. It is evaluated on recording time as applicability is evaluated on observation time, with the results of §14.2:

- **Definite** when the record was definitely recorded by then, and no exclusion of it by its own party had definitely taken effect.
- **Impossible** when it was definitely recorded later, or definitely excluded by then.
- **Possible** otherwise, including a record without a recording time, or an inexact recording time spanning the position.
- A correction or restatement takes effect when it is recorded. A withdrawal takes effect while it is itself known, so a reinstatement ends it.

Known at evaluates; it does not choose. A collection as known at a position may hold disagreeing claims from different parties, and applications choose among them (§12.2). Whether a claim was true then (applicability) and whether it was on record then (known at) are independent: a deed is in effect from closing and on record from its recording.

### 12.5 Identity assertions

The core type `core.identity.same-subject` asserts that its participant records describe the same subject; `core.identity.distinct-subject` asserts that they do not. Both are attributed assertions.

- No merging: participant records are not altered, combined or annotated.
- No interchangeability: a reference to one record is not a reference to another, and the observations, provenance, basis and validity of one record are not another's. Record-level operations give identical results with or without identity assertions.
- No inference from descriptions: matching names, dates or places never create an identity assertion (§6.2).
- No automatic transitive closure: A = B and B = C do not establish A = C.

### 12.6 Agreement

For a temporal proposition about a subject represented by several assertions, implementations return one result per assertion and an agreement classification, never a single combined truth value:

| Agreement | Condition (in order) |
|---|---|
| None | There are no assertions |
| Unresolved | Some result is indeterminate |
| Conflicting | Some result is definite and another impossible |
| Unanimous | All results are equal |
| Compatible | Otherwise |

Agreement describes the relation between assertions. It is not evidence for any of them.

### 12.7 Ordering

The core type `core.time.precedes` relates two occurrences (earlier, later). It is represented and validated. Operations MUST NOT use orderings to narrow results.

## 13. Definitions and versioning

Semantic types establish the meaning of records. The specification defines the grammar of records; semantic types supply the vocabulary. The same mechanism applies to every record kind.

A new semantic type MUST NOT ordinarily require a new record kind, a change to foundational record structures, a database schema change or new implementation code.

Type definitions MUST be declarative and machine-readable. Executable extension mechanisms and custom rule languages are outside this specification.

| Activity | Mechanism | Changes meaning of existing records |
|---|---|---|
| Customizing an individual record | Namespaced `extensions` on one record | No |
| Defining an independent type | A new definition with its own identifier | No |
| Localizing a definition | A localization bundle of labels and descriptions | No |
| Publishing or exchanging types | A type package of definitions and localizations | No |

### 13.1 Core definitions

The core types `core.classification` (§7.3), `core.entity.existence` (§7.2), `core.identity.same-subject` and `core.identity.distinct-subject` (§12.5), `core.withdrawal` (§12.3) and `core.time.precedes` (§12.7) are ordinary declarative definitions, available to every implementation without being supplied.

### 13.2 Definition contract

A type definition has the following members. Only `id`, `version` and `kind` are required.

| Member | Meaning |
|---|---|
| `id` | Stable, namespaced identifier: two or more dot-separated segments |
| `version` | Semantic version (MAJOR.MINOR.PATCH) (§13.9) |
| `kind` | Record kind the type describes. Entity and source types are classification targets referenced by `core.classification` observations (§7.3). |
| `labels`, `descriptions` | Multilingual text keyed by BCP 47 language tag |
| `roles` | Participant role definitions (relationships and occurrences) (§13.3) |
| `directionality` | `directed` or `symmetric` (relationships) |
| `inverse` | Inverse reading of a directed relationship: `labels` |
| `temporal` | Temporal constraints (§13.4) |
| `semantics` | Observation semantics: a value definition (§13.5) plus `subject`, `seriesType`, `interpolation`, `aggregations` and `concurrentMax` (§10.5) |
| `revises` | How this version revises an earlier one (§13.10) |
| `extensions` | Namespaced extension information |

Unknown members are preserved and reported, never given meaning.

Relationship example:

```json
{
  "id": "example.ecology.stewardship",
  "version": "1.0.0",
  "kind": "relationship",
  "labels": { "en": "Stewardship", "es": "Custodia" },
  "directionality": "directed",
  "inverse": { "labels": { "en": "stewarded by" } },
  "roles": [
    {
      "id": "steward",
      "labels": { "en": "Steward" },
      "cardinality": { "min": 1 },
      "types": ["example.people.person", "example.groups.organization"]
    },
    {
      "id": "site",
      "cardinality": { "min": 1, "max": 1 },
      "types": ["example.ecology.site"],
      "participantValidity": "forbidden"
    }
  ],
  "temporal": { "validity": "required", "participantsWithinValidity": true }
}
```

Facts about a stewardship, such as its practice, are observations whose subject is the stewardship relationship.

Observation example:

```json
{
  "id": "example.health.blood-pressure",
  "version": "1.0.0",
  "kind": "observation",
  "labels": { "en": "Blood pressure" },
  "semantics": {
    "subject": { "types": ["example.people.person"] },
    "seriesType": "gauge",
    "valueKinds": ["structured"],
    "fields": {
      "systolic": { "valueKinds": ["quantity"], "unit": "mm[Hg]", "required": true },
      "diastolic": { "valueKinds": ["quantity"], "unit": "mm[Hg]", "required": true },
      "position": { "valueKinds": ["category"], "categories": { "closed": true, "codes": { "sitting": {}, "standing": {}, "lying": {} } } }
    }
  }
}
```

### 13.3 Roles and type constraints

A role definition has a stable `id`, optional `labels` and `descriptions`, and optional constraints:

| Member | Scope | Meaning |
|---|---|---|
| `cardinality` (`min`, `max`) | Whole record | Distinct participants holding the role across the record's lifetime. An unmet `min` is incomplete information (a warning); exceeding `max` is an error. |
| `concurrentMax` | Each moment | Most participants holding the role simultaneously |
| `recordKinds` | Each participant | Record kinds a participant may reference; default `entity` |
| `types` | Each participant | Permitted types (any version) |
| `participantValidity` | Each participant | Whether participant periods are `allowed`, `required` or `forbidden` |

A participant's period of involvement for per-moment constraints is its own validity when recorded, otherwise the relationship's validity.

A per-moment constraint is violated when the constraint fails in every admissible interpretation (§14.2). When it fails in some interpretations only, implementations SHOULD report a warning. When periods are not recorded, the constraint is unevaluated and MUST be reported as such.

A participant whose role the type does not declare is preserved, reported as a warning and excluded from role constraints. A typed relationship or occurrence can therefore gain a participant its definition did not foresee. Roles of an unclassified relationship or occurrence are uninterpreted.

**Type constraints** (role `types`, and `semantics.subject.types`) are evaluated:

- for relationships, occurrences and observations, against their semantic type;
- for entities and sources, against their asserted classifications (§7.3) holding at the relevant time (the participant's involvement, or the observation's applicability), per asserting party (§12.2).

A classification with inherited time holds whenever its subject holds; one with unknown time possibly holds; one with explicit time holds definitely if it definitely covers the relevant time. A party's own corrections, restatements and withdrawals exclude its earlier classifications; another party's is a disagreement. Only codes in the `pertempora` scheme satisfy or contradict a constraint.

| Outcome | Condition | Report |
|---|---|---|
| Satisfied | Every deciding party has a definitely holding, listed classification | — |
| Unknown | No party decides: no classification is recorded, or none definitely holds | Warning. The information is preserved; compatibility is not asserted. |
| Inconsistent | Every deciding party has definitely holding classifications and none listed | Error |
| Disputed | Some deciding parties are satisfied and others inconsistent | Warning |

Missing classification is never evidence of incompatibility.

### 13.4 Temporal constraints

| Member | Scope | Meaning |
|---|---|---|
| `validity` | Whole relationship | Validity is `required`, `optional` or `forbidden` |
| `maxValidityExtents` | Whole relationship | Most validity extents; `1` forbids discontinuous validity |
| `participantsWithinValidity` | Each participant | Participant periods fall within the relationship validity |
| `extentKinds` | Whole record | Permitted forms of occurrence or observation time: `point`, `interval`, `window`, `unknown`, and `subject` (inherited, §8.1) |
| `succession` | Relationships of the type | The roles whose participants form a succession (§8.4) |

### 13.5 Value definitions

One shape describes what a value means, at the top of an observation's `semantics` and, recursively, for each field of a structured value:

| Member | Meaning |
|---|---|
| `valueKinds` | Permitted value kinds; omitted: any |
| `unit` | For quantities: values are in a compatible unit, converted exactly. For monetary amounts: their currency (ISO 4217), matched exactly and never converted (§9.5). Without `unit`, any unit or currency is accepted. |
| `fields` | Named parts of a structured value, each a value definition that MAY be `required` and labelled |
| `categories` | `closed` (default false), `codes` (stable codes with labels and descriptions), `schemes` (external classifications accepted) |
| `schema` | Scalar bounds with JSON Schema 2020-12 meanings: `minimum`, `maximum`, `exclusiveMinimum`, `exclusiveMaximum`, `multipleOf`, `minLength`, `maxLength` |

- A value of the wrong kind, unit or currency, or an unlisted code in a closed set, is an error (`incompatible-unit`, `incompatible-currency`).
- A `required` field that is absent or missing makes the value incomplete: a warning, never invalid.
- An undeclared field is preserved and reported as a warning.
- Open categories accept any code; their listed codes are the ones the definition describes.
- Schema keywords outside the subset, including `pattern` and `format`, MUST be reported as unsupported rather than treated as satisfied. Numeric comparisons on exact decimals MUST NOT pass through binary floating point.

Whether an application requires information before recording it (a form's required fields) is application workflow, not validation.

Nesting depth is a resource limit, not semantics. Conforming implementations MUST support nested fields to at least 8 levels and MAY report deeper nesting as unsupported, never as invalid.

### 13.6 Reuse without inheritance

Definitions do not inherit from one another. A definition is complete as written and is used as written, and structure is reused by copying it into a new definition with its own identifier. Relations between definitions (equivalence, "a kind of") are vocabulary governance and outside this specification.

### 13.7 Localization

Definitions carry no presentation. A localization bundle supplies labels and descriptions for a type, its roles, its category codes and its structured fields (by dotted path) in one language. It references a type identifier and version.

Localization MUST NOT change a definition's identity, version or meaning. Identifiers, not labels, appear in records. Labels and translations change through localization bundles, without a new version of the definition.

### 13.8 Ownership and namespaces

The type system accommodates core, domain-specific, community-maintained, application-specific and private definitions.

Publication, central registration or external approval MUST NOT be required to create or use a private definition. A registry is an implementation's local collection of definitions, not an authority.

Namespaces are conventions for avoiding collisions, not a governance mechanism.

### 13.9 Versioning

Each `id` and `version` pair identifies one immutable definition. Registering different content under an existing pair MUST be rejected.

Records reference an exact type version and MUST be interpreted under that version. Publishing a new version MUST NOT alter the interpretation of records created under earlier versions.

Version numbers carry meaning:

- **MAJOR** versions may change the meaning of values.
- **MINOR** versions add compatibly: optional fields, codes, roles, permitted units. No value valid under an earlier version of the same major changes meaning.
- **PATCH** versions change descriptions only.

**Comparison across versions.** Records under different minor or patch versions of one major version are compared as if under the newest of them, which is compatible by the rules above: concurrency, equivalence and agreement apply. Records under different major versions are not compared until they are restated under one version (§13.10).

### 13.10 Revision and restatement

Migration between versions, when required, MUST be explicit.

**Revision.** A definition MAY declare how it revises an earlier version:

```json
{
  "id": "example.stock.level",
  "version": "2.0.0",
  "kind": "observation",
  "revises": { "version": "1.4.0", "fields": { "qty": "quantity", "legacy": null }, "codes": { "oos": "out-of-stock" } }
}
```

- `fields` maps earlier structured-field names to later ones, and `codes` maps earlier category codes to later ones (merges allowed). `null` means the earlier name or code is no longer carried. Anything unmapped keeps its name.
- `id` names the earlier type when the identifier changed (a type split or merged).
- The declaration is the publisher's claim. It MUST name an earlier version (`invalid-revision`) and is never applied by itself.

**Restatement.** Migration is a new record, by the same party, with `lineage: [{ "recordId": <earlier>, "relation": "restates" }]`.

- It re-expresses the same claim and does not say the earlier one was wrong. It is excluded like a correction (§12.2).
- It keeps the earlier record's subject and time, or its participants and validity. Its type is a later version of the earlier record's type, or a type that declares it revises it (`restatement-mismatch` otherwise).
- Where its definition declares a revision of the earlier version, it carries each mapped value as declared (`restatement-mismatch` otherwise). A value the mapping does not carry is reported (`restatement-loss`), never dropped silently.
- A record that is never restated stays valid under its own version. Nothing rewrites records.

### 13.11 Type packages

Definitions MUST be exchangeable independently of the records that reference them, as a type package:

```json
{
  "kind": "type-package",
  "specificationVersion": "0.0.1",
  "name": "example.ecology",
  "definitions": [],
  "localizations": []
}
```

A type package contains no records. Publishing or sharing a definition MUST NOT disclose the records that use it.

Portable datasets SHOULD include the definitions necessary to interpret their records, including the types their classifications name (§16.1).

### 13.12 Unknown types

An implementation encountering an unfamiliar semantic type MUST preserve its original representation, including unknown fields and extension information.

Known foundational information MAY be interpreted independently of specialized semantics.

Unsupported specialized behavior MUST be reported rather than fabricated. Unknown members of a definition MUST be preserved and MUST NOT be given invented semantics.

### 13.13 Extension safety

Type definitions MUST NOT implicitly grant access to protected information.

Validation and interpretation SHOULD be resource-bounded.

External references MUST NOT require implicit network access.

## 14. Temporal operations

### 14.1 Operations

The foundational operations are:

| Operation | Purpose |
|---|---|
| Compare | Compare temporal positions |
| Bounds | Establish known temporal bounds |
| Contains | Whether an extent includes the moment denoted by a position |
| Intersects | Evaluate temporal intersection |
| Intersection | Determine shared temporal extent |
| Within | Whether an extent lies within another |
| Duration | Determine temporal duration or bounds |
| Overlaps | Whether an extent includes some moment of a period |
| Covers | Whether an extent includes every moment of a period |
| Holds at | Whether a relationship holds at a position (§7.6) |
| Applies at | Whether an observation applies at a position (§8) |
| Exists at | Evaluate existence assertions at a position (§7.2) |
| Holds, applies, exists during | The same questions over a period: at some moment of it, or at every moment of it (§14.7) |
| Segments | Where the answer of holds at, applies at or involvement at changes, along the whole time axis (§14.8) |
| Known at | Whether a record was on record, and not excluded by its own party, at a position (§12.4) |
| Prepare | Establish an immutable, validated representation for repeated evaluation (§14.5) |

A year- or month-precision position denotes one unknown granule of its period, so Contains is shorthand for neither Overlaps nor Covers. Taking a period as a whole is an explicit choice by the caller.

Additional operations MAY include calendar age (§14.6), temporal joins and temporal aggregation.

### 14.2 Four-valued results

Temporal propositions are evaluated to one of four results:

| Result | Meaning |
|---|---|
| Definite | True in every admissible interpretation |
| Impossible | False in every admissible interpretation |
| Possible | True in some admissible interpretations and false in others |
| Indeterminate | Available information or supported semantics cannot establish a classification |

These results describe logical possibilities, not probabilities.

Invalid or contradictory inputs MUST be reported separately.

Formal definitions of admissible interpretations and uncertainty propagation are required before this reasoning model becomes a stable conformance requirement (§21).

### 14.3 Empty and reversed intervals

An interval whose end can at most meet its start (zero length) is invalid as data. A comparison given one treats it as the empty set: it intersects, overlaps and contains nothing, covers nothing, and lies within anything.

An interval that definitely ends before it starts is a data error in comparisons too.

### 14.4 Evaluation context

Operations requiring a reference time, calendar or time zone MUST receive an explicit evaluation context or declare an unambiguous default.

Equivalent inputs and evaluation contexts SHOULD produce equivalent results.

### 14.5 Prepared extents

Preparation validates a temporal extent once, under an explicit evaluation context, for repeated evaluation. A prepared extent:

- MUST preserve the original portable representation of the extent;
- MUST capture the evaluation context it was prepared under, and operations combining prepared extents with incompatible contexts MUST report the conflict rather than choose one;
- MUST NOT retain mutable references to source records: later changes to a source MUST NOT change results computed from the prepared extent;
- MUST produce the same results in every operation as the original extent under the same context;
- is not an interchange representation: interchange carries the portable extent, never prepared or computational structures.

Computational structures used by an implementation (axes, granule indexes, normalized edges) are not part of this specification.

### 14.6 Derived information

Derived information MUST remain distinguishable from authoritative source information.

| Source information | Derived information |
|---|---|
| Beginning of existence | Age at a specified date |
| Two validity intervals | Their shared duration |
| Geographic observations | Possible trajectory |
| Measurements | Statistical summary |
| Contract terms | Projected balance |
| Historical evidence | Possible occurrence bounds |

A projection MUST NOT be represented as an established observation.

**Calendar age** is the number of completed years since any beginning, at a specified date. It is derived, it carries an explicit leap-day convention, and an uncertain beginning gives a range. A calculated future age does not establish continued existence.

A geographic intersection does not establish that two subjects encountered one another. A derived temporal association does not establish causation.

### 14.7 Evaluation over a period

Questions about records are often asked of a period rather than a moment: did they live there at some time in the 1990s, was the policy in force throughout the claim, was the fly a larva for the whole of 7 March. Holds at, applies at and exists at each have a period form, which answers one of two questions:

| Mode | Question |
|---|---|
| `some` | Does it hold at some moment of the period? |
| `every` | Does it hold at every moment of the period? |

Neither is a default: the caller chooses the question, as when taking a calendar position as its whole period (§14.1). Results are four-valued (§14.2).

A period MAY be any extent, a calendar position taken as its whole period, or a range of calendar positions taken whole from the first through the last: "2012 through 2015" is 1 January 2012 up to, not including, 1 January 2016. An interval whose boundaries are year or month positions is not such a range: as data, each boundary is one unknown day of its period (§5.1), and a period built from them asks a vaguer question. A range that runs backwards is an error (`invalid-interval`).

- **One extent.** `some` is Overlaps and `every` is Covers (§14.1).
- **Several extents of one validity** (a discontinuous validity, §7.6, or a participant's several periods, §7.5) have independent boundaries. `some` holds if it holds for any extent. `every` is definite when the extents' certain spans together cover every moment the period may include. It is possible when the union can cover at least one admissible interpretation of the period, and impossible when it can cover none. A point contributes at most one granule to each interpretation, even when its possible positions span several granules.
- **Applies during** resolves a record's time as applies at does (§8): explicit and superseded extents are evaluated as above, an inherited time through its subject, an unknown time is possible, and a cycle is indeterminate.
- **Exists during** evaluates each existence assertion over the period as exists at does (§7.2): a lifecycle gives its own result, and positive existence evidence is definite where it holds and otherwise possible, never impossible. Assertions are evaluated one by one, never joined into one existence.
- **Involvement during** treats a participant's entries together as its involvement (§7.5). Where every moment needs an uncertain entry, the result is at most possible.

Known at (§12.4) has no period form in this version (§21).

### 14.8 Segments

A timeline drawn at any scale asks the same question at many positions. Segments answer it once: the time axis divided into stretches over which the answer of holds at, applies at or involvement at is constant.

Segments:

- MUST give, at every exact position on the partition’s axis, the result the per-position operation gives there under the same evaluation context;
- partition the whole time axis: the first starts unbounded, the last ends unbounded, and each starts where the previous ends;
- are maximal: adjacent segments have different results;
- are intervals with an inclusive start and an exclusive end, named on the axis the record's time is evaluated on (§5.6): calendar days for calendar data, instants or local times for clock data;
- are derived information (§14.6), not data: they are recomputed when the records change.

The partition uses calendar days for calendar data, instants for instant-only data, and local times when any extent uses local time or when calendar dates and instants are compared with an explicit time zone. When calendar dates and instants are mixed without a time zone, the partition uses calendar days. Each extent is evaluated as in the per-position operation, so an incomparable extent can contribute an indeterminate answer while another extent still establishes a definite result. Coarse or uncertain query positions and positions on another axis are evaluated with the per-position operation.

A constant result, including an answer that is indeterminate everywhere on the chosen axis, yields a single segment.

## 15. Validation

Validation covers several distinct concerns:

| Concern | Question |
|---|---|
| Structural | Does the information conform to the record structures? |
| Referential | Do references resolve, or are they explicitly identified as unresolved? |
| Temporal | Are temporal representations valid and their constraints consistent? |
| Spatial | Do coordinates and geometries conform to their reference systems? |
| Type-specific | Do records conform to their declared semantic types, including role, value and temporal constraints at their stated scopes (§13.3–13.5), and do type constraints hold against asserted classifications? |

Validation results SHOULD distinguish errors from warnings:

| Finding | Severity |
|---|---|
| Information contradicts itself or its definitions (a wrong unit, a closed set's unlisted code, an exceeded maximum, an inconsistent classification) | Error |
| Incomplete information (an unmet role minimum, a missing required field) | Warning |
| Unknown or disputed applicability of a type constraint | Warning |
| Conflicting concurrent states | Warning |
| A preserved member this version does not interpret | Warning |
| A constraint or comparison not evaluated, including resource limits | Unsupported |

A declared constraint that an implementation does not evaluate MUST be reported as unsupported. Validation that leaves constraints unevaluated is incomplete, not successful.

Incomplete information is not necessarily invalid information.

Domain-specific constraints MUST NOT be applied universally without justification.

## 16. Interchange

### 16.1 Datasets

The interchange representation is JSON. Alternative encodings may be introduced independently. A dataset is:

```json
{
  "specificationVersion": "0.0.1",
  "requiredFeatures": [],
  "typeDefinitions": [],
  "records": [],
  "metadata": {}
}
```

The dataset declares the specification version as a semantic version with major, minor and patch components. The necessary semantic type definitions SHOULD accompany portable datasets or be resolvable through explicitly supplied mechanisms.

### 16.2 Required features

Syntactic compatibility does not guarantee semantic compatibility. A dataset lists in `requiredFeatures` every *extension* feature it uses whose disregard could yield a different or stronger conclusion than its semantics warrant. The core defines no features: every construct in this specification is interpreted by every conforming reader, and partial implementations declare what they support through capability profiles (§17).

A reader encountering a listed feature it cannot interpret MUST preserve the content and report it, and MUST NOT validate or present it as interpreted. A reader that can interpret but not evaluate a listed feature MUST report dependent operations as unsupported rather than evaluate them under other semantics.

### 16.3 Preservation

Interchange MUST preserve supported identifiers and references, record kinds, semantic types and versions, temporal precision, temporal uncertainty, assertion basis, values and units, spatial information, provenance and extension information.

Unsupported content MUST NOT be silently discarded.

Conversion between different representations MUST report known semantic loss.

### 16.4 EDTF

Positions and extents MAY be converted to and from the Extended Date/Time Format (ISO 8601-2). Conversion reports what it cannot carry, including:

- an EDTF uncertainty qualifier (`?`), which has no equivalent;
- a window, which EDTF writes as an interval;
- an `includes` on an unknown boundary (§5.4), which EDTF cannot express;
- a superseded end (§8.3), written as an unknown end.

An unknown end (`1985/`) and an unbounded end (`1985/..`) MUST remain distinct in both directions.

## 17. Capability profiles

Implementations MAY support different capability profiles:

| Profile | Capability |
|---|---|
| Foundation | Identity, records and semantic types |
| Calendar | Calendar dates and precision |
| Intervals | Temporal extent and exact interval operations |
| Uncertainty | Approximate and uncertain temporal reasoning |
| Observations | Typed measurements and states |
| Series | Interpolation and aggregation |
| Spatial | Geometry and spatial references |
| Provenance | Attribution and derivation |
| Interchange | Portable serialization |

A conforming implementation SHOULD explicitly declare its supported profiles, each as fully or partially supported.

Implementations distinguish three capabilities per feature:

| Capability | Meaning |
|---|---|
| Preservation | Retains information through read and write without loss or alteration |
| Interpretation | Recognizes its structure and meaning: validates, exposes and reports it correctly |
| Evaluation | Computes supported operations according to its semantics |

Every conforming implementation MUST preserve all content, including content it cannot interpret (§16.2).

## 18. Conformance suite

Conformance is established by implementation-independent fixtures in `conformance/`. The fixtures are normative.

| File | Covers |
|---|---|
| `time.json` | Positions, tolerance, extents, boundaries, calendars, temporal operations and empty intervals (§5, §14) |
| `records.json` | Identity, the envelope, assertion basis, scenarios, lineage and the record kinds (§6, §7) |
| `applicability.json` | Inherited time, holding until superseded and successions (§8) |
| `values.json` | Values, units, currency, durations, series and state concurrency (§9, §10, §11) |
| `assertions.json` | Provenance, corrections, withdrawal, known at, identity assertions and agreement (§12) |
| `definitions.json` | Definitions, roles, type constraints, value definitions, versioning, revision and restatement (§13, §15) |
| `interchange.json` | Datasets, required features and EDTF (§16) |

Each case has a stable `id`, the `section` of this specification it tests, a `name` stating the requirement, an abstract `operation`, its `input` and the `expected` result. Truth values are `definite`, `impossible`, `possible` or `indeterminate`. Another implementation runs the suite by mapping each operation to its own API.

Fixtures SHOULD include boundary conditions, malformed input, leap years, conflicting information and unknown types.

## 19. Privacy and information lifecycle

The specification does not define a complete authorization or privacy system.

However, implementations MUST NOT require public disclosure of information as a condition of interoperability.

Derived information and provenance may themselves contain sensitive information.

Implementations SHOULD support operations over authorized subsets.

The model MUST NOT mandate permanent retention, immutable history or public identity reconciliation.

Persistence implementations remain responsible for applicable deletion, retention, authorization and security policies.

## 20. Implementation independence

The specification MUST NOT require a particular programming language, database, operating system, runtime, hosting provider or application framework.

Reference implementations MAY provide validation, temporal computation, serialization and interoperability mechanisms. Different implementations should be verifiable against the same normative semantics and conformance fixtures.

Physical storage representations MAY differ without changing the meaning of exchanged information.

### 20.1 Existing standards

The specification reuses established standards where relevant: ISO 8601 and EDTF, OWL-Time, Allen's interval algebra, GeoJSON, OGC CQL2, OGC Moving Features, SOSA and SSN, W3C PROV, JSON Schema, UCUM, OpenMetrics, OpenTelemetry and NGSI-LD.

Inclusion in this list does not establish formal compatibility or conformance. Adopted profiles, versions and deviations must be explicitly documented.

### 20.2 Performance guidelines

The following guidelines are non-normative. Performance depends on the workload, runtime, and resources available to the implementation.

- **Validation.** Aim for close to linear growth in time and memory as record counts grow at a comparable mix of record kinds, constraints, references, and diagnostics. Reuse record lookups and resolved information within a validation run. Avoid scanning the entire dataset per record or per diagnostic. Measure densely connected records and long or highly concurrent series separately, since their comparison costs depend on how the records are related.
- **Repeated queries.** Reuse invariant work when evaluating the same records and context. Measure preparation separately from evaluation. For timeline displays, segments (§14.8) let a caller reuse results across positions and zoom levels. When records or the evaluation context change, refresh any affected derived results.
- **Measurement.** Report elapsed time and peak memory at several dataset sizes, including the workload, runtime, and hardware. State what the measurement includes, such as parsing, index construction, validation, or query evaluation. Check that optimizations preserve the specified results and diagnostics (§15), and report any evaluation limits explicitly.

## 21. Open questions

The following are open:

- Formal definitions of admissible interpretations and uncertainty propagation (§14.2).
- Joint evaluation of state concurrency beyond the pairwise-exact cases, and per-moment constraints over unions of uncertain extents (§10.5, §13.3).
- Ordering semantics for `core.time.precedes`, through temporal constraint networks or Allen's interval algebra (§12.7).
- Identity classes derived within an identity context the application selects. Such an operation would use only that context, report rather than resolve contradictions within it, and label its results as derived (§12.5).
- A participant's involvement ending when the relationship's validity ends, without restating it, and applicability derived from one participant's period of involvement (§7.5, §8.2).
- Dated lineage: when a continuation, succession or correction took effect (§6.7).
- Classification of relationships and occurrences by assertion, as for entities (§7.3).
- Mapping between classification schemes (§9.2).
- Series identity and dimension semantics, including series identity without an explicit series identifier (§10.1).
- Governance of namespaces, including the `core.` namespace and its versioning relative to this specification (§13.8).
- Capability-profile boundaries (§17).
- Canonical serialization (§16).
- Resource-bounded regular-expression and format constraints (§13.5).
- Known at over a period. A record's standing on record is not one span: a withdrawal that is itself withdrawn restores it (§12.3, §14.7).
- A compact interchange form for high-volume observations, such as a series header with columns of times and values (§10, §16.1).

The following are deliberately not specified in this version: recurrence; relative time, including anchoring a boundary to a record of another kind; scenarios beyond scenario association and baseline selection (§6.6); ownership shares; typed references, including observations about more than one subject; and calendars other than `iso8601` and dating conventions, which are future work in `future/calendars-and-dating.md`.
