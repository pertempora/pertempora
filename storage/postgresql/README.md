# PostgreSQL reference schema

This optional layout stores and indexes pertempora datasets in PostgreSQL. Read the [specification](../../SPEC.md) for record semantics and the [design rationale](../../DESIGN.md#81-separate-semantics-from-persistence) for the storage boundary.

## Store and read records

Apply [schema.sql](schema.sql) with `psql -X -v ON_ERROR_STOP=1 -f storage/postgresql/schema.sql` in a database where the `pertempora_reference` schema can be created.

| Table | Stored information |
|---|---|
| `datasets` | The dataset ID and portable envelope, including the specification version, required features, metadata, and additional envelope fields. |
| `records` | The complete JSONB payload for each record, its position in the exported array, and indexed projections for subject, kind, type, and scenario. |
| `type_definitions` | The complete definition payload and its position in the exported array. The key includes the dataset, type identifier, and version. |
| `record_references` | A derived index of subject, participant, lineage, provenance, related-record, and typed-value links. It includes an index for incoming links. |

Import from an evaluated portable dataset in one transaction. Store the envelope with the `records` and `typeDefinitions` arrays removed, then insert their elements with zero-based ordinals. Export by ordering each payload array by ordinal and adding both arrays back to the envelope. JSONB preserves the JSON values and arrays. Applications needing the original file bytes should retain the original file separately.

Statement triggers add, refresh, or remove reference index entries in the same transaction as their records. Write to the source tables so the triggers can maintain the index. A target can be external, missing, or stored later in the transaction. Use pertempora validation to report unresolved references and apply type and temporal constraints. Scope storage queries to datasets the caller is authorized to access.

To load the direct history of a subject:

```sql
SELECT payload
FROM pertempora_reference.subject_history('example-dataset', 'alice')
ORDER BY ordinal;
```

This returns the subject record, its observations, and records in which it participates. Before evaluating a question, follow relevant dependency links and include any competing assertions, versioned definitions, or series peers required by that question. For example, inherited time can require existence evidence about a referenced subject. The reference index covers the core locations described above. Application extension references can require additional indexing.

Keep original temporal positions in the JSONB payload. If measured workloads justify a time index, a derived `int8range` can narrow candidates. Use separate axes for calendar days, local milliseconds, and UTC milliseconds. Include unresolved candidates that may affect the result, then evaluate with pertempora. [PostgreSQL range indexes](https://www.postgresql.org/docs/current/rangetypes.html#RANGETYPES-INDEXING).

For routine writes, validate the affected dependencies and cross-record constraints in a transaction. The affected scope depends on the operation. A changed definition, correction, or succession may require wider checks. Use full validation when importing a complete dataset or when the affected scope cannot be determined safely.

## Run the benchmark

Use Node.js 22.18 or later, `psql`, and a disposable PostgreSQL database. The runner creates the schema and leaves its synthetic data there. It expects the schema name to be available.

```sh
npm ci
PGDATABASE=pertempora_bench node --max-old-space-size=4096 bench/postgresql/run.mjs 100000 300000
```

Use standard PostgreSQL connection environment variables. Set `PSQL` to a client executable or wrapper if `psql` is unavailable on the host. A wrapper for an isolated Docker container named `pertempora-pg` can contain:

```sh
#!/bin/sh
exec docker exec -i pertempora-pg psql -U postgres "$@"
```

The runner checks portable round-trip, nested reference indexing, transaction rollback, and deletion before measuring:

- **History read:** fetch a subject and its direct history, including client transfer and JSON decoding.
- **State update:** change one synthetic state, load the dependency scope used by this workload, validate it, and commit in a serializable transaction. This is a scoped check for the generated state series. An application preserving prior assertions can insert an attributed correction.
- **Full import:** validate the generated in-memory dataset, then encode, transfer, index, and commit it with batches of up to 50,000 rows using PostgreSQL `COPY` in one transaction. Input file reads and JSON parsing are outside the timed section.

History and update measurements report medians over up to twenty subjects. They include client/server communication and exclude timeline evaluation or rendering. The generated workload uses the same fixture generator as the [scale benchmark](../../bench/scale/generate.ts). It measures a local single-client workload.

## Example results

One local run with PostgreSQL 17.12 in Docker on Apple Silicon and Node.js 26.14 used the seed `20261208` and twenty subjects per size. The state update checked a median of 13–14 records.

| Records | History read median | Scoped update median | Full import | Validation within import |
|---:|---:|---:|---:|---:|
| 100,000 | 1.95 ms | 23.80 ms | 5.08 s | 0.47 s |
| 300,000 | 2.12 ms | 24.15 ms | 15.27 s | 1.48 s |
| 1,000,000 | 1.87 ms | 24.76 ms | 52.61 s | 5.40 s |

These timings describe this configuration and dataset mix. Compare additional workloads before choosing database capacity or latency targets.
