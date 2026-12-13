// Use a disposable PostgreSQL database. See storage/postgresql/README.md.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { readDataset, validateDataset } from '../../implementations/typescript/src/index.ts';
import { definitions, generate } from '../scale/generate.ts';

const schema = 'pertempora_reference';
const sizes = process.argv.slice(2).map(Number);
if (sizes.some(size => !Number.isInteger(size) || size < 100)) {
  throw new Error('Pass dataset sizes as integers of at least 100 records');
}

const child = spawn(process.env.PSQL || 'psql', ['-X', '-qAt', '-v', 'ON_ERROR_STOP=1']);
child.stderr.pipe(process.stderr);
let pending;
let failed;
function connectionFailed(error) {
  failed = error;
  pending?.reject(error);
}
child.on('error', connectionFailed);
child.stdin.on('error', connectionFailed);
const closed = once(child, 'close');
closed.catch(() => {}); // A missing psql is reported by the pending command.
child.on('close', code => connectionFailed(new Error(`psql exited with status ${code}`)));
const marker = '__pertempora_end_of_command__';
createInterface({ input: child.stdout }).on('line', line => {
  if (!pending) return;
  if (line === marker) {
    const { resolve, rows } = pending;
    pending = undefined;
    resolve(rows);
  } else {
    pending.rows.push(line);
  }
});

async function sql(statement, input = []) {
  if (failed) throw failed;
  assert.equal(pending, undefined, 'Run SQL commands sequentially');
  const result = new Promise((resolve, reject) => { pending = { resolve, reject, rows: [] }; });
  const write = async () => {
    if (!child.stdin.write(statement + '\n')) await once(child.stdin, 'drain');
    for (const part of input) {
      if (!child.stdin.write(part)) await once(child.stdin, 'drain');
    }
    child.stdin.write(`\\echo ${marker}\n`);
  };
  const [, rows] = await Promise.all([write(), result]);
  return rows;
}

const literal = text => "'" + text.replaceAll("'", "''") + "'";
const csv = value => '"' + value.replaceAll('"', '""') + '"';
const ms = value => Number(value.toFixed(2));

async function copy(table, datasetId, records) {
  const batchSize = 50_000;
  const prefix = csv(datasetId);
  function* rows(start, end) {
    let chunk = '';
    for (let i = start; i < end; i++) {
      chunk += `${prefix},${i},${csv(JSON.stringify(records[i]))}\n`;
      if ((i - start + 1) % 512 === 0) {
        yield chunk;
        chunk = '';
      }
    }
    if (chunk) yield chunk;
    yield '\\.\n';
  }
  // Bound the trigger's transition table while keeping the import in one transaction.
  for (let start = 0; start < records.length; start += batchSize) {
    const end = Math.min(start + batchSize, records.length);
    await sql(`COPY ${schema}.${table} (dataset_id, ordinal, payload) FROM STDIN WITH (FORMAT csv);`, rows(start, end));
  }
}

async function importDataset(datasetId, dataset) {
  const start = performance.now();
  const validation = validateDataset(dataset);
  assert.ok(validation.valid && validation.complete, JSON.stringify(validation.diagnostics.slice(0, 5)));
  const validated = performance.now();
  const { records, typeDefinitions, ...envelope } = dataset;
  await sql('BEGIN;');
  await sql(`INSERT INTO ${schema}.datasets (dataset_id, envelope)
    VALUES (${literal(datasetId)}, ${literal(JSON.stringify(envelope))}::jsonb);`);
  await copy('type_definitions', datasetId, typeDefinitions);
  await copy('records', datasetId, records);
  await sql('COMMIT;');
  const committed = performance.now();
  return {
    validationMs: ms(validated - start),
    copyAndCommitMs: ms(committed - validated),
    totalMs: ms(committed - start),
    diagnostics: validation.diagnostics.length,
  };
}

async function history(datasetId, subjectId) {
  return (await sql(`SELECT payload FROM ${schema}.subject_history(${literal(datasetId)}, ${literal(subjectId)})
    ORDER BY ordinal;`)).map(row => JSON.parse(row));
}

// This benchmark uses the generated subject-local state series. Follow all outbound
// links plus inbound existence, classification and own-assertion records for support.
async function validationScope(datasetId, subjectId) {
  const id = literal(datasetId);
  return (await sql(`
    WITH RECURSIVE needed(record_id) AS (
        SELECT record_id FROM ${schema}.subject_history(${id}, ${literal(subjectId)})
        UNION
        SELECT dependency.record_id FROM needed
        CROSS JOIN LATERAL (
            SELECT ref.to_id AS record_id FROM ${schema}.record_references AS ref
                WHERE ref.dataset_id = ${id} AND ref.from_id = needed.record_id
            UNION ALL
            SELECT ref.from_id FROM ${schema}.record_references AS ref
                JOIN ${schema}.records AS source
                    ON (source.dataset_id, source.record_id) = (ref.dataset_id, ref.from_id)
                WHERE ref.dataset_id = ${id} AND ref.to_id = needed.record_id
                    AND ((ref.kind = 'lineage' AND ref.qualifier IN ('corrects', 'restates'))
                        OR (ref.kind = 'subject'
                            AND source.type_id IN ('core.entity.existence', 'core.classification', 'core.withdrawal')))
        ) AS dependency
    )
    SELECT r.payload FROM needed
    JOIN ${schema}.records AS r ON r.dataset_id = ${id} AND r.record_id = needed.record_id
    ORDER BY r.ordinal;`)).map(row => JSON.parse(row));
}

