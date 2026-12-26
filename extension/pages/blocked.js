import { domainOf } from "../lib/rules.js";
import { breakAvailableMs, remainingMs } from "../lib/session.js";
import { onStateChange, readState } from "../lib/store.js";
import { $, act, clock, showPet } from "./ui.js";

const details = new URLSearchParams(location.hash.slice(1));
const url = details.get("url") ?? "";
const domain = domainOf(url); // null unless it is a normal http or https page
const isSmart = details.get("why") === "smart";
let state;

function render() {
  const now = Date.now();
  const { session } = state;
  const focusing = session?.status === "focusing";
  showPet($("pet"), state, 210);

  $("goal").textContent = focusing ? session.goal : session ? "You're on a break" : "No session running";
  $("time").textContent = focusing ? `${clock(remainingMs(session, now))} left` : "";
  $("why").textContent = !focusing
    ? `You can open ${domain ?? "this page"} now.`
    : isSmart
      ? details.get("reason") || "This page doesn't seem to fit your goal."
      : `${domain} is on your blocked list.`;

  const breakMs = focusing ? breakAvailableMs(session, now) : 0;
  $("break").hidden = breakMs <= 0;
  $("break").textContent = "Take a break and open it";
  $("open").hidden = !domain;
  $("open").textContent = !focusing ? "Open the page" : isSmart ? "This is relevant" : "I need this site";
}

const openPage = () => location.replace(url);

async function attempt(work) {
  try {
    await work();
  } catch (error) {
    $("error").textContent = error.message;
  }
}

$("close").onclick = async () => chrome.tabs.remove((await chrome.tabs.getCurrent()).id);
$("break").onclick = () => attempt(() => act("startBreak").then(openPage));
$("open").onclick = () =>
  attempt(async () => {
    // Smart checks allow just this page. List blocks allow the site until the session ends.
    const title = isSmart ? details.get("title") : null;
    if (state.session?.status === "focusing") await act("allowPage", { domain, title });
    openPage();
  });

async function refresh() {
  state = await readState();
  render();
}
onStateChange(refresh);
await refresh();
setInterval(render, 1000);
