// Keeps the live connection to a friend room.

import { getToken } from "./api.js";
import { levelOf } from "./pet.js";
import { readState, updateState } from "./store.js";

const PING_MS = 20_000; // regular traffic also stops Chrome from pausing the extension
const FATAL = {
  4403: "That room is full",
  4404: "That room doesn't exist or has ended",
  4400: "The room refused the connection",
};

let socket = null;
let pingTimer = null;
let connecting = false;

export function statusOf({ session, lastResult }) {
  if (session) return session.status === "break" ? "break" : "focusing";
  return lastResult?.completed ? "finished" : "quit";
}

/** Connects if there is a room and no working connection. Safe to call often. */
export async function connectRoom(onBonus) {
  if (connecting || (socket && socket.readyState <= WebSocket.OPEN)) return;
  const { room } = await readState();
  if (!room || room.error || connecting) return;
  connecting = true;
  try {
    const token = await getToken();
    const state = await readState();
    if (state.room?.code === room.code) open(state, token, onBonus);
  } catch {
    // The server is unreachable. The next minute alarm tries again.
  } finally {
    connecting = false;
  }
}

function open(state, token, onBonus) {
  const { code } = state.room;
  const url = `${state.settings.serverUrl.replace(/^http/, "ws")}/v1/rooms/${code}/ws`;
  const current = new WebSocket(url);
  socket = current;

  current.onopen = async () => {
    // Read again: the session may have changed while connecting.
    const latest = await readState();
    const name = (latest.settings.displayName || latest.settings.petName).slice(0, 20);
    sendMessage({ token, name, level: levelOf(latest.pet.xp), status: statusOf(latest) });
    clearInterval(pingTimer);
    pingTimer = setInterval(() => sendMessage({ type: "ping" }), PING_MS);
  };

  current.onmessage = async ({ data }) => {
    const message = JSON.parse(data);
    if (message.type !== "room") return;
    let earned = false;
    await updateState((latest) => {
      if (latest.room?.code !== code) return undefined;
      earned = message.bonus && !latest.room.bonus;
      return { ...latest, room: { code, members: message.members, bonus: message.bonus } };
    });
    if (earned) await onBonus();
  };

  current.onclose = async ({ code: reason }) => {
    if (socket !== current) return;
    socket = null;
    clearInterval(pingTimer);
    if (!FATAL[reason]) return;
    await updateState((latest) =>
      latest.room?.code === code
        ? { ...latest, room: { ...latest.room, error: FATAL[reason] } }
        : undefined,
    );
  };
}

function sendMessage(message) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

export const announceStatus = (state) => sendMessage({ status: statusOf(state) });

export function closeRoom() {
  const old = socket;
  socket = null;
  clearInterval(pingTimer);
  old?.close();
}
