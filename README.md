# MYSTER BOT

MYSTER BOT is a modular Node.js WhatsApp automation bot built with `@whiskeysockets/baileys`. It supports private and group chats, OpenAI-compatible AI replies, media searches, group administration, status handling, anti-delete handling, and Railway persistent storage.

## Requirements

- Node.js 20 or newer
- A WhatsApp account with Linked Devices enabled
- Railway account and persistent volume for authentication
- Optional OpenAI-compatible API key

## Railway deployment

1. Push this repository to GitHub.
2. Create a Railway project and choose **Deploy from GitHub Repo**.
3. Select `MYSTERIOUSKHIDD/myster-bot`.
4. In Railway, add a persistent volume and mount it at `/data`.
5. Add the environment variables below.
6. Deploy the project. The generated service domain provides `/health` and `/`.

Railway deployment settings are in `railway.json`: it builds with Nixpacks, runs
`npm start`, and checks `/health`. If `myster-bot` is missing from Railway's
repository picker, make sure Railway's GitHub App is installed for the
`MYSTERIOUSKHIDD` account and has access to this repository, then refresh the
picker.

Recommended volume mount path:

```text
/data
```

Authentication is stored at `/data/auth`. The directory is created automatically and should remain on the persistent volume. Do not include it in Git.

## Environment variables

| Variable | Required | Default | Description |
|---|---:|---|---|
| `OWNER_NUMBER` | Yes | empty | International phone number for the owner, digits only, e.g. `15551234567` |
| `OWNER_NUMBERS` | No | empty | Additional owner JIDs/phone numbers separated by commas |
| `AI_API_KEY` | For AI | empty | API key for an OpenAI-compatible API |
| `AI_API_URL` | No | OpenAI chat completions endpoint | Custom chat-completions API URL |
| `AI_MODEL` | No | `gpt-4o-mini` | Model identifier |
| `AI_SYSTEM_PROMPT` | No | MYSTER BOT prompt | Custom AI system prompt |
| `AI_ENABLED` | No | `true` | Default AI state for chats |
| `PUBLIC_MODE` | No | `true` | `true` allows normal users; `false` restricts the bot to owners |
| `PAIRING_CODE` | No | `false` | Automatically generate and log a pairing code at startup when `OWNER_NUMBER` is set and `PAIRING_PAGE_TOKEN` is empty |
| `PAIRING_PAGE_TOKEN` | No | empty | Secret token protecting the QR/pairing page at `/pair`; required to enable it |
| `PORT` | Railway sets this | `3000` | HTTP health-server port |
| `DATA_DIR` | No | `/data` | Persistent application directory |
| `AUTH_DIR` | No | `/data/auth` | WhatsApp auth storage |
| `STATUS_DIR` | No | `/data/status` | Saved status media |
| `DELETED_DIR` | No | `/data/deleted` | Deleted-message records |
| `SAVE_STATUSES` | No | `true` | Save eligible status media |
| `SAVE_ANTI_DELETE` | No | `true` | Save eligible deleted text |
| `ANTI_LINK_DEFAULT` | No | `true` | Default anti-link state in groups |
| `REJECT_CALLS` | No | `true` | Reject incoming calls |
| `CALL_RESPONSE` | No | Call rejection message | Message sent after a call when supported |
| `MARK_ONLINE` | No | `false` | Mark the account online while connected |
| `LOG_LEVEL` | No | `silent` | Pino log level |
| `RECONNECT_BASE_MS` | No | `3000` | Reconnection delay base |

Never add real API keys or passwords to Git. Configure secrets in the Railway Variables panel.

## Connect on Android

### Secure pairing page

1. Set `PAIRING_PAGE_TOKEN` in Railway to a long, unique secret (for example, generate one with `openssl rand -hex 32`).
2. Deploy and open `https://<your-service-domain>/pair`.
3. Enter the token, then choose **View / scan QR code** or **Get 8-character pairing code**. The QR refreshes automatically; for a pairing code, enter the WhatsApp number with its country code.
4. On the phone for the bot account, open WhatsApp > **Linked devices** > **Link a device** to scan the QR code, or choose **Link with phone number** and enter the generated 8-character code.
5. To link from the bot's public profile, add the `/pair` URL to its About text. The page still requires the operator token; do not put the token in the profile or share it publicly.

