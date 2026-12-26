# How to improve it

Most changes touch one file:

| To change | Edit |
|---|---|
| Break lengths, XP, default sites | `extension/lib/config.js` |
| Pet looks | A row in `LOOKS` in `lib/pet.js`, plus its drawing in `lib/petArt.js` |
| Pet moods and lines | `moodOf()` and `LINES` in `lib/pet.js`, `FACES` in `lib/petArt.js` |
| What gets blocked | `decide()` in `lib/rules.js` |
| Colours | The top of `extension/pages/common.css` |
| The AI prompt | `SYSTEM_PROMPT` in `server/app/checker.py`, then raise `PROMPT_VERSION` |
| The AI model | The `AI_MODEL` setting |
| A different AI provider | A class with `check()`, added to `CHECKERS` in `server/app/checker.py` |
| Report numbers | `server/app/reports.py` and `extension/pages/report.js` |
| Limits | `server/app/config.py` |

After any change, run the tests. After changing code, press the reload arrow on `chrome://extensions`.

## Good next steps, easiest first

1. **Label 200 real pages** in `server/evals/pages.csv` and compare models. The 40 there are samples.
2. **Streaks:** days in a row with a finished session. The data is already in `focus_sessions`.
3. **Fairer patterns:** distractions per focused hour instead of a plain count.
4. **Database migrations** with Alembic. Tables are created at startup now, but later column changes won't apply by themselves.
5. **TypeScript** for the extension. This adds Node and a build step.
6. **Redis** for rooms and rate limits, so several server processes can run.
