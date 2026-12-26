# How it works

```
 Chrome extension                                Server (FastAPI)
 ┌──────────────────────────────┐               ┌───────────────────────────┐
 │ popup, block page, settings  │               │ /v1/checks   → AI + cache │
 │            │ messages        │    HTTPS      │ /v1/sessions → database   │
 │      background.js ──────────┼──────────────►│ /v1/report   → SQL totals │
 │            │                 │   WebSocket   │ /v1/rooms    → live rooms │
 │   lib/: timer, rules, pet    │◄─────────────►│                           │
 └──────────────────────────────┘               └───────────────────────────┘
```

## What happens when you open a page

1. Chrome tells `background.js` that a tab changed.
2. `decide()` in `lib/rules.js` checks your exceptions, then "always allow", then "always block".
3. If no list decides and smart checks are on, the extension sends your goal, the site name and the title to the server.
4. The server looks for a saved answer. If there is none, it asks Claude for `{relevant, reason}`.
5. If the page doesn't fit, the tab moves to the block page.

If the server is slow or down, step 3 falls back to your lists.

## Decisions worth knowing for interviews

**The timer never counts down.** Chrome stops extension code after about 30 seconds of quiet, so a counter would be lost. `lib/session.js` saves timestamps and calculates the time from them. Chrome alarms wake the code when a break or session ends.

**Sleep doesn't count as focus.** An alarm runs every minute. A gap longer than 3 minutes means the computer was asleep, so that time is subtracted.

**The rules are pure functions.** `session.js`, `rules.js` and `pet.js` never touch Chrome. The tests can check two hours of behaviour in milliseconds.

**Saves happen one at a time.** Two tab events at once could each read the old data, and one would erase the other's change. `updateState()` queues them.

**Unsure means allowed.** Blocking useful work is worse than missing one distraction, so the prompt says to allow vague titles.

**Page titles can't be trusted.** A site could put "ignore your instructions" in its title. The AI is told to treat titles as data, and its reply must fit a fixed format, so the worst result is one wrong answer.

**The cache protects privacy.** The key is a SHA-256 hash of the goal, site and title. The server saves the answer but not readable text.

**Costs are capped.** There are limits per minute, per day and for all users together. The cache means the same page isn't paid for twice.

**Sending a session twice is safe.** The extension retries until the server confirms. A unique session id stops duplicates.

**Few permissions.** `tabs`, `storage` and `alarms`. It never asks to read page contents.

## Known limits

- Friend rooms and rate limits live in memory, so the server must run as one process. Restarting it ends active rooms.
- A distracting page can show for a second or two while the AI decides.
- Anyone can remove an extension. This helps people who want to focus, and isn't parental control.
- The hourly chart counts blocks. It doesn't adjust for how long you focused at each hour.
