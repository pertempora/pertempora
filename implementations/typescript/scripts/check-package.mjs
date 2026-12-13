import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const [archive] = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const files = new Set(archive.files.map(file => file.path));

assert.equal(archive.name, pkg.name);
assert.equal(archive.version, pkg.version);
assert.equal(pkg.private, undefined);
for (const path of [
  'DESIGN.md', 'GUIDE.md', 'LICENSE', 'NOTICE', 'README.md', 'SPEC.md', 'package.json', 'src/index.ts', 'assets/logo.svg',
  pkg.main.replace(/^\.\//, ''), pkg.types.replace(/^\.\//, ''),
  ...readdirSync(new URL('../../../conformance/', import.meta.url)).filter(file => file.endsWith('.json'))
    .map(file => `conformance/${file}`),
]) {
  assert.ok(files.has(path), `The npm tarball is missing ${path}`);
}
for (const path of files) {
  assert.ok(/^(?:dist\/|src\/|conformance\/|(?:DESIGN|GUIDE|README|SPEC)\.md$|LICENSE$|NOTICE$|package\.json$|assets\/logo\.svg$)/.test(path),
    `Unexpected file in the npm tarball: ${path}`);
}
console.log(`Verified ${archive.name}@${archive.version} (${files.size} files)`);
