# pertempora: Design Philosophy

**Status:** Experimental  
**Date:** December 8, 2026

**Kinds of content in this document.** Three kinds are kept distinct and marked where they appear:

- *Founder reflections*: the philosophy this project starts from, in the founder's words (§2.9, §16).
- *Established prior art*: work this project builds on and acknowledges (§11).
- *Implementation decisions*: choices made for this specification and its reference implementation (§8), which may change with evidence.

## 1. Motivation

Time is a fundamental dimension of information.

Entities exist, relationships evolve, conditions change, occurrences take place, observations accumulate, and our understanding of the world develops.

Different disciplines have established sophisticated ways to represent these phenomena. Temporal databases, geographic information systems, knowledge graphs, genealogy, observability, historical research and personal informatics each address different aspects of the problem.

pertempora explores whether a small, extensible set of foundational primitives can provide common semantics across these domains.

The objective is not to replace existing disciplines or their technologies, but to make heterogeneous temporal information easier to represent, exchange, compose and interpret.

## 2. Core tenets

### 2.1 Time is fundamental

Time should not be treated merely as another optional attribute attached to a record.

There is a meaningful difference between information describing what is true, information describing when it is true, and information describing when it became known.

Consider a river:

- Its geographic course changes.
- Its water level fluctuates.
- Its name may change.
- Its boundaries may be interpreted differently.
- Historical observations may be discovered long after they were made.

Each of these describes a different aspect of the same entity through time.

A temporal model should make these distinctions explicit.

### 2.2 Identity is independent of change

An entity is not equivalent to its current attributes.

A person may change their name. An organization may relocate. A river may change course. A software project may acquire different maintainers.

These changes do not necessarily establish new identities.

Identity provides continuity through change.

However, continuity is not always objectively resolvable. A company may divide into several organizations, a language may evolve into multiple dialects, or a software project may develop independent forks.

The model should support these interpretations without imposing a universal definition of sameness.

### 2.3 Relationships have histories

Relationships should not be reduced to static attributes.

An association between entities may begin, persist, change, conclude, resume or remain uncertain.

For example:

- Researchers may collaborate on several projects over decades.
- An individual may reside in multiple countries.
- An organization may participate in a changing network of partnerships.
- A migratory species may occupy different regions seasonally.
- A caregiver may support several individuals during overlapping periods.

Relationships may involve more than two participants and may themselves have attributes, observations and associated occurrences.

Treating relationships as independently identifiable records enables their histories to be represented without duplicating the histories of their participants.

### 2.4 Uncertainty is information

Incomplete information is not defective information.

A historical observation may be known only to a decade. The beginning of a relationship may be remembered approximately. An object's origin may be unknown.

The model should preserve what is known without fabricating what is not.

In particular:

- Unknown is not zero.
- Unknown is not infinite.
- Approximate is not exact.
- Possible is not probable.
- An uncertain occurrence window is not a duration.
- Absence of recorded information is not evidence of absence.

Uncertainty may be refined as additional information becomes available, but refinement is not universally required.

### 2.5 Information is not reality

A record represents information about something. It is not necessarily an authoritative description of that thing.

Consider three accounts of a historical expedition:

- One source places its departure in March.
- Another places it in April.
- A participant remembers leaving during spring.

All three accounts may be retained independently.

The model should permit an application to reconcile conflicting assertions, but reconciliation should not be a prerequisite for storing them.

This distinction is equally important for subjective experiences, beliefs, observations and personal recollections.

### 2.6 The future is different from the past

An anticipated occurrence is not simply a historical occurrence with a future timestamp.

Plans, intentions, aspirations, contractual commitments, forecasts and hypothetical scenarios represent different kinds of information.

A spacecraft's projected trajectory differs from its observed trajectory.

A contractual completion date differs from the date a project actually concludes.

A planned expedition may never occur.

pertempora should preserve these distinctions throughout computation, serialization and interchange.

The passage of time alone must not transform a plan into a historical fact.

