# pertempora for TypeScript

The TypeScript reference implementation of the [pertempora specification](https://github.com/pertempora/pertempora/blob/main/SPEC.md) lets you record uncertain dates, query what held or was known at a given time, and define your own record types. The npm package uses ESM and targets Node.js, browsers, and WebViews.

## Getting started

```sh
npm install pertempora
```

Which dates fall inside a residence that began sometime between 1900 and 1910?

```ts
import { between, bounded, calendar, contains, interval, unbounded } from 'pertempora';

// Residence began sometime between 1900 and 1910 and has an open end.
const residence = interval(bounded(between('1900', '1910')), unbounded);

contains(residence, calendar('1890')); // 'impossible'
contains(residence, calendar('1905')); // 'possible'
contains(residence, calendar('1950')); // 'definite'
```

See the [TypeScript guide](GUIDE.md) for the API and [defining your own types](GUIDE.md#define-and-track-your-own-thing). The [reference examples](https://github.com/pertempora/pertempora/tree/main/examples) include portable JSON you can open in the [viewer](https://github.com/pertempora/viewer).

## Development

Use Node.js 22.18 or later. Run these commands from the repository root.

```sh
npm ci
npm test           # conformance fixtures + unit tests (node --test, type stripping)
npm run typecheck
npm run build      # implementations/typescript/dist/ (ESM + .d.ts)
npm run test:browsers          # conformance and core unit tests in Chromium, WebKit and Firefox (npx playwright install first)
npm run test:browsers:native   # repeat with each browser's native Temporal
npm run size                   # browser bundle size with and without the Temporal implementation
npm run bench                  # workload benchmark
npm pack --workspace=pertempora # package the TypeScript implementation and canonical documents
```

For development against a local checkout, install its workspace dependencies and build pertempora first. Then run this from a sibling checkout:

```sh
npm install ../pertempora/implementations/typescript
```

## License

[Apache License 2.0](https://github.com/pertempora/pertempora/blob/main/LICENSE). See the [project README](https://github.com/pertempora/pertempora#readme) for the specification, examples, and contribution links.
