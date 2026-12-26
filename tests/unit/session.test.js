import assert from "node:assert/strict";
import test from "node:test";
import * as s from "../../extension/lib/session.js";

const MIN = 60_000;
const start = (extra) => s.startSession({ id: "a", goal: "Biology", minutes: 50, now: 0, ...extra });

/** Moves through time in one-minute steps, the way the real alarm does. */
function run(session, from, to) {
  for (let now = from + MIN; now <= to; now += MIN) session = s.advance(session, now);
  return session;
}

test("time counts up only to the planned length", () => {
  const session = run(start(), 0, 60 * MIN);
  assert.equal(s.focusedMs(session, 60 * MIN), 50 * MIN);
  assert.equal(s.isFinished(session, 60 * MIN), true);
  assert.equal(s.isFinished(session, 49 * MIN), false);
});

test("25 focused minutes earn a 5 minute break", () => {
  const session = run(start(), 0, 25 * MIN);
  assert.equal(s.breakAvailableMs(session, 24 * MIN), 0);
  assert.equal(s.breakAvailableMs(session, 25 * MIN), 5 * MIN);
});

test("a break can't start without earned time", () => {
  const session = start();
  assert.equal(s.startBreak(session, 10 * MIN), session);
});

test("break time doesn't count as focus, and unused break time is kept", () => {
  let session = s.startBreak(run(start(), 0, 30 * MIN), 30 * MIN);
  assert.equal(session.status, "break");
  assert.equal(s.focusedMs(session, 32 * MIN), 30 * MIN);
  session = s.endBreak(session, 32 * MIN);
  assert.equal(s.focusedMs(session, 33 * MIN), 31 * MIN);
  assert.equal(s.breakAvailableMs(session, 33 * MIN), 3 * MIN);
});

test("a break ends by itself on time, even if noticed late", () => {
  const onBreak = s.startBreak(run(start(), 0, 25 * MIN), 25 * MIN);
  const session = s.advance(onBreak, 31 * MIN);
  assert.equal(session.status, "focusing");
  assert.equal(session.breakUsedMs, 5 * MIN);
  assert.equal(s.focusedMs(session, 31 * MIN), 26 * MIN);
});

test("time asleep isn't counted as focus", () => {
  const session = s.advance(run(start(), 0, 10 * MIN), 130 * MIN);
  assert.equal(s.focusedMs(session, 130 * MIN), 10 * MIN);
  assert.equal(s.isFinished(session, 130 * MIN), false);
});

test("sleeping through the end of a break counts neither break nor sleep", () => {
  const onBreak = s.startBreak(run(start(), 0, 25 * MIN), 25 * MIN);
  const session = s.advance(onBreak, 200 * MIN);
  assert.equal(s.focusedMs(session, 200 * MIN), 25 * MIN);
});

test("saved break time carries over but is capped", () => {
  assert.equal(s.breakAvailableMs(start({ bankMs: 4 * MIN }), 0), 4 * MIN);
  const summary = s.summarize(start({ bankMs: 60 * MIN }), 0);
  assert.equal(summary.leftoverBreakMs, 15 * MIN);
});

test("the next event is the end of the break or the session", () => {
  const session = run(start(), 0, 30 * MIN);
  assert.equal(s.nextEventAt(session, 30 * MIN), 50 * MIN);
  assert.equal(s.nextEventAt(s.startBreak(session, 30 * MIN), 30 * MIN), 35 * MIN);
});

test("redirects count as one block", () => {
  let session = s.addBlock(start(), "a.com", 1000);
  session = s.addBlock(session, "a.com", 1500);
  assert.equal(session.blocks.length, 1);
  session = s.addBlock(session, "b.com", 1600);
  assert.equal(s.addBlock(session, "a.com", 9000).blocks.length, 3);
});
