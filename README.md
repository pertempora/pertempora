# pertempora

<img src="assets/logo.svg" alt="" width="64" height="64">

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

**What you know about things over time, with the gaps left in.**

**pertempora** is a temporal information model. It defines four core kinds of records: entities, relationships, occurrences, and observations. It also represents sources such as documents, photographs, recollections, devices, and datasets. Entities identify subjects; relationships connect participants; occurrences describe what happens or is contemplated; observations describe information about a subject. Types define what records mean; their time, provenance, and assertion basis show when they apply, where they came from, and how they are asserted.

- **Represent uncertain time.** Give relationships, occurrences, and observations exact, approximate, or unknown times. Represent an entity’s existence through observations.
- **Query what held and what was known.** Ask what held at a date or during a period, and what was on record before a correction. Answers can be **definite**, **possible**, **impossible**, or **indeterminate**.
- **Define your own record types.** Exchange records with their definitions, sources, and uncertainty in portable JSON.

Date formats represent temporal values. **pertempora** models the records those values belong to, how the records connect, and how claims about them can be queried over time.

## A residence with an uncertain start

A record says a residence began sometime between 1900 and 1910 and gives it an explicitly open end. Ask whether the recorded period covers each year.

| Year | Answer |
|---|---|
| 1890 | Impossible. The residence had yet to begin. |
| 1905 | Possible. It might already have begun. |
| 1950 | Definite. Every allowed start comes before 1950 and the recorded period has no end constraint. |

Browse the [reference examples](examples/README.md) for more domains. Open their portable JSON datasets in the [viewer](https://github.com/pertempora/viewer), or run this query with the [TypeScript implementation](implementations/typescript/README.md).

## Why it exists

A date can carry only part of what a source tells you. A membership might be confirmed through the end of 2026, with no known ending date. Two sources might disagree about when it began. A later correction can change what you know today while the original claim still matters to anyone asking what was on record last year. pertempora keeps that context with the records.

The project grew out of work on timelines where records had different levels of precision and changed as new information arrived. That led to an implementation-independent specification, a TypeScript reference implementation, and a conformance suite that other implementations can run. The [design rationale](DESIGN.md) explains these choices and [credits the prior work](DESIGN.md#11-relationship-to-existing-work) pertempora builds on.

## Documentation

- [Specification](SPEC.md) for the record model and temporal semantics
- [Design rationale](DESIGN.md) for design decisions and prior work
- [Conformance suite](conformance/) for testing an independent implementation
- [Future work](future/) for topics outside the current specification
- [TypeScript guide](implementations/typescript/GUIDE.md) for API examples, supported operations, and EDTF conversion
- [PostgreSQL reference schema](storage/postgresql/README.md) for optional persistence and database benchmarks

## Development and contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. Build, test, and packaging commands are in the [TypeScript implementation README](implementations/typescript/README.md#development).

The fixture files are the normative artifacts, maintained by hand: one file per topic in `conformance/`, each case with a stable ID and the section of SPEC.md it tests (SPEC §18). Another implementation can run them by mapping each `operation` to its own API, as `implementations/typescript/test/conformance.test.ts` does.

## Support

For questions, bugs, or gaps in the specification, [open an issue](https://github.com/pertempora/pertempora/issues). Include a small dataset or example query when it helps explain the behavior.

## License

See [LICENSE](LICENSE) and [NOTICE](NOTICE) for pertempora’s Apache License 2.0 terms and notices. Third-party materials retain their own license terms and notices.

See [CONTRIBUTING.md](CONTRIBUTING.md) for contribution terms.