The page can only pair the bot's single configured WhatsApp session. It is disabled unless `PAIRING_PAGE_TOKEN` is configured, and the token is required for pairing API requests. QR codes are printed in Railway logs. The pairing-page choice is manual, so it remains possible to choose either QR or code. Without the page, set `OWNER_NUMBER` and `PAIRING_CODE=true` to automatically generate and print a code in the logs. Treat the logs as credentials and restrict access to trusted operators.

### QR code login

1. Leave `PAIRING_PAGE_TOKEN` empty and set `PAIRING_CODE=false`.
2. Open Railway logs and wait for the QR code.
3. On your Android phone, open WhatsApp.
4. Tap **Menu > Linked devices > Link a device**.
5. Scan the QR code shown in the Railway logs.
6. Keep the `/data` volume attached so the session reconnects after restarts.

### Pairing-code login

1. Set `OWNER_NUMBER` to the Android account's international number without `+` or separators.
2. Leave `PAIRING_PAGE_TOKEN` empty and set `PAIRING_CODE=true`.
3. Deploy and open Railway logs.
4. When a pairing code appears, on your Android phone open WhatsApp.
5. Tap **Menu > Linked devices > Link a device > Link with phone number**.
6. Enter the pairing code shown in the logs.

If WhatsApp shows a mismatch or logged-out status, remove `/data/auth` or the auth volume contents and relink. Removal logs out the bot's existing linked session.

## Commands

| Command | Access | Description |
|---|---|---|
| `.menu` | Chat users | Attractive command menu |
| `.ping` | Chat users | Connectivity test |
| `.alive` | Chat users | Runtime status |
| `.owner` | Chat users | Configured owner number |
| `.ai on` / `.ai off` | Owner | Toggle AI for the current chat |
| `.play <name>` | Chat users | Search YouTube and send an audio result when under 20 MB |
| `.video <name>` | Chat users | Search YouTube and send a video link |
| `.groupinfo` | Chat users | Group name, member count, and description |
| `.welcome on` / `.welcome off` | Owner or group admin | Toggle welcome/goodbye messages |
| `.antilink on` / `.antilink off` | Owner or group admin | Toggle anti-link protection |
| `.kick @user` | Owner or group admin | Remove mentioned users |
| `.promote @user` | Owner or group admin | Promote mentioned users |
| `.demote @user` | Owner or group admin | Demote mentioned users |
| `.savestatus` | Chat users | Report the latest locally saved status file |
| `.status` | Chat users | Status-feature support information |

## AI providers

The AI integration uses a standard OpenAI-compatible `chat/completions` JSON endpoint. Set `AI_API_KEY`, `AI_API_URL`, and `AI_MODEL` for a supported provider. If the provider has a different response format or authentication scheme, configure an OpenAI-compatible gateway.

## Media and copyright

`.play` and `.video` search public YouTube results. `.play` sends downloaded audio only when it is available and below the 20 MB limit. `.video` sends a link rather than bypassing platform controls. This bot does not pirate or redistribute content. Users and operators must follow YouTube and WhatsApp terms, applicable copyright law, and provider usage policies.

## Status, anti-delete, and call limitations

- Baileys can receive status and message-update events, but WhatsApp privacy settings and account capabilities determine whether media or delete metadata is delivered.
- MYSTER BOT saves eligible received status media under `/data/status` and eligible deleted text under `/data/deleted`.
- Baileys is not a complete replacement for WhatsApp Business calling. Incoming calls can be rejected and a text response can be sent where the library exposes the call event.
- MYSTER BOT cannot claim to answer or establish WhatsApp voice/video calls automatically. WhatsApp may block call rejection or response behavior depending on account and protocol updates.

## Local development

```bash
npm install
cp .env.example .env
npm start
```

For a local bot, keep `AUTH_DIR` outside the repository or point `AUTH_DIR` to a persistent local directory.
