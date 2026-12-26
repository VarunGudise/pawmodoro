// Every number and default worth tuning lives here.

const MINUTE = 60_000;

// Change this to your deployed server before publishing.
export const DEFAULT_SERVER_URL = "http://localhost:8000";

export const FOCUS_PER_BREAK_MS = 25 * MINUTE; // this much focus...
export const BREAK_REWARD_MS = 5 * MINUTE; // ...earns this much break
export const MAX_BREAK_BANK_MS = 15 * MINUTE; // most break time kept for next session
export const AWAY_GAP_MS = 3 * MINUTE; // a longer silence means the computer was asleep

export const MIN_SESSION_MINUTES = 1;
export const MAX_SESSION_MINUTES = 180;

export const XP_PER_MINUTE = 1;
export const XP_FOR_FINISHING = 10;
export const XP_GROUP_BONUS = 15;

export const MAX_UNSENT_SESSIONS = 200;
export const CHECK_DELAY_MS = 800; // lets a page settle on its title

export const DEFAULT_SETTINGS = {
  petName: "Mochi",
  displayName: "",
  allow: ["docs.google.com", "wikipedia.org", "github.com", "stackoverflow.com"],
  block: [
    "instagram.com",
    "tiktok.com",
    "x.com",
    "reddit.com",
    "facebook.com",
    "netflix.com",
    "twitch.tv",
  ],
  // Blocked by default. With smart checks on, each page is judged against the goal instead.
  depends: ["youtube.com"],
  smartChecks: false,
  shareReports: false,
  serverUrl: DEFAULT_SERVER_URL,
};

// Titles here often contain private details, so they are never sent for a smart check.
export const NEVER_CHECK = [
  "mail.google.com",
  "outlook.com",
  "outlook.live.com",
  "outlook.office.com",
  "mail.yahoo.com",
  "messages.google.com",
  "web.whatsapp.com",
  "accounts.google.com",
  "login.microsoftonline.com",
  "paypal.com",
  "chase.com",
  "bankofamerica.com",
  "wellsfargo.com",
  "localhost",
];
