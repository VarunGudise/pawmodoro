// Talks to the Pawmodoro server.

import { readState, updateState } from "./store.js";

const TIMEOUT_MS = 12_000;

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function send(serverUrl, path, { method = "GET", body, token } = {}) {
  const headers = {};
  if (body) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  let response;
  try {
    response = await fetch(serverUrl + path, {
      method,
      headers,
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new ApiError(0, "The server can't be reached");
  }
  if (!response.ok) throw new ApiError(response.status, `The server answered ${response.status}`);
  return response.status === 204 ? null : response.json();
}

/** The anonymous token for this install. It is created the first time it is needed. */
export async function getToken() {
  const state = await updateState(async (current) => {
    if (current.deviceToken) return undefined;
    const { token } = await send(current.settings.serverUrl, "/v1/devices", { method: "POST" });
    return { ...current, deviceToken: token };
  });
  return state.deviceToken;
}

async function authed(path, options) {
  const { settings } = await readState();
  const token = await getToken();
  try {
    return await send(settings.serverUrl, path, { ...options, token });
  } catch (error) {
    // The server no longer knows this token, so get a new one next time.
    if (error.status === 401) {
      await updateState((s) => (s.deviceToken === token ? { ...s, deviceToken: null } : undefined));
    }
    throw error;
  }
}

export const checkPage = (page) => authed("/v1/checks", { method: "POST", body: page });
export const saveSession = (session) => authed("/v1/sessions", { method: "POST", body: session });
export const createRoom = () => authed("/v1/rooms", { method: "POST" });
export const getReport = (today, days = 7) => authed(`/v1/report?today=${today}&days=${days}`);

export async function deleteServerData() {
  const { deviceToken } = await readState();
  if (!deviceToken) return;
  await authed("/v1/devices/me", { method: "DELETE" });
  await updateState((state) => ({ ...state, deviceToken: null, unsent: [] }));
}

export function localDay(time) {
  const date = new Date(time);
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** What the server receives: site names and hours, but not the goal, titles or addresses. */
export const toServerSession = (summary) => ({
  client_id: summary.id,
  local_day: localDay(summary.startedAt),
  planned_seconds: Math.round(summary.plannedMs / 1000),
  focused_seconds: Math.round(summary.focusedMs / 1000),
  completed: summary.completed,
  distractions: summary.blocks.map(({ at, domain }) => ({
    domain,
    local_hour: new Date(at).getHours(),
  })),
});
