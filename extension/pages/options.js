import { deleteServerData } from "../lib/api.js";
import { LOOKS, unlockedLooks } from "../lib/pet.js";
import { petSvg } from "../lib/petArt.js";
import { cleanSite } from "../lib/rules.js";
import { onStateChange, readState, updateState } from "../lib/store.js";
import { $, act, element } from "./ui.js";

const LISTS = ["allow", "block", "depends"];
const TEXTS = ["petName", "displayName", "serverUrl"];
const SWITCHES = ["smartChecks", "shareReports"];

function fill({ settings }) {
  for (const id of LISTS) $(id).value = settings[id].join("\n");
  for (const id of TEXTS) $(id).value = settings[id];
  for (const id of SWITCHES) $(id).checked = settings[id];
}

function showLooks({ pet }) {
  const unlocked = unlockedLooks(pet.xp);
  $("looks").replaceChildren(
    ...LOOKS.map((look) => {
      const button = element("button");
      button.type = "button";
      button.innerHTML = petSvg({ look: look.id, size: 74 });
      button.disabled = !unlocked.includes(look);
      button.append(button.disabled ? `Level ${look.level}` : look.name);
      button.setAttribute("aria-pressed", String(pet.look === look.id));
      button.onclick = () => act("wearLook", { look: look.id });
      return button;
    }),
  );
}

/** Reads the form, or throws an error that says what to fix. */
function readForm() {
  const settings = {};
  for (const id of LISTS) {
    const lines = $(id).value.split("\n").filter((text) => text.trim());
    const bad = lines.find((text) => !cleanSite(text));
    if (bad) throw new Error(`"${bad.trim()}" is not a site name. Try something like example.com`);
    settings[id] = [...new Set(lines.map(cleanSite))];
  }
  for (const id of SWITCHES) settings[id] = $(id).checked;
  settings.petName = $("petName").value.trim() || "Mochi";
  settings.displayName = $("displayName").value.trim();
  settings.serverUrl = $("serverUrl").value.trim().replace(/\/+$/, "");
  const isLocal = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(settings.serverUrl);
  if (!isLocal && !/^https:\/\/[^/]+$/.test(settings.serverUrl)) {
    throw new Error("The server address must start with https:// and have nothing after the site");
  }
  return settings;
}

function say(text, isError = false) {
  $("message").textContent = text;
  $("message").className = isError ? "error" : "soft";
}

$("save").onclick = async () => {
  try {
    const settings = readForm();
    const state = await updateState((current) => ({
      ...current,
      settings: { ...current.settings, ...settings },
      // A token only works on the server that made it.
      deviceToken:
        settings.serverUrl === current.settings.serverUrl ? current.deviceToken : null,
      unsent: settings.shareReports ? current.unsent : [],
    }));
    fill(state);
    say("Saved");
  } catch (error) {
    say(error.message, true);
  }
};

$("deleteData").onclick = async () => {
  if (!confirm("Delete your saved sessions from the server? This can't be undone.")) return;
  try {
    await deleteServerData();
    say("Your data was deleted from the server");
  } catch (error) {
    say(error.message, true);
  }
};

const state = await readState();
fill(state);
showLooks(state);
onStateChange(async () => showLooks(await readState()));
