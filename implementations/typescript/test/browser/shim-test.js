// Minimal node:test stand-in: collects tests for the browser runner.
export const tests = [];
export function test(name, fn) { tests.push({ name, fn }); }
