import assert from "node:assert/strict";
import test from "node:test";
import * as p from "../../extension/lib/pet.js";
import { petSvg } from "../../extension/lib/petArt.js";

const HOUR = 3_600_000;
const done = { focusedMs: 25 * 60_000, completed: true };
const quit = { focusedMs: 10 * 60_000, completed: false };

test("levels need more XP each time", () => {
  assert.deepEqual([0, 49, 50, 149, 150, 300].map(p.levelOf), [1, 1, 2, 2, 3, 4]);
  assert.equal(p.levelProgress(100), 0.5);
});

test("finishing earns more than quitting, and quitting never removes XP", () => {
  const pet = { ...p.newPet(0), xp: 40 };
  assert.equal(p.applySession(pet, done, 0).xp, 75);
  assert.equal(p.applySession(pet, quit, 0).xp, 50);
  assert.ok(p.applySession(pet, done, 0).energy > pet.energy);
  assert.ok(p.applySession(pet, quit, 0).energy < pet.energy);
});

test("the pet gets tired but never runs out of energy", () => {
  const pet = p.newPet(0);
  assert.equal(p.energyNow(pet, 10 * HOUR), 55);
  assert.equal(p.energyNow(pet, 10_000 * HOUR), 10);
  assert.equal(p.moodOf({ session: null, pet, now: 10_000 * HOUR }), "sleepy");
});

test("looks unlock by level", () => {
  assert.deepEqual(p.unlockedLooks(0).map((l) => l.id), ["none"]);
  assert.deepEqual(p.unlockedLooks(300).map((l) => l.id), ["none", "scarf", "halo"]);
});

test("mood follows the session", () => {
  const pet = p.newPet(0);
  const session = { status: "focusing", blocks: [{ at: 1000 }] };
  assert.equal(p.moodOf({ session, pet, now: 2000 }), "worried");
  assert.equal(p.moodOf({ session, pet, now: 60_000 }), "focused");
  assert.equal(p.moodOf({ session: { ...session, status: "break" }, pet, now: 0 }), "sleeping");
  assert.equal(p.moodOf({ session: null, lastResult: { at: 0, completed: true }, pet, now: 1 }), "happy");
  assert.equal(p.moodOf({ session: null, lastResult: { at: 0, completed: false }, pet, now: 1 }), "sad");
});

test("every mood and look can be drawn", () => {
  for (const mood of ["focused", "content", "worried", "happy", "sad", "sleepy", "sleeping"]) {
    for (const { id } of p.LOOKS) assert.ok(!petSvg({ mood, look: id }).includes("undefined"));
  }
});
