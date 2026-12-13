// Minimal node:assert/strict stand-in covering the assertions the suites use.
function fail(message) { throw new Error(message); }
function deep(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every(k => Object.hasOwn(b, k) && deep(a[k], b[k]));
}
const show = v => { try { return JSON.stringify(v); } catch { return String(v); } };
const assert = {
  equal(a, b, m) { if (!Object.is(a, b)) fail(`${m ?? ''} expected ${show(b)} got ${show(a)}`); },
  deepEqual(a, b, m) { if (!deep(a, b)) fail(`${m ?? ''} expected ${show(b)} got ${show(a)}`); },
  ok(v, m) { if (!v) fail(m ?? 'not ok'); },
  throws(fn, expected) {
    try { fn(); } catch (e) {
      if (expected instanceof RegExp && !expected.test(e.message)) fail(`error ${e.message} does not match ${expected}`);
      if (typeof expected === 'function' && !(e instanceof expected)) fail(`error is not ${expected.name}`);
      return;
    }
    fail('expected an error');
  },
};
export default assert;