### 2.7 Provenance provides context, not absolute truth

The origin of information matters.

A measurement taken by an instrument, a recollection, a historical document and a calculated estimate may describe the same subject through different methods.

Provenance should make those differences representable.

However, the presence of a source does not guarantee correctness, and the absence of an external citation does not make a personal experience invalid.

The model should support attribution without requiring every form of information to satisfy the same evidentiary standard.

### 2.8 Represent disagreement without resolving it

Identity, corrections, assertion contexts and provenance matter to pertempora because they change how time is interpreted: three accounts of one vacation, a correction to a remembered date, two records that may or may not describe the same person.

pertempora should not become a comprehensive epistemological reasoning engine. It does not decide what is true, who is authoritative, or which conflicting account deserves preference. It evaluates each account on its own terms and describes how the results relate.

That boundary is what makes it usable across traditions, disciplines and families that disagree. A historian's reconstruction, a family's recollection and a faith tradition's chronology can sit side by side without the model taking a position.

Some distinctions follow directly:

- Identity is not equality of attributes, and shared identity is not interchangeability.
- Uncertainty is not disagreement.
- Positive evidence of existence is not evidence of non-existence elsewhere.
- A correction is not universal truth, and a declaration of authority is not authority.
- A tolerance is not a probability.
- Present knowledge is not future knowledge.

### 2.9 State is independent of our knowledge of it

*Founder reflection.*

> Identity is independent of state. State is independent of our knowledge of it.
>
> Changes in the world and changes in our understanding of the world are distinct.
>
> Information may be incomplete, uncertain or disputed. Its representation should preserve those qualities rather than manufacture certainty.
>
> Current state is an interpretation of available information within a temporal and evidentiary context, not necessarily a single stored value.

Suppose three people describe when one tree was planted:

| Source | Assertion |
|---|---|
| Grandfather | Planted in 1931 |
| Grandmother | Planted sometime between 1929 and 1932 |
| A historical document | Planted in 1933 |

These are three immutable assertions about one persistent identity. Nothing requires choosing a winner. The most recently entered assertion is not thereby the most authoritative.

When the tree is later found to be a different species than recorded, that is a change in understanding, recorded as a correction. When it is cut down, that is a change in the world, recorded with time. Both leave the tree's identity, and the earlier assertions, intact.

pertempora represents the knowledge available to us, not an omniscient account of reality. Reconstructing information through time is therefore different from replaying an application's transaction log (§11.2).

## 3. A small core and an open vocabulary

No individual, organization or discipline can anticipate every meaningful kind of temporal information.

An exhaustive taxonomy would be difficult to establish, maintain and adapt.

pertempora therefore distinguishes foundational record structures from semantic definitions.

The foundational structures provide common mechanisms:

- Entities establish identity.
- Relationships establish associations.
- Occurrences represent happenings.
- Observations represent recorded information.
- Sources establish attribution.
- Temporal primitives establish context.

Semantic definitions specialize those structures.

An observation might describe atmospheric pressure, plant growth, musical practice or an individual's recollection.

A relationship might describe ownership, collaboration, residence, caregiving or cultural affiliation.

Introducing such definitions should ordinarily require additional vocabulary rather than additional foundational machinery.

The core should remain small as the vocabulary grows.

### 3.1 Mechanism, not policy

The model should provide mechanisms without unnecessarily imposing domain-specific policies.

| Mechanism | Domain-specific policy |
|---|---|
| Represent a relationship | Determine when that relationship is considered concluded |
| Represent an observation | Determine whether its value is desirable |
| Calculate an intersection | Determine whether that intersection is significant |
| Represent uncertainty | Determine whether further evidence is required |
| Represent a future scenario | Determine whether that scenario is realistic |
| Preserve competing assertions | Determine which assertion should be preferred |

Applications and semantic definitions may impose additional constraints where appropriate.

Those constraints should not become universal rules merely because they are useful within one domain.

### 3.2 Extensibility without executable code

