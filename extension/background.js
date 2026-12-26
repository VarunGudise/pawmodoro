// The extension's coordinator. It listens to Chrome, asks the pure functions in lib/ what should
// happen, saves the result, and then acts on tabs, alarms and the server.

import { checkPage, createRoom, saveSession, toServerSession } from "./lib/api.js";
import {
  CHECK_DELAY_MS,
  MAX_SESSION_MINUTES,
  MAX_UNSENT_SESSIONS,
  MIN_SESSION_MINUTES,
  XP_GROUP_BONUS,
} from "./lib/config.js";
import { applySession, levelOf, rewardFor, unlockedLooks } from "./lib/pet.js";
import { announceStatus, closeRoom, connectRoom } from "./lib/room.js";
import { cleanTitle, decide, domainOf, withoutSmartCheck } from "./lib/rules.js";
import {
  addBlock,
  addOverride,
  advance,
  endBreak,
  isFinished,
  nextEventAt,
  remainingMs,
  startBreak,
  startSession,
  summarize,
} from "./lib/session.js";
import { readState, updateState } from "./lib/store.js";

const TICK = "tick"; // every minute while a session or room is active
const EVENT = "event"; // exactly when a break or session ends
const BLOCK_PAGE = chrome.runtime.getURL("pages/blocked.html");

// ---- Session lifecycle ----

/** Records a finished or abandoned session: pet growth, totals, break bank and unsent queue. */
function closeSession(state, now) {
  const summary = summarize(state.session, now);
  const pet = applySession(state.pet, summary, now);
  const minutes = Math.floor(summary.focusedMs / 60_000);
  return {
    ...state,
    session: null,
    pet,
    bankMs: summary.leftoverBreakMs,
    totals: { minutes: state.totals.minutes + minutes, sessions: state.totals.sessions + 1 },
    lastResult: {
      at: now,
      completed: summary.completed,
      minutes,
      xp: rewardFor(summary),
      leveledUp: levelOf(pet.xp) > levelOf(state.pet.xp),
    },
    unsent: state.settings.shareReports
      ? [...state.unsent, toServerSession(summary)].slice(-MAX_UNSENT_SESSIONS)
      : [],
  };
}

/** Catches everything up to the current time. Runs on every alarm and when Chrome starts. */
async function sync() {
  const now = Date.now();
  let previous;
  const state = await updateState((current) => {
    previous = current;
    if (!current.session) return roomIsOver(current, now) ? { ...current, room: null } : undefined;
    const session = advance(current.session, now);
    const next = { ...current, session };
    return isFinished(session, now) ? closeSession(next, now) : next;
  });
  await afterChange(state, previous);
}

/** An hour after your own session ends, stop waiting for friends. */
const roomIsOver = ({ room, lastResult }, now) =>
  room && (!lastResult || now - lastResult.at > 60 * 60_000);

/** Everything that must follow a session change. */
async function afterChange(state, previous) {
  await Promise.all([schedule(state), showBadge(state)]);
  if (state.session?.status !== previous.session?.status) announceStatus(state);
  if (previous.session?.status === "break" && state.session?.status === "focusing") {
    await checkVisibleTabs();
  }
  if (state.room) connectRoom(giveGroupBonus);
  else closeRoom();
  if (state.unsent.length) sendUnsent();
}

async function schedule({ session, room, unsent }) {
  if (session || room || unsent.length) {
    if (!(await chrome.alarms.get(TICK))) await chrome.alarms.create(TICK, { periodInMinutes: 1 });
  } else {
    await chrome.alarms.clear(TICK);
  }
  if (session) await chrome.alarms.create(EVENT, { when: nextEventAt(session, Date.now()) + 50 });
  else await chrome.alarms.clear(EVENT);
}

async function showBadge({ session }) {
  const text = session ? String(Math.ceil(remainingMs(session, Date.now()) / 60_000)) : "";
  await chrome.action.setBadgeText({ text });
  await chrome.action.setBadgeBackgroundColor({
    color: session?.status === "break" ? "#25b8a8" : "#6b4bd8",
  });
}

// ---- Server work that can fail and retry ----

let sending = false;
async function sendUnsent() {
  if (sending) return;
  sending = true;
  try {
    for (const item of (await readState()).unsent) {
      await saveSession(item);
      await updateState((state) => ({
        ...state,
        unsent: state.unsent.filter((other) => other.client_id !== item.client_id),
      }));
    }
  } catch {
    // Kept in `unsent` and tried again on the next tick. The server ignores repeats.
  } finally {
    sending = false;
  }
}

async function giveGroupBonus() {
  await updateState((state) => ({
    ...state,
    pet: { ...state.pet, xp: state.pet.xp + XP_GROUP_BONUS },
  }));
}

// ---- Watching pages ----

const pendingChecks = new Map(); // tab id -> timer, so quick title changes cause one check

function checkSoon(tabId) {
  clearTimeout(pendingChecks.get(tabId));
  const timer = setTimeout(() => {
    pendingChecks.delete(tabId);
    checkTab(tabId, { askServer: true });
  }, CHECK_DELAY_MS);
  pendingChecks.set(tabId, timer);
}

