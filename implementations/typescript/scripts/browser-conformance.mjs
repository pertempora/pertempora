// Runs the full Node test suite, unchanged, in Chromium, WebKit and Firefox.
//   node scripts/browser-conformance.mjs            # shipped implementation (temporal-polyfill)
//   node scripts/browser-conformance.mjs --native   # each browser's native Temporal (evaluation only)
// Requires: npx playwright install chromium webkit firefox
import { build } from 'esbuild';
import { chromium, webkit, firefox } from 'playwright';
import { fileURLToPath } from 'node:url';

const native = process.argv.includes('--native');
const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const result = await build({
  entryPoints: [here('../test/browser/entry.js')],
  bundle: true, write: false, format: 'iife', platform: 'browser', target: 'es2022', logLevel: 'error',
  ignoreAnnotations: true, // the library declares sideEffects: false; the test files are side effects
  loader: { '.json': 'text' },
  define: { 'import.meta.url': '"http://localhost/test/conformance.test.js"' },
  alias: {
    'node:test': here('../test/browser/shim-test.js'),
    'node:assert/strict': here('../test/browser/shim-assert.js'),
    'node:fs': here('../test/browser/shim-fs.js'),
    ...(native && { 'temporal-polyfill/implementation': here('../test/browser/shim-native.js') }),
  },
});
const bundle = result.outputFiles[0].text;
let failures = 0;
for (const [name, engine] of [['chromium', chromium], ['webkit', webkit], ['firefox', firefox]]) {
  const browser = await engine.launch();
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('about:blank');
  const available = await page.evaluate(() => typeof globalThis.Temporal);
  if (native && available !== 'object') {
    console.log(`${name.padEnd(9)} skipped: no native Temporal`);
    await browser.close();
    continue;
  }
  await page.addScriptTag({ content: bundle });
  const results = (await page.evaluate(() => globalThis.__run())) ?? [];
  const version = await page.evaluate(() => navigator.userAgent.match(/(Chrome|Firefox|Version)\/[\d.]+/)?.[0] ?? navigator.userAgent);
  const failed = results.filter((r) => !r.ok);
  failures += failed.length + errors.length;
  console.log(`${name.padEnd(9)} ${version.padEnd(22)} ${native ? 'native' : 'polyfill'}  ${results.length - failed.length}/${results.length} passed`);
  for (const f of failed) console.log(`  ✖ ${f.name}: ${f.error}`);
  for (const e of errors) console.log(`  page error: ${e}`);
  await browser.close();
}
process.exit(failures ? 1 : 0);
