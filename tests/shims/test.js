// The small part of node:test that our tests use.
export const results = [];
export default function test(name, run) {
  try {
    run();
    results.push({ name });
  } catch (error) {
    results.push({ name, error: String(error) });
  }
}
