import { levelProgress, petLine } from "../lib/pet.js";
import { breakAvailableMs, isFinished, remainingMs } from "../lib/session.js";
import { onStateChange, readState } from "../lib/store.js";
import { $, act, clock, element, petFacts, showPet } from "./ui.js";

const STATUS_TEXT = {
  focusing: "focusing",
  break: "on a break",
  finished: "finished!",
  quit: "stopped",
};
let state;

function render() {
  const now = Date.now();
  const { session, pet, settings, lastResult } = state;
  const mood = showPet($("pet"), state, 130);
  const { level, energy } = petFacts(pet);
  $("petLine").textContent = petLine(settings.petName, mood);
  $("level").textContent = `Level ${level}`;
  $("xp").value = levelProgress(pet.xp);
  $("energy").textContent = `⚡ ${energy}`;

  $("idle").hidden = Boolean(session);
  $("active").hidden = !session;
  if (session) renderSession(session, now);
  else renderResult(lastResult, now);
  renderRoom();
}

function renderSession(session, now) {
  const onBreak = session.status === "break";
  $("time").textContent = clock(Math.max(0, onBreak ? session.breakEndsAt - now : remainingMs(session, now)));
  $("time").classList.toggle("break", onBreak);
  $("goalText").textContent = onBreak ? "Break time! All sites are open." : session.goal;

  const available = breakAvailableMs(session, now);
  $("breakButton").textContent = onBreak ? "Back to work" : "Take a break";
  $("breakButton").disabled = !onBreak && available <= 0;
  $("breakHint").textContent = onBreak
    ? ""
    : available > 0
      ? `You have ${clock(available)} of break time`
      : "Focus for 25 minutes to earn a 5 minute break";
}

function renderResult(result, now) {
  $("result").hidden = !result || now - result.at > 10 * 60_000;
  if (!result) return;
  const levelUp = result.leveledUp ? " Level up! Check for a new look in settings." : "";
  $("result").textContent = result.completed
    ? `Done! ${result.minutes} focused minutes, +${result.xp} XP.${levelUp}`
    : `You kept ${result.xp} XP from that one.${levelUp}`;
}

function renderRoom() {
  const { room } = state;
  $("room").hidden = !room;
  if (!room) return;
  $("code").textContent = room.code;
  $("members").replaceChildren(
    ...room.members.map((member) => {
      const row = element("li", member.online ? "" : "offline");
      row.append(
        element("span", "", `${member.name} (level ${member.level})`),
        element("span", "soft", STATUS_TEXT[member.status]),
      );
      return row;
    }),
  );
  $("roomNote").textContent =
    room.error ??
    (room.bonus
      ? "Everyone finished! +15 XP each."
      : room.members.length
        ? "If everyone finishes, you each get 15 bonus XP."
        : "Connecting...");
}

/** Runs a button's action and shows any problem under it. */
async function attempt(work) {
  $("error").textContent = "";
  try {
    await work();
  } catch (error) {
    $("error").textContent = error.message;
  }
}

$("roomMode").onchange = () => ($("roomCode").hidden = $("roomMode").value !== "join");
$("idle").onsubmit = (event) => {
  event.preventDefault();
  attempt(() => {
    const mode = $("roomMode").value;
    if (mode === "join" && !$("roomCode").value.trim()) throw new Error("Type the room code");
    return act("start", {
      goal: $("goal").value,
      minutes: Number($("minutes").value),
      room: mode === "join" ? $("roomCode").value : mode,
    });
  });
};
$("breakButton").onclick = () =>
  attempt(() => act(state.session?.status === "break" ? "endBreak" : "startBreak"));
$("quit").onclick = () => attempt(() => act("quit"));
$("leave").onclick = () => attempt(() => act("leaveRoom"));
$("code").onclick = () => attempt(() => navigator.clipboard.writeText(state.room.code));
$("report").onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL("pages/report.html") });
$("settings").onclick = () => chrome.runtime.openOptionsPage();

async function refresh() {
  state = await readState();
  render();
}
onStateChange(refresh);
await refresh();
act("sync").catch(() => {});
setInterval(() => {
  const { session } = state;
  const now = Date.now();
  const due = session?.status === "break" ? now >= session.breakEndsAt : session && isFinished(session, now);
  if (due) act("sync").catch(() => {});
  render();
}, 1000);
