// The small part of node:assert/strict that our tests use.
const show = (value) => JSON.stringify(value) ?? String(value);
const fail = (actual, expected) => {
  throw new Error(`expected ${show(expected)} but got ${show(actual)}`);
};
export default {
  ok: (value) => value || fail(value, true),
  equal: (actual, expected) => Object.is(actual, expected) || fail(actual, expected),
  deepEqual: (actual, expected) => show(actual) === show(expected) || fail(actual, expected),
};