Semantic definitions should be declarative wherever practical.

Definitions may specify participant roles, value types, units, cardinality, temporal constraints and supported operations.

Adding a semantic type should not ordinarily require loading executable extensions.

This improves portability, predictability, validation and security.

It also allows contributors to define domain-specific information without requiring expertise in the reference implementation's programming language.

### 3.3 Generality has limits

A generic representation is not equivalent to complete domain understanding.

Representing a medical observation does not make an implementation a medical system.

Representing a financial instrument does not provide accounting correctness.

Representing a spacecraft's trajectory does not provide orbital mechanics.

Domain-specific knowledge and computation remain necessary where appropriate.

pertempora should provide common foundations, not pretend to eliminate specialized expertise.

### 3.4 The specification defines the grammar, not the vocabulary

Foundational record kinds are a grammar: they say how an association, a happening or a measurement is expressed. Semantic definitions are the vocabulary: they say which associations, happenings and measurements exist.

A grammar can stay small and stable while its vocabulary grows without limit. Moving vocabulary into the grammar would make every new domain a change to the foundation.

### 3.5 No finite taxonomy anticipates every relationship

Mentorship, stewardship of a wetland, membership of a diaspora choir, co-authorship, guardianship, a seasonal grazing right and an apprenticeship recorded in a guild roll are all relationships. They differ in their participants, roles, direction, temporal behavior and meaning.

No fixed list of relationship types could anticipate them, and any list chosen would encode the assumptions of whoever chose it.

Custom relationship types are therefore foundational rather than an optional feature. A definition can declare roles, cardinality, direction, an inverse reading, temporal constraints, attribute schemas and continuity semantics, without new record structures or new code.

### 3.6 Extensibility should not require new machinery

If a new type needed a new record kind, a schema migration or a plug-in, extensibility would depend on whoever controls the implementation.

Definitions are declarative data. They can be validated, compared, versioned, exchanged and inspected by people who do not write code in the reference implementation's language.

Where a definition needs a constraint the model cannot yet evaluate, the right response is to report it as unevaluated, not to add a rule language. Executable rules would bring portability, security and resource-bounding problems the core does not need to take on until a demonstrated requirement justifies them.

### 3.7 Representation does not imply understanding

Validating a stewardship record against its definition shows that it is well formed: its roles exist, its cardinality holds and its dates are coherent. It does not show that the stewardship is meaningful, legitimate or well performed.

A definition describes the shape of information. Interpreting that information remains the work of the people and disciplines it belongs to.

### 3.8 Open definitions and private information are independent

A vocabulary may be public while every record that uses it is private. A private household may define its own types without telling anyone.

Sharing a definition should never disclose the records that use it. Using a definition should never require publishing, registering or asking permission for it.

Definitions are therefore exchanged separately from records, and a local collection of definitions is a convenience, not an authority.

## 4. Temporal information model

### 4.1 Positions and intervals

A temporal position describes when something occurs or applies.

An interval describes temporal extent.

These must remain distinct from uncertainty about temporal position.

For example:

- A forest occupied a region from 1800 to 1950.
- A forest fire occurred sometime between 1800 and 1950.

The same boundaries describe different information.

A duration can be evaluated for the first statement. The second statement establishes only a possible occurrence window.

### 4.2 Precision and uncertainty

Precision describes the granularity of a representation.

Uncertainty describes limitations in knowledge.

A precisely recorded timestamp may be disputed or inaccurate. A year-level record may be entirely reliable at its stated precision.

These dimensions must not be collapsed into a single confidence value.

Where possible, the model should preserve both the original temporal expression and any computational interpretation derived from it.

### 4.3 Unknown and unbounded boundaries

An unknown endpoint indicates insufficient knowledge.

An unbounded endpoint describes the absence of a constraint in a representation.

Neither necessarily implies that a real-world entity or relationship will continue indefinitely.

Temporal computations must preserve this distinction.

### 4.4 Reasoning without false certainty

