// Serves the conformance fixtures, inlined at bundle time, to the unchanged Node test files.
import time from '../../../../conformance/time.json';
import records from '../../../../conformance/records.json';
import applicability from '../../../../conformance/applicability.json';
import values from '../../../../conformance/values.json';
import assertions from '../../../../conformance/assertions.json';
import definitions from '../../../../conformance/definitions.json';
import interchange from '../../../../conformance/interchange.json';
const files = {
  'time.json': time, 'records.json': records, 'applicability.json': applicability, 'values.json': values,
  'assertions.json': assertions, 'definitions.json': definitions, 'interchange.json': interchange,
};
export function readFileSync(url) {
  const name = String(url).split('/').pop();
  if (!files[name]) throw new Error(`No inlined fixture ${name}`);
  return files[name];
}
