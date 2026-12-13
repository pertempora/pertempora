// Browser bundle size of the public API, with and without the Temporal implementation.
import { build } from 'esbuild';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const entry = fileURLToPath(new URL('../src/index.ts', import.meta.url));
const options = { entryPoints: [entry], bundle: true, write: false, minify: true, format: 'esm', platform: 'browser', target: 'es2022', logLevel: 'error' };
const measure = async (label, extra) => {
  const out = (await build({ ...options, ...extra })).outputFiles[0].contents;
  console.log(`${label.padEnd(34)} ${String(out.length).padStart(8)} B min  ${String(gzipSync(out, { level: 9 }).length).padStart(7)} B min+gz`);
};
await measure('pertempora (Temporal external)', { external: ['temporal-polyfill/implementation'] });
await measure('pertempora + temporal-polyfill', {});
