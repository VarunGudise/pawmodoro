// Small helpers shared by every page.

import { energyNow, levelOf, moodOf } from "../lib/pet.js";
import { petSvg } from "../lib/petArt.js";

export const $ = (id) => document.getElementById(id);

/** Sends an action to background.js and throws a readable error if it fails. */
export async function act(type, details = {}) {
  const reply = await chrome.runtime.sendMessage({ type, ...details });
  if (!reply?.ok) throw new Error(reply?.error ?? "Something went wrong");
}

export function clock(ms) {
  const seconds = Math.ceil(ms / 1000);
  const pad = (n) => String(n).padStart(2, "0");
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return hours
    ? `${hours}:${pad(minutes)}:${pad(seconds % 60)}`
    : `${pad(minutes)}:${pad(seconds % 60)}`;
}

/** Draws the pet, but only when it changed, so its animation doesn't restart every second. */
export function showPet(element, state, size) {
  const mood = moodOf({ ...state, now: Date.now() });
  const key = `${mood}-${state.pet.look}`;
  if (element.dataset.key !== key) {
    element.dataset.key = key;
    element.innerHTML = petSvg({ mood, look: state.pet.look, size });
  }
  return mood;
}

export const petFacts = (pet) => ({ level: levelOf(pet.xp), energy: energyNow(pet, Date.now()) });

export function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text; // textContent, so names can't inject HTML
  return node;
}
