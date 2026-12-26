// All saved data is one object in chrome.storage.local.

import { DEFAULT_SETTINGS } from "./config.js";
import { newPet } from "./pet.js";

const KEY = "state";

const defaults = () => ({
  settings: DEFAULT_SETTINGS,
  session: null, // the running session, see session.js
  lastResult: null, // { at, completed, minutes, xp, leveledUp }
  pet: newPet(Date.now()),
  bankMs: 0,
  totals: { minutes: 0, sessions: 0 },
  unsent: [], // finished sessions waiting to reach the server
  room: null, // { code, members, bonus, error }
  deviceToken: null,
});

export async function readState() {
  const { [KEY]: saved = {} } = await chrome.storage.local.get(KEY);
  const base = defaults();
  return { ...base, ...saved, settings: { ...base.settings, ...saved.settings } };
}

// Updates run one at a time. Otherwise two events could both read the old state, and the second
// save would erase the first.
let queue = Promise.resolve();

/** Runs `change(state)` and saves what it returns. Returning undefined saves nothing. */
export function updateState(change) {
  const run = queue.then(async () => {
    const before = await readState();
    const after = await change(before);
    if (after === undefined) return before;
    await chrome.storage.local.set({ [KEY]: after });
    return after;
  });
  queue = run.catch(() => {});
  return run;
}

export function onStateChange(listener) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[KEY]) listener();
  });
}