async function checkVisibleTabs() {
  const tabs = await chrome.tabs.query({ active: true });
  await Promise.all(tabs.map((tab) => checkTab(tab.id, { askServer: true })));
}

async function checkTab(tabId, { askServer }) {
  const [tab, state] = await Promise.all([getTab(tabId), readState()]);
  if (!tab?.url || tab.incognito) return;
  const { settings, session } = state;
  let decision = decide({ url: tab.url, title: tab.title, settings, session });

  if (decision.action === "check") {
    const title = cleanTitle(tab.title);
    if (!askServer || !title || tab.status === "loading") return;
    const domain = domainOf(tab.url);
    try {
      const verdict = await checkPage({ goal: session.goal, domain, title });
      decision = { action: verdict.relevant ? "allow" : "block", why: "smart", ...verdict };
    } catch {
      decision = withoutSmartCheck(domain, settings);
    }
    // The answer took a moment. Skip it if the person has already moved on.
    const [tabNow, stateNow] = await Promise.all([getTab(tabId), readState()]);
    if (tabNow?.url !== tab.url || cleanTitle(tabNow.title) !== title) return;
    const again = decide({ ...stateNow, url: tab.url, title });
    if (stateNow.session?.id !== session.id || again.action !== "check") return;
  }

  if (decision.action === "block") await blockTab(tab, decision);
}

const getTab = (tabId) => chrome.tabs.get(tabId).catch(() => null);

async function blockTab(tab, { why, reason = "" }) {
  const domain = domainOf(tab.url);
  await updateState((state) =>
    state.session ? { ...state, session: addBlock(state.session, domain, Date.now()) } : undefined,
  );
  const details = new URLSearchParams({ url: tab.url, title: cleanTitle(tab.title), why, reason });
  // After the #, so the details never leave this computer.
  await chrome.tabs.update(tab.id, { url: `${BLOCK_PAGE}#${details}` }).catch(() => {});
}

// ---- Messages from the popup and block page ----

class UserError extends Error {}

const actions = {
  async start({ goal, minutes, room }) {
    const text = String(goal ?? "").trim().slice(0, 200);
    if (!text) throw new UserError("Type a goal first");
    if (!(minutes >= MIN_SESSION_MINUTES && minutes <= MAX_SESSION_MINUTES)) {
      throw new UserError(`Pick ${MIN_SESSION_MINUTES} to ${MAX_SESSION_MINUTES} minutes`);
    }
    const now = Date.now();
    const id = crypto.randomUUID();
    let code = null;
    if (room === "new") {
      code = await createRoom().then((r) => r.code, () => {
        throw new UserError("Can't reach the server to make a room");
      });
    } else if (room) {
      code = String(room).trim().toUpperCase();
      if (!/^[A-Z0-9]{6}$/.test(code)) throw new UserError("Room codes have 6 letters or numbers");
    }
    closeRoom();
    const state = await updateState((current) => {
      if (current.session) throw new UserError("A session is already running");
      return {
        ...current,
        session: startSession({ id, goal: text, minutes, bankMs: current.bankMs, now }),
        lastResult: null,
        room: code && { code, members: [], bonus: false },
      };
    });
    await afterChange(state, { session: null });
    await checkVisibleTabs();
  },

  async startBreak() {
    await changeSession((session, now) => startBreak(advance(session, now), now));
  },

  async endBreak() {
    await changeSession((session, now) => endBreak(advance(session, now), now));
  },

  async quit() {
    let previous;
    const state = await updateState((current) => {
      previous = current;
      if (!current.session) return undefined;
      const now = Date.now();
      return closeSession({ ...current, session: advance(current.session, now) }, now);
    });
    await afterChange(state, previous);
  },

  async allowPage({ domain, title }) {
    await updateState((state) =>
      state.session
        ? { ...state, session: addOverride(state.session, { domain, title }) }
        : undefined,
    );
  },

  async leaveRoom() {
    closeRoom();
    await updateState((state) => ({ ...state, room: null }));
  },

  async wearLook({ look }) {
    await updateState((state) =>
      unlockedLooks(state.pet.xp).some((item) => item.id === look)
        ? { ...state, pet: { ...state.pet, look } }
        : undefined,
    );
  },

  sync,
};

async function changeSession(change) {
  let previous;
  const state = await updateState((current) => {
    previous = current;
    return current.session
      ? { ...current, session: change(current.session, Date.now()) }
      : undefined;
  });
  await afterChange(state, previous);
}

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  const action = Object.hasOwn(actions, message.type) ? actions[message.type] : null;
  if (!action) return false;
  action(message).then(
    () => reply({ ok: true }),
    (error) => {
      if (!(error instanceof UserError)) console.error(error);
      const text = error instanceof UserError ? error.message : "Something went wrong";
      reply({ ok: false, error: text });
    },
  );
  return true; // the reply comes later
});

// ---- Chrome events ----

chrome.alarms.onAlarm.addListener(sync);
chrome.runtime.onStartup.addListener(sync);
chrome.runtime.onInstalled.addListener(sync);
chrome.tabs.onActivated.addListener(({ tabId }) => checkSoon(tabId));
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (change.url) checkTab(tabId, { askServer: false }); // lists apply at once
  if (tab.active && (change.url || change.title || change.status === "complete")) checkSoon(tabId);
});
