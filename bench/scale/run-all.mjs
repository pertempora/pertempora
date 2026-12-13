// Runs the scale benchmark at each size in a separate, memory- and time-limited process,
// and writes machine-readable results with the hardware and runtime configuration.
// Usage: node bench/scale/run-all.mjs [sizes...]   (default: 1000 10000 100000 1000000 10000000)
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';

const sizes = process.argv.slice(2).map(Number).filter(Boolean);
const plan = sizes.length ? sizes : [1_000, 10_000, 100_000, 1_000_000, 10_000_000];
const limits = n => ({ heapMB: n >= 10_000_000 ? 24_576 : n >= 1_000_000 ? 12_288 : 4_096, timeoutMs: n >= 10_000_000 ? 60 * 60_000 : n >= 1_000_000 ? 30 * 60_000 : 10 * 60_000 });

const environment = {
  date: new Date().toISOString(), platform: `${os.platform()} ${os.release()}`, arch: os.arch(),
  cpu: os.cpus()[0]?.model, cores: os.cpus().length, memoryGB: +(os.totalmem() / 2 ** 30).toFixed(1), node: process.version,
  temporal: 'temporal-polyfill (implementation entry, no global)',
};

function runOne(n) {
  const { heapMB, timeoutMs } = limits(n);
  return new Promise(resolve => {
    const started = Date.now();
    const child = spawn(process.execPath, [`--max-old-space-size=${heapMB}`, '--expose-gc', '--experimental-strip-types', '--disable-warning=ExperimentalWarning', new URL('./run.ts', import.meta.url).pathname, String(n)]);
    let out = '', err = '';
    child.stdout.on('data', d => out += d);
    child.stderr.on('data', d => err += d);
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.on('exit', (code, signal) => {
      clearTimeout(timer);
      const wallMs = Date.now() - started;
      const base = { records: n, limits: { heapMB, timeoutMs }, wallMs };
      if (code === 0) {
        try { return resolve({ status: 'complete', ...base, ...JSON.parse(out) }); } catch { /* fall through */ }
      }
      resolve({ status: 'incomplete', ...base, exit: code, signal, reason: signal === 'SIGKILL' ? `stopped at the ${timeoutMs / 60000}-minute limit` : (err.match(/(FATAL ERROR[^\n]*|RangeError[^\n]*|Error[^\n]*)/)?.[0] ?? `exit ${code}`), stderrTail: err.slice(-600) });
    });
  });
}

const results = [];
for (const n of plan) {
  process.stderr.write(`running ${n.toLocaleString()} records… `);
  const r = await runOne(n);
  process.stderr.write(`${r.status} in ${(r.wallMs / 1000).toFixed(1)} s${r.status === 'incomplete' ? ` (${r.reason})` : ''}\n`);
  results.push(r);
}
mkdirSync(new URL('../results/', import.meta.url), { recursive: true });
const file = new URL(`../results/scale-${environment.date.slice(0, 10)}.json`, import.meta.url);
writeFileSync(file, JSON.stringify({ environment, results }, null, 2) + '\n');
process.stderr.write(`wrote ${file.pathname}\n`);