Conventional boolean predicates may be insufficient when information is incomplete.

Suppose an entity began to exist sometime between 1900 and 1910 and ceased to exist sometime between 1970 and 1980.

Given those bounds and an assumption of continuous existence:

- Its existence in 1890 is excluded.
- Its existence in 1905 is possible.
- Its existence in 1950 is established by the stated constraints.
- Its existence in 1975 is possible.
- Its existence in 1990 is excluded.

The model should distinguish these outcomes without assigning arbitrary probabilities.

Formal reasoning semantics must be established through the specification and conformance tests rather than through undocumented implementation conventions.

### 4.5 Multiple temporal dimensions

When something happened may differ from:

- When it was observed.
- When its result became available.
- When it was recorded.
- When it was interpreted.
- When its recorded description changed.

A photograph taken in 1920, discovered in 1980 and identified in 2026 illustrates this distinction.

Applications may require different combinations of temporal dimensions.

A complete bitemporal persistence engine should not be a prerequisite for representing them.

## 5. Observations and time series

Observations provide a common mechanism for representing values and conditions through time.

They may describe quantitative, categorical, geographic, textual or subjective information.

A time series is a logical composition of compatible observations.

The model should accommodate both frequent automated measurements and irregular historical records.

### 5.1 Sampling is not continuity

Observations recorded at separate times do not establish what happened between them.

A river measured in January and December does not necessarily have ten missing monthly observations.

Those measurements may simply never have been taken.

Interpolation should therefore be explicit and appropriate to the underlying information.

### 5.2 Aggregation requires semantics

Different observations support different computations.

Summing recorded rainfall may be meaningful.

Summing successive temperature measurements generally is not.

A cumulative counter differs from an independently observed gauge.

pertempora should preserve the information needed to distinguish these operations rather than assume all numerical values behave identically.

### 5.3 Measurements do not define their subjects

An entity may be associated with many observations.

Those observations describe particular aspects of the entity, not its entirety.

The ability to quantify something does not establish that quantification is necessary or desirable.

## 6. Space and time

Geographic information should be an optional first-class dimension.

Entities may occupy positions, paths, regions or changing geometries.

Locations may be exact, approximate, descriptive or unknown.

Temporal and spatial precision should remain independent.

A known occurrence date does not imply a known location. A precise geographic coordinate does not imply a precise occurrence time.

### 6.1 Identity and geometry

A geographic feature is not necessarily equivalent to its geometry at a particular moment.

A glacier may retreat. A river may change course. An administrative boundary may be redrawn.

Historical geometries may remain associated with a persistent entity.

### 6.2 Spatial relationships and temporal relationships

Spatial proximity, containment and intersection may be evaluated alongside temporal relationships.

However, their combination does not automatically establish a causal or experiential connection.

Two individuals occupying the same city during overlapping periods does not establish that they encountered one another.

The model should distinguish computational associations from stronger conclusions.

### 6.3 Reuse established geographic foundations

Existing geographic standards and libraries already address many spatial representation and computation problems.

pertempora should adopt compatible mechanisms where practical rather than invent unnecessary geographic formats or geometry engines.

## 7. Derived information

Stored information and computed interpretations should remain distinguishable.

Examples include:

- Calculating an age from a birth date.
- Calculating the intersection of two residence periods.
- Estimating a position between geographic observations.
- Deriving an aggregate from measurements.
- Projecting a contractual balance.
- Establishing possible historical bounds from several sources.

Derived information should retain relevant assumptions and dependencies.

Recomputation should be preferred over maintaining competing authoritative copies of the same information where practical.

A derived association is not necessarily a causal relationship.

A prediction is not an observation.

A calculated possibility is not an established outcome.

## 8. Architecture

### 8.1 Separate semantics from persistence

The meaning of a temporal record should not depend on its physical storage representation.

A relational database, document store, local file or specialized temporal database may represent the same information differently.

The specification establishes shared semantics.

