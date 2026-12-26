# How to deploy it

Three stages: put the code on GitHub, run the server online, then publish the extension. Hosting details below were checked in December 2026.

## 1. GitHub

Run this inside the `pawmodoro` folder:

```bash
git init -b main && git add . && git commit -m "Pawmodoro: goal-based focus extension"
```

Create an empty repository on GitHub and follow its "push an existing repository" steps. The tests then run on every push, on SQLite and Postgres.

## 2. The server, on Render

1. Create an API key in the [Claude Console](https://platform.claude.com) and set a monthly spending limit there.
2. On [Render](https://render.com), choose **New > Blueprint** and pick your repository. Render reads `render.yaml`.
3. Paste the key when it asks for `ANTHROPIC_API_KEY`. Never put it in the code or the extension.
4. When it finishes, open `https://YOUR-SERVICE.onrender.com/health`. It should say `{"status":"ok"}`.

**Limits of Render's free plan:**
- The server sleeps after 15 minutes without traffic and takes about a minute to wake. Until then, smart checks fall back to the lists.
- The free database **expires after 30 days**. For a lasting demo, pay for the database or set `DATABASE_URL` to a Postgres database from another host.

**Cost:** each new page is one small AI request. `AI_MODEL=claude-haiku-5-5` is listed at 1/40 of the default model's price per token. Run the accuracy test on both before choosing.

## 3. Connect the extension

Set `DEFAULT_SERVER_URL` in `extension/lib/config.js` to your `https://` address. If you've already saved settings in your own copy, change **Server address** there too.

## 4. Chrome Web Store

1. Make the upload file:

   ```bash
   cd extension && zip -r ../pawmodoro.zip . -x ".*"
   ```

2. Register at the [developer dashboard](https://chrome.google.com/webstore/devconsole). There is a one-time fee. The account email can't be changed later, so choose carefully.
3. Click **Add new item** and upload the ZIP.
4. Fill in the listing:
   - **Single purpose:** "Helps you focus by blocking pages that don't fit the goal you set."
   - **tabs:** "Reads the address and title of open tabs to decide whether to block them during a session."
   - **storage:** "Saves settings, the timer and the pet."
   - **alarms:** "Ends breaks and sessions on time."
   - **Data use:** declare web history and user activity, because site names and titles are sent when smart checks or reports are on.
   - **Privacy policy:** a public link to `PRIVACY.md`, with your contact address added.
5. Submit for review.

To release an update, raise `version` in `manifest.json`, zip again and upload.

## Before you share it

- [ ] `/health` works and a smart check blocks an unrelated video
- [ ] The accuracy test has run on the AI model you deployed
- [ ] A friend on another computer joined a room
- [ ] `PRIVACY.md` has your contact address
