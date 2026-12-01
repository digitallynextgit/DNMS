# DNMS voice agent service

The calling engine behind **Project → Voice Agent** in DNMS. It dials over Plivo and talks with Sarvam (speech) and Claude Haiku (conversation). It runs on the script DNMS sends.

DNMS owns everything else: settings, scripts, contacts, the call log, and every safety rule (test numbers, armed real calls, approved scripts, calling hours, do-not-call). This service only dials, talks, and posts the result back.

```
DNMS (Next.js) ──POST /calls──▶ voice agent (:7862) ──▶ Plivo dials the person
     ▲                              │  Sarvam STT → Claude Haiku → Sarvam voice
     └── POST /api/voice-agent/hook/<callId>  (status, outcome, summary, message, transcript)
```

The contract is in `features/voice-agent/server/agent-client.ts` (DNMS side) and `calls.py` (this side).

## Run it locally

You need:
- Python and `uv`.
- ngrok, signed in. Free ngrok runs one tunnel at a time, so close sorry_call's or asap_call's first.
- DNMS running with `pnpm dev`.

1. `.env`: copy `.env.example` and fill in the Anthropic, Sarvam and Plivo keys. `VOICE_AGENT_API_KEY` must be the same value as in DNMS's `.env`.
2. DNMS's `.env` needs:
   ```
   VOICE_AGENT_URL=http://localhost:7862
   VOICE_AGENT_API_KEY=<same as here>
   VOICE_AGENT_RESULT_BASE_URL=http://localhost:3000
   ```
   Restart `pnpm dev` after changing it.
3. In this folder: `uv sync`, then `.\start-local.ps1`. It opens ngrok and the agent, and writes the ngrok URL into `.env` as `PUBLIC_BASE_URL`.
4. Check http://localhost:7862/health. It should show `"plivo": true` and `"missing": []`.
5. In DNMS: open the project → Voice Agent → Settings, add your own mobile as a test number, and save. Then Calls → New call → your number, a script, **Test**.

### Free browser test (no phone, no Plivo cost)

Set `DEMO_INSTRUCTION_FILE` in `.env` to a file with the agent's instructions. Copy them from DNMS: Scripts → edit → "Preview what the agent is told". Restart the agent, open http://localhost:7862, click Connect, and play the customer. `demo-*.md` files are git-ignored.

### Without Plivo

Leave `PLIVO_AUTH_ID` empty and set `DRY_RUN=1`. Calls are pretended and a made-up result comes back to DNMS, which is enough to test DNMS → service → DNMS.

## Host it on the VPS (production)

1. **Code and environment:**
   - The code is in the release under `voice-agent/`. Run `uv sync --frozen` there.
   - Give it its own `.env` with these settings:
     - `PUBLIC_BASE_URL=https://dnms.digitallynext.com/voice-agent`
     - `RESULT_URL_PREFIXES=https://dnms.digitallynext.com/api/voice-agent/hook/`
     - `MAX_ACTIVE_CALLS`, as needed.
2. **Run it on localhost only** with pm2 (or systemd):
   `PYTHONUTF8=1 uv run bot.py --host 127.0.0.1 --port 7862`
3. **nginx:** inside the dnms.digitallynext.com server block, so Plivo can reach the answer and hang-up URLs and the WebSocket stream:
   ```nginx
   location /voice-agent/ {
       proxy_pass http://127.0.0.1:7862/;
       proxy_http_version 1.1;
       proxy_set_header Upgrade $http_upgrade;
       proxy_set_header Connection "upgrade";
       proxy_set_header Host $host;
       proxy_read_timeout 1200s;
   }
   ```
   The browser test page is also under this path. Don't expose it publicly: add `location = /voice-agent/ { return 404; }` or an allow-list.
4. **DNMS's shared `.env` on the server:**
   - Set `VOICE_AGENT_URL=http://127.0.0.1:7862` and the same `VOICE_AGENT_API_KEY`.
   - Leave `VOICE_AGENT_RESULT_BASE_URL` unset, so results go to the public DNMS URL.

## Tests

`uv run pytest`, `uv run ruff check .`

## Scripts kept here

`scripts/skelmet-cart-recovery.md` is the Skelmet cart-recovery script as saved in DNMS (Skelmet → Voice Agent → Scripts). It's kept here for review and history; DNMS holds the live copy.
