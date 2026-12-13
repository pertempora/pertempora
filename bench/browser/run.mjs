// Browser benchmark: client-side processing of a dataset shipped from a server.
// Datasets are generated and serialized in Node (as a server would), served to the page,
// then parsed, read, validated, prepared, navigated and rendered in each browser.
import { build } from 'esbuild';
import { chromium, webkit } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import os from 'node:os';
import { generate, definitions } from '../scale/generate.ts';
import { writeDataset } from '../../implementations/typescript/src/index.ts';

const bundle = (await build({
  entryPoints: [new URL('./entry.ts', import.meta.url).pathname], bundle: true, format: 'iife', write: false,
  platform: 'browser', target: 'es2022', ignoreAnnotations: true,
})).outputFiles[0].text;

const datasets = new Map();
const serve = (name, records) => {
  const text = writeDataset({ specificationVersion: '0.0.1', requiredFeatures: [], typeDefinitions: definitions, records, metadata: {} });
  datasets.set(name, text);
  return { bytes: text.length, gzipBytes: gzipSync(text).length };
};
const sizes = [1_000, 10_000, 100_000];
const files = {};
for (const n of sizes) files[n] = serve(`d${n}.json`, generate(n));
files.public = serve('public.json', generate(100_000, 7));
files.personal = serve('personal.json', generate(10_000, 11));

const targets = [
  { name: 'chromium', engine: chromium, throttle: 1 },
  { name: 'chromium (4× CPU slowdown, mobile proxy)', engine: chromium, throttle: 4 },
  { name: 'webkit', engine: webkit, throttle: 1 },
];
const results = [];
for (const target of targets) {
  const browser = await target.engine.launch();
  const page = await browser.newPage();
  await page.route('http://bench.local/**', route => {
    const name = route.request().url().split('/').pop();
    if (name === 'index.html') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><ul id="list"></ul>' });
    return route.fulfill({ contentType: 'application/json', body: datasets.get(name) });
  });
  await page.goto('http://bench.local/index.html');
  await page.addScriptTag({ content: bundle });
  if (target.throttle > 1) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: target.throttle });
  }
  const version = browser.version();
  for (const n of sizes) {
    const r = await page.evaluate(url => globalThis.bench.single(url), `http://bench.local/d${n}.json`);
    results.push({ browser: target.name, version, records: n, transfer: files[n], ...r });
    process.stderr.write(`${target.name} ${n}: read ${r.readDataset} ms, validate ${r.validation} ms, prepare ${r.preparation} ms, year p95 ${r.navigation.evaluate.p95}+${r.navigation.render.p95} ms\n`);
  }
  const overlay = await page.evaluate(([a, b]) => globalThis.bench.overlay(a, b), ['http://bench.local/personal.json', 'http://bench.local/public.json']);
  results.push({ browser: target.name, version, scenario: 'personal 10k + public 100k layer', transfer: { personal: files.personal, public: files.public }, ...overlay });
  process.stderr.write(`${target.name} overlay: year p95 personal ${overlay.personalOnly.evaluate.p95} ms, with layer ${overlay.withPublicLayer.evaluate.p95} ms\n`);
  await browser.close();
}
const environment = { date: new Date().toISOString(), cpu: os.cpus()[0]?.model, cores: os.cpus().length, memoryGB: +(os.totalmem() / 2 ** 30).toFixed(1), node: process.version,
  note: 'Served from memory through Playwright request interception: transfer time excludes the network; compressed sizes are reported for network estimates.' };
mkdirSync(new URL('../results/', import.meta.url), { recursive: true });
const out = new URL(`../results/browser-${environment.date.slice(0, 10)}.json`, import.meta.url);
writeFileSync(out, JSON.stringify({ environment, results }, null, 2) + '\n');
process.stderr.write(`wrote ${out.pathname}\n`);
