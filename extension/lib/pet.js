// The pet's growth and feelings. It gets sleepy or sad, but it never dies.

import { XP_FOR_FINISHING, XP_PER_MINUTE } from "./config.js";

const HOUR = 3_600_000;
const ENERGY_LOST_PER_HOUR = 1.5;
const LOWEST_ENERGY = 10;

/** To add a look: add a row here and draw it in petArt.js. */
export const LOOKS = [
  { id: "none", name: "Just me", level: 1 },
  { id: "scarf", name: "Teal scarf", level: 2 },
  { id: "halo", name: "Gold halo", level: 4 },
  { id: "wings", name: "Tiny wings", level: 6 },
  { id: "crown", name: "Royal crown", level: 9 },
];

export const newPet = (now) => ({ xp: 0, energy: 70, energyAt: now, look: "none" });

/** Level 2 needs 50 XP, level 3 needs 100 more, level 4 needs 150 more, and so on. */
export const xpForLevel = (level) => 25 * level * (level - 1);

export function levelOf(xp) {
  let level = 1;
  while (xp >= xpForLevel(level + 1)) level += 1;
  return level;
}

export function levelProgress(xp) {
  const level = levelOf(xp);
  const from = xpForLevel(level);
  return (xp - from) / (xpForLevel(level + 1) - from);
}

export const unlockedLooks = (xp) => LOOKS.filter((look) => look.level <= levelOf(xp));

export function energyNow(pet, now) {
  const lost = (Math.max(0, now - pet.energyAt) / HOUR) * ENERGY_LOST_PER_HOUR;
  return Math.max(LOWEST_ENERGY, Math.round(pet.energy - lost));
}

export function rewardFor(summary) {
  const xp = Math.floor(summary.focusedMs / 60_000) * XP_PER_MINUTE;
  return summary.completed ? xp + XP_FOR_FINISHING : xp;
}

/** Quitting costs a little energy, but XP already earned is never taken away. */
export function applySession(pet, summary, now) {
  const minutes = summary.focusedMs / 60_000;
  const change = summary.completed ? Math.max(5, minutes / 2) : -8;
  const energy = Math.max(LOWEST_ENERGY, Math.min(100, energyNow(pet, now) + change));
  return { ...pet, xp: pet.xp + rewardFor(summary), energy, energyAt: now };
}

export function moodOf({ session, pet, lastResult, now }) {
  if (session?.status === "break") return "sleeping";
  if (session) {
    const lastBlock = session.blocks.at(-1);
    return lastBlock && now - lastBlock.at < 30_000 ? "worried" : "focused";
  }
  if (lastResult && now - lastResult.at < 10 * 60_000) return lastResult.completed ? "happy" : "sad";
  return energyNow(pet, now) < 35 ? "sleepy" : "content";
}

const LINES = {
  focused: "is focusing with you",
  worried: "got worried by that page",
  sleeping: "is napping on your break",
  happy: "is so proud of you",
  sad: "missed the finish line. Next time!",
  sleepy: "is sleepy and wants a session",
  content: "is ready when you are",
};
export const petLine = (name, mood) => `${name} ${LINES[mood]}`;