async function updateState(datasetId, record, dataset) {
  const affected = record.subjectId;
  const changed = {
    ...record,
    value: { kind: 'category', value: record.value.value === 'good' ? 'fair' : 'good' },
  };
  const start = performance.now();
  await sql('BEGIN ISOLATION LEVEL SERIALIZABLE;');
  const updated = await sql(`UPDATE ${schema}.records SET payload = ${literal(JSON.stringify(changed))}::jsonb
    WHERE dataset_id = ${literal(datasetId)} AND record_id = ${literal(record.id)} RETURNING record_id;`);
  assert.deepEqual(updated, [record.id]);
  const records = await validationScope(datasetId, affected);
  assert.deepEqual(records.find(candidate => candidate.id === record.id), changed);
  const result = validateDataset({ ...dataset, records });
  if (!result.valid || !result.complete) {
    await sql('ROLLBACK;');
    throw new Error(`Update produced an invalid or incomplete scope: ${JSON.stringify(result.diagnostics.slice(0, 5))}`);
  }
  await sql('COMMIT;');
  return { elapsedMs: ms(performance.now() - start), checkedRecords: records.length };
}

async function smoke() {
  const id = 'smoke';
  const raw = readFileSync(new URL('../../examples/blockchain/dataset.json', import.meta.url), 'utf8');
  const { dataset, evaluable } = readDataset(raw);
  assert.ok(dataset && evaluable);
  await importDataset(id, dataset);
  const [snapshot] = await sql(`SELECT d.envelope || jsonb_build_object(
    'records', COALESCE((SELECT jsonb_agg(payload ORDER BY ordinal) FROM ${schema}.records WHERE dataset_id = d.dataset_id), '[]'),
    'typeDefinitions', COALESCE((SELECT jsonb_agg(payload ORDER BY ordinal) FROM ${schema}.type_definitions WHERE dataset_id = d.dataset_id), '[]')
  ) FROM ${schema}.datasets AS d WHERE d.dataset_id = 'smoke';`);
  assert.deepEqual(JSON.parse(snapshot), dataset);
  const [nestedReferences] = await sql(`SELECT count(*) FROM ${schema}.record_references
    WHERE dataset_id = 'smoke' AND kind = 'value';`);
  assert.ok(Number(nestedReferences) > 0, 'Structured reference values should be indexed');
  const observation = dataset.records.find(record => record.kind === 'observation');
  const original = await history(id, observation.subjectId);
  assert.ok(original.some(record => record.id === observation.id));
  const changed = { ...observation, subjectId: 'external-target' };
  await sql(`BEGIN;
    UPDATE ${schema}.records SET payload = ${literal(JSON.stringify(changed))}::jsonb
    WHERE dataset_id = 'smoke' AND record_id = ${literal(observation.id)};`);
  assert.ok(!(await history(id, observation.subjectId)).some(record => record.id === observation.id));
  assert.ok((await history(id, changed.subjectId)).some(record => record.id === observation.id));
  assert.deepEqual(await sql(`SELECT to_id FROM ${schema}.record_references
    WHERE dataset_id = 'smoke' AND from_id = ${literal(observation.id)} AND kind = 'subject';`), [changed.subjectId]);
  await sql('ROLLBACK;');
  assert.deepEqual(await history(id, observation.subjectId), original);
  await sql(`BEGIN;
    TRUNCATE ${schema}.records;`);
  assert.deepEqual(await sql(`SELECT count(*) FROM ${schema}.record_references;`), ['0']);
  await sql('ROLLBACK;');
  await sql(`DELETE FROM ${schema}.datasets WHERE dataset_id = 'smoke';`);
  assert.deepEqual(await sql(`SELECT count(*) FROM ${schema}.record_references;`), ['0']);
  console.log(JSON.stringify({ smoke: 'round trip, nested references, history, rollback, and deletion passed' }));
}

try {
  await sql('SET standard_conforming_strings = on;');
  const [postgres] = await sql('SHOW server_version;');
  await sql(readFileSync(new URL('../../storage/postgresql/schema.sql', import.meta.url), 'utf8'));
  console.log(JSON.stringify({ postgres, seed: 20261208 }));
  await smoke();
  for (const count of sizes.length ? sizes : [100_000]) {
    const records = generate(count, 20261208);
    const dataset = { specificationVersion: '0.0.1', requiredFeatures: [], metadata: {}, typeDefinitions: definitions, records };
    const datasetId = `scale-${count}`;
    const importing = await importDataset(datasetId, dataset);
    await sql(`ANALYZE ${schema}.records; ANALYZE ${schema}.record_references;`);
    const states = records.filter(record => record.kind === 'observation' && record.type.id === 'bench.condition');
    const claimed = new Set();
    const subjects = states.filter(state => {
      if (claimed.has(state.subjectId)) return false;
      claimed.add(state.subjectId);
      return true;
    });
    const reads = [];
    const updates = [];
    const samples = Math.min(20, subjects.length);
    for (let i = 0; i < samples; i++) {
      const record = subjects[Math.floor(subjects.length * i / samples)];
      const start = performance.now();
      const rows = await history(datasetId, record.subjectId);
      reads.push(performance.now() - start);
      assert.ok(rows.some(row => row.id === record.id));
      updates.push(await updateState(datasetId, record, dataset));
    }
    const median = values => ms([...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]);
    console.log(JSON.stringify({
      records: count, samples, importing,
      historyMedianMs: median(reads),
      updateMedianMs: median(updates.map(update => update.elapsedMs)),
      checkedRecordsMedian: median(updates.map(update => update.checkedRecords)),
    }));
  }
  child.stdin.end();
  const [status] = await closed;
  if (status !== 0) throw new Error(`psql exited with status ${status}`);
} catch (error) {
  child.kill();
  throw error;
}
