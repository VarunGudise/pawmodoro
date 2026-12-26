# Pawmodoro

A Chrome extension that blocks pages based on **what you're trying to do**, not only a list of sites. A biology video stays open while you study biology. A gaming video on the same site doesn't. A pet grows as you focus.

<p>
  <img src="docs/images/popup-focus.png" width="220" alt="The popup during a session" />
  <img src="docs/images/blocked-smart.png" width="460" alt="The page shown instead of a distraction" />
</p>

- **Goal-based blocking:** AI judges pages that aren't on your lists
- **Earned breaks:** 25 focused minutes earn 5 minutes on any site
- **A pet:** gains XP and energy, unlocks looks, and never dies
- **Friend rooms:** see each other's status live and earn a bonus if everyone finishes
- **Weekly report:** when you get distracted, and by what

**Built with:** JavaScript (Manifest V3), Python, FastAPI, SQLAlchemy, PostgreSQL, WebSockets, Claude API, Docker, GitHub Actions

## Try it

**Extension only** (timer, lists, breaks and pet work without a server):

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose the `extension` folder.
3. Pin Pawmodoro from the puzzle icon.

**With the server** (smart checks, reports and friend rooms):

```bash
cd server
python3 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
CHECKER=keyword .venv/bin/uvicorn app.main:app --reload
```

Then turn on **Smart checks** and **Weekly report** in the extension's settings. API docs are at http://localhost:8000/docs.

`CHECKER=keyword` is a free word-matching stand-in that is often wrong. For real AI checks, sign in or set a key, then use `CHECKER=claude`:

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

## Tests

| What | Command |
|---|---|
| Server | `cd server && .venv/bin/pytest` |
| Extension logic (needs Node) | `npm test` |
| Whole app in a temporary Chrome, no Node needed | `server/.venv/bin/python tests/e2e.py` |
| AI accuracy | `cd server && CHECKER=claude .venv/bin/python -m evals.run_eval` (uses paid API calls) |

## Guides

- [How it works](docs/HOW_IT_WORKS.md)
- [How to improve it](docs/IMPROVE.md)
- [How to deploy it](docs/DEPLOY.md)
- [Privacy policy](PRIVACY.md)
