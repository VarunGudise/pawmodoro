// The focus timer. Pure functions that take a session and the time and return a new session.
//
// Nothing counts down. Every value is worked out from saved timestamps, so the timer stays right
// even though Chrome stops extension code after about 30 seconds of quiet.

import {
  AWAY_GAP_MS,
  BREAK_REWARD_MS,
  FOCUS_PER_BREAK_MS,
  MAX_BREAK_BANK_MS,
} from "./config.js";

export function startSession({ id, goal, minutes, bankMs = 0, now }) {
  return {
    id,
    goal,
    plannedMs: minutes * 60_000,
    status: "focusing", // "focusing" | "break"
    startedAt: now,
    lastSeenAt: now,
    awayMs: 0,
    bankMs, // break time carried over from earlier sessions
    breakUsedMs: 0,
    breakStartedAt: null,
    breakEndsAt: null,
    blocks: [], // { at, domain }
    overrides: [], // { domain, title }; a null title covers the whole site
  };
}

export function focusedMs(session, now) {
  const until = session.status === "break" ? session.breakStartedAt : now;
  const total = until - session.startedAt - session.awayMs - session.breakUsedMs;
  return Math.max(0, Math.min(session.plannedMs, total));
}

export const remainingMs = (session, now) => session.plannedMs - focusedMs(session, now);
export const isFinished = (session, now) => remainingMs(session, now) <= 0;

export function breakAvailableMs(session, now) {
  const earned = Math.floor(focusedMs(session, now) / FOCUS_PER_BREAK_MS) * BREAK_REWARD_MS;
  const current = session.status === "break" ? now - session.breakStartedAt : 0;
  return Math.max(0, session.bankMs + earned - session.breakUsedMs - current);
}

/** Catches the session up to `now`: ends a break that ran out and removes time asleep. */
export function advance(session, now) {
  let next = session;
  if (next.status === "break" && now >= next.breakEndsAt) next = endBreak(next, next.breakEndsAt);
  const gap = now - next.lastSeenAt;
  if (next.status === "focusing" && gap > AWAY_GAP_MS) {
    next = { ...next, awayMs: next.awayMs + gap };
  }
  return { ...next, lastSeenAt: now };
}

export function startBreak(session, now) {
  const available = Math.min(breakAvailableMs(session, now), BREAK_REWARD_MS);
  if (session.status !== "focusing" || available <= 0) return session;
  return { ...session, status: "break", breakStartedAt: now, breakEndsAt: now + available };
}

export function endBreak(session, now) {
  if (session.status !== "break") return session;
  return {
    ...session,
    status: "focusing",
    breakUsedMs: session.breakUsedMs + (now - session.breakStartedAt),
    breakStartedAt: null,
    breakEndsAt: null,
    lastSeenAt: now,
  };
}

/** When the timer next needs attention: the end of the break or of the session. */
export function nextEventAt(session, now) {
  return session.status === "break" ? session.breakEndsAt : now + remainingMs(session, now);
}

/** Redirects can trigger the same block twice in a moment, so those count once. */
export function addBlock(session, domain, now) {
  const last = session.blocks.at(-1);
  if (last?.domain === domain && now - last.at < 2000) return session;
  return { ...session, blocks: [...session.blocks, { at: now, domain }].slice(-500) };
}

export const addOverride = (session, override) => ({
  ...session,
  overrides: [...session.overrides, override],
});

/** The final record of a session, including the break time to keep for next time. */
export function summarize(session, now) {
  return {
    id: session.id,
    goal: session.goal,
    startedAt: session.startedAt,
    plannedMs: session.plannedMs,
    focusedMs: focusedMs(session, now),
    completed: isFinished(session, now),
    blocks: session.blocks,
    leftoverBreakMs: Math.min(MAX_BREAK_BANK_MS, breakAvailableMs(session, now)),
  };
}