Storage engines provide persistence, indexing, transactions and efficient computation.

Where existing storage engines provide suitable operations, implementations should use them rather than recreate them unnecessarily.

Whatever the storage engine, persistence should:

- store independently identifiable assertions;
- represent corrections explicitly, rather than overwriting what was asserted;
- derive current and historical states rather than storing them as authoritative values;
- permit materialized views and caches for performance, without making them authoritative;
- preserve disagreements where appropriate;
- support intentional deletion and privacy requirements (§10).

Immutability should protect the meaning of information. It should not become a requirement to retain someone's information forever.

### 8.2 Separate semantics from presentation

A timeline, calendar, map, graph, table and narrative may all present the same underlying information.

These are interpretations and visualizations of records, not independent sources of truth.

The core should not require a particular presentation or interaction model.

### 8.3 Separate semantics from implementation

The specification should remain independent of programming languages, frameworks and operating environments.

Reference implementations may make pragmatic technology choices.

Those choices should not unnecessarily constrain independent implementations.

Shared fixtures and conformance tests provide a mechanism for verifying equivalent behavior across implementations.

### 8.4 Prefer existing computational foundations

pertempora should not become a custom database or general-purpose computational engine without demonstrated necessity.

Existing libraries and systems provide established capabilities for:

- Calendar arithmetic.
- Interval operations.
- Geographic computations.
- Numerical aggregation.
- Schema validation.
- Storage and indexing.
- Query execution.

The contribution of pertempora should lie primarily in coherent representation, semantics and interoperability.

### 8.5 Model information through time, do not reinvent time computation

pertempora is an information model and a semantic evaluation layer. It is not a date and time library.

Calendar arithmetic, month and year overflow, leap years, time zones, duration arithmetic, date parsing, calendar conversion, localization and recurrence expansion are mature, well-specified and widely implemented. Reimplementing them would add code, risk and maintenance without adding meaning.

pertempora's contribution lies where those foundations stop:

- partial dates and the precision they express;
- uncertain, approximate, unknown, unbounded and constrained boundaries;
- possible occurrence windows as distinct from durations;
- four-valued reasoning without false certainty;
- assertions, identity, existence, relationships and observations through time.

The specification therefore adopts established standards for representing and computing time, and defines only the semantics those standards do not cover. Implementations rely on established implementations of those standards. Dependence on any particular library is an implementation decision, and can disappear as platforms mature without any change to the specification.

Alternative calendars, localized presentation and general-purpose recurrence engines are outside pertempora's scope even where an application needs them.

## 9. Portability and longevity

Information should remain understandable beyond the lifetime of a particular application, implementation or extension.

This requires more than the ability to export raw records.

Portable information must retain the context necessary to interpret it, including identifiers, type definitions, versions, temporal precision, units and provenance.

### 9.1 Unknown types

An unfamiliar semantic type should not render an otherwise interpretable dataset unusable.

An implementation may lack specialized behavior while still preserving the original record and its foundational structure.

### 9.2 Semantic evolution

Changing a definition must not silently change the meaning of historical information recorded under an earlier definition.

Versioning and migration mechanisms should make semantic changes explicit.

Compatibility should be considered across years and decades, not merely adjacent software releases.

### 9.3 Interoperability without false equivalence

Different formats may represent similar concepts using different semantics.

Conversion should preserve meaning where possible and explicitly report information that cannot be represented faithfully.

A successful syntactic conversion is not necessarily a successful semantic conversion.

## 10. Privacy and autonomy

Representability does not imply collection.

Interoperability does not imply disclosure.

Preservation does not imply permanent retention.

An open specification should be equally capable of supporting private, selectively shared and public information.

The openness of the underlying technology must remain independent of the visibility of the information represented through it.

The model should not require a centralized identity registry or global knowledge base.

Different datasets may contain independent representations of the same subjects.

Provenance, relationships and derived information may themselves be sensitive and must be considered within an implementation's authorization and deletion policies.

Immutable historical storage should not be a universal requirement.

## 11. Relationship to existing work

pertempora builds upon decades of research and engineering.

The following areas provide relevant foundations:

| Area | Representative prior work |
|---|---|
| Calendar and temporal representation | ISO 8601, EDTF and its libraries (edtf.js, edtf-ts), OWL-Time |
| Temporal reasoning | Allen's Interval Algebra, temporal constraint networks, valid-time indeterminacy (Dyreson and Snodgrass) |
| Many-valued logic | Kleene's three-valued logic, Belnap's four-valued logic |
| Identity, state and value | Rich Hickey's identity and state model (Clojure), Datomic |
| Temporal databases | Bitemporal models, SQL:2011 application-time and system-versioned tables, PostgreSQL ranges, Datomic, XTDB, anchor modeling and transitional modeling (Positorium) |
| Temporal computation | MobilityDB, MEOS |
| Knowledge representation | Wikibase, CIDOC CRM, NGSI-LD |
| Observations | SOSA, SSN, OGC Observations and Measurements, OGC SensorThings API, OpenTelemetry |
| Time series | Prometheus, OpenMetrics |
| Geographic information | GeoJSON, KML, OGC Moving Features, CQL2 |
| Historical research | Factoid prosopography, PeriodO, Linked Places Format and Topotime, GEDCOM X, Gramps, Chronoscope, OpenHistoricalMap |
| Personal information modeling | PIMO, KNOW |
| Extensible vocabularies | SKOS, JSON Schema, SHACL |
| Provenance | W3C PROV, nanopublications |
| Measurement units | UCUM |
| Information preservation | Open interchange formats and digital preservation research |

These projects are research references, not necessarily implementation dependencies.

Their inclusion does not establish that pertempora is novel, compatible with them or superior to them.

Specific adoption decisions, licensing considerations and technical comparisons should be documented separately.

### 11.1 Learn before inventing

An existing implementation that adequately solves a problem should generally be preferred over an original implementation.

Where existing approaches satisfy most requirements, an application profile or compatible extension may be preferable to a new standard.

Original abstractions should arise from demonstrated limitations or interoperability requirements.

### 11.2 Lineage: identity, state and time

The separation of identity from state has a well-known intellectual lineage, and pertempora acknowledges it.

| Work | Fundamental concern |
|---|---|
| Clojure ([Values and Change](https://clojure.org/about/state)) | How an identity takes on a succession of immutable values |
| Datomic ([data model](https://docs.datomic.com/data-model.html)) | How assertions and retractions about entities accumulate through database transactions, with schema defined per attribute rather than per entity |
| XTDB ([time in XTDB](https://docs.xtdb.com/about/time-in-xtdb)) | How information is versioned across valid time and system time |
| **pertempora** | How *knowledge* about identifiable things is represented through time, including uncertainty, disagreement and correction |

The convergence is substantial:

- Hickey separates identity from immutable values.
- Datomic treats entities as identifiers rather than fixed structures: what an entity *is* is itself an assertion. pertempora reaches the same conclusion for descriptive information and classification.

The difference is not that these systems cannot store uncertain information. They can. pertempora's purpose is to give that uncertainty standardized meaning and reasoning operations:

- imprecise and unknown boundaries;
- four-valued answers;
- assertions that disagree;
- corrections that keep the original;
- the distinction between a change in the world and a change in what we know (§2.9).

These works are philosophical and architectural precedent. They are not a reason to design pertempora around a particular persistence technology. Datomic is an important intellectual predecessor; pertempora does not need to become Datomic.

### 11.3 Closest relatives

Several of pertempora's central ideas have direct precedents. Each is acknowledged here with what it shares and where pertempora differs in scope. None of this is a claim that pertempora improves on them.

| Work | What pertempora shares with it | Where the scope differs |
|---|---|---|
| Transitional modeling (Rönnbäck, "Modeling Conflicting, Unreliable, and Varying Information", 2018) and its database, [Positorium](https://github.com/Roenbaeck/positorium) | Identity separate from values; relationships as sets of identities in roles; time recorded at its expressed precision; assertions that keep their source and time, with withdrawal; corrections that never erase; disagreement kept, with no choice made in storage; classification as an assertion rather than a type | A database with its own query language and storage format, with signed numeric certainty per assertion and changes as successions of point-in-time posits. pertempora is a storage-independent model and library, with extents whose boundaries can be imprecise, four-valued results, assertion basis, declared types, and series. |
| Valid-time indeterminacy: Dyreson and Snodgrass, "[Supporting Valid-Time Indeterminacy](https://dblp.org/rec/journals/tods/DyresonS98.html)", *ACM TODS* 23(1), 1998 | Events known to have happened at an uncertain time, and queries that distinguish what definitely holds from what possibly holds | Defined as an extension of SQL for databases. pertempora defines the same distinction independently of storage, alongside provenance and disagreement. |
| [CIDOC CRM](https://cidoc-crm.org/) E52 Time-Span, with P81 *ongoing throughout* and P82 *at some time within* | A time span described by the least it certainly covers and the most it can fall within | CRM is an ontology for cultural heritage and leaves reasoning to the systems that use it. pertempora specifies the operations and their four-valued results. |
| [Factoid prosopography](https://www.kcl.ac.uk/factoid-prosopography/about) (Bradley and Short, King's College London) | Recording what each source asserts, without deciding which assertion is true, so contradictory assertions coexist | Built for people in historical sources. pertempora applies the same stance to any kind of record and adds formal time reasoning. |
| [PeriodO](https://perio.do/) | Keeping each authority's definition of a period, with its bounds, rather than one agreed definition | A gazetteer of named periods. pertempora is a general record model. |
| [Linked Places Format](https://github.com/LinkedPasts/linked-places-format) and Topotime (Grossner and Meeks) | Uncertain temporal scoping attached to records in a GeoJSON-compatible form | Built for historical gazetteers. pertempora treats place as one optional aspect of a record. |
| [GEDCOM X](https://gedcomx.org/) | Separating sources, evidence and conclusions, with stated confidence | Built for genealogy, and it records conclusions. pertempora records assertions and evaluates them; it does not conclude. |
| SQL:2011 temporal tables (Kulkarni and Michels, "Temporal features in SQL:2011", *SIGMOD Record* 41(3), 2012) | When something was true, kept apart from when it was recorded | Exact periods in tables. pertempora adds imprecise boundaries, disagreement and corrections made by a party within its own context. |
| [OGC SensorThings API](https://docs.ogc.org/is/18-088/18-088.html) and Observations and Measurements | When an observed phenomenon happened, kept apart from when its result became available | Built for sensor data. pertempora's observations cover any kind of subject. |
| Nanopublications and [W3C PROV](https://www.w3.org/TR/prov-overview/) | Each assertion carries its own provenance | Provenance vocabularies. pertempora uses provenance as one input to temporal evaluation. |
| Belnap, "A Useful Four-Valued Logic", 1977 | Four truth values for answering questions over imperfect information | Belnap's values are true, false, neither and both. pertempora's are definite, possible, impossible and indeterminate, and disagreement is reported as an agreement classification rather than as a truth value. |

What appears less common is the combination: one domain-neutral model that specifies records, imprecise time, provenance, correction and disagreement together, with reasoning that never resolves, and an implementation-independent conformance suite. Whether that combination is novel has not been established, and it should not be claimed without a proper survey.

## 12. Alternatives considered

### Domain-specific models

Specialized models provide precise semantics and strong domain-specific validation.

However, integrating unrelated domains may require extensive translation and duplicated infrastructure.

pertempora explores a common foundation while preserving the ability to specialize.

### Fully schemaless documents

Schemaless representations offer considerable flexibility.

However, syntactic flexibility alone does not establish consistent temporal interpretation, meaningful aggregation or interoperability.

pertempora favors extensible, explicitly defined semantics.

### A comprehensive universal ontology

An exhaustive ontology could provide extensive semantic relationships.

It would also introduce substantial governance, complexity and cultural assumptions.

pertempora instead favors a limited foundational model and independently extensible vocabularies.

### Event sourcing as the universal model

An event-sourced architecture provides a useful way to reconstruct changing state.

However, not every observation describes a state transition, and not every application requires immutable history.

Event sourcing may be used by implementations without becoming a foundational requirement.

### A specialized temporal database

Temporal databases may provide efficient computation and persistence.

However, their storage types do not necessarily address every domain-specific distinction between uncertain occurrences, intentions, relationships and observations.

The semantic model should remain independent of any particular engine.

### A custom query language

A dedicated query language may eventually offer useful abstractions.

However, existing query systems already provide substantial filtering, aggregation and traversal capabilities.

A new textual query language should be introduced only when demonstrated requirements justify it.

## 13. Testing representational generality

The model should be evaluated against unrelated domains rather than repeatedly tested against variations of the same example.

Representative challenges include:

- A spacecraft transmitting observations received much later.
- A language evolving through several generations.
- A glacier retreating over a century.
- A person recovering from an injury.
- A software project developing multiple independent forks.
- An organization dividing into several entities.
- A scientific experiment whose methodology changes.
- A friendship whose significance continues beyond its period of shared experiences.
- A historical object whose origin is disputed.
- A migration pattern recurring irregularly.
- A planned expedition that is subsequently cancelled.

These scenarios test different combinations of identity, time, relationships, observations, uncertainty, space and provenance.

They do not establish requirements to implement every associated domain-specific capability.

A limitation should first be understood and documented before expanding the foundational model.

## 14. Design decision criteria

A proposed foundational abstraction should be evaluated by asking:

1. Does it solve a demonstrated problem?
2. Can an existing primitive already represent the information faithfully?
3. Can an established standard or library address the requirement?
4. Does it preserve meaningful distinctions?
5. Does it introduce unnecessary domain-specific assumptions?
6. Can it be independently implemented?
7. Can its behavior be tested?
8. Does it improve interoperability?
9. Does it impose disproportionate complexity?
10. Can it evolve without making existing information unintelligible?

Generality, novelty and architectural elegance are insufficient reasons on their own.

## 15. Evolution

pertempora should develop through practical implementations, independent review and reproducible tests.

The foundational model should change more slowly than its vocabulary.

New capabilities should emerge from demonstrated requirements rather than speculative completeness.

Experimental extensions may inform subsequent specification revisions without immediately becoming mandatory.

Where an existing open standard adequately addresses a requirement, the project should remain willing to adopt it or contribute improvements upstream.

The existence of this project should not depend on the assumption that every problem requires an original solution.

## 16. Foundational philosophy

*Founder reflection.*

- Identity is independent of state.
- State is independent of our knowledge of it.
- Changes in the world and changes in our knowledge of the world are distinct.
- Information can be incomplete, uncertain or disputed.
- Current state is derived from information within a specified context.
- The world does not need to be modeled before it can be described.
- The foundational machinery remains finite.
- The semantic vocabulary remains open-ended.

The world is not static.

Information about the world is not complete.

Our knowledge changes, and a change in our knowledge is not a change in the world.

Our interpretations differ.

Our intentions may never become reality.

No finite vocabulary can anticipate everything that may become meaningful.

pertempora should provide mechanisms capable of accommodating these conditions without unnecessarily prescribing their interpretation.

Its responsibility is to preserve context, not manufacture certainty.

Its responsibility is to enable representation, not impose meaning.

**A finite set of primitives. An open-ended vocabulary.**

pertempora represents information through time. Its foundation must be simple enough to describe what a child discovers and expressive enough to represent what an expert understands. It must accommodate changes in the world and changes in humanity's knowledge of the world. It does not attempt to understand everything; it represents what someone knows, without requiring them to know everything first.


