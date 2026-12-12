require("dotenv").config();

const express = require("express");
const pino = require("pino");
const { timingSafeEqual } = require("crypto");
const QRCode = require("qrcode");
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion
} = require("@whiskeysockets/baileys");
const qrcode = require("qrcode-terminal");

const config = require("./src/config");
const BotStore = require("./src/store");
const { registerHandlers } = require("./src/handlers");

const app = express();
app.use(express.json({ limit: "1kb" }));

let pairingSession = {
  sock: null,
  qr: null,
  connected: false,
  pairingCodeRequested: false,
  pairingCode: null,
  qrVersion: 0
};
let pairingQrVersion = 0;

const pairingPage = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>MYSTER BOT pairing</title>
  <style>
    body { font: 16px system-ui, sans-serif; max-width: 34rem; margin: 3rem auto; padding: 0 1rem; color: #17202a; }
    main { border: 1px solid #ccd1d1; border-radius: 12px; padding: 1.5rem; }
    label { display: block; margin: 1rem 0 .4rem; }
    input { box-sizing: border-box; width: 100%; padding: .7rem; }
    button { margin: .5rem .5rem .5rem 0; padding: .7rem 1rem; cursor: pointer; }
    #result { margin-top: 1rem; white-space: pre-wrap; }
    #qrImage { display: block; max-width: 100%; margin: 1rem auto; }
    #pairingCode { font-size: 1.5rem; font-weight: 700; letter-spacing: .15em; }
  </style>
</head>
<body>
  <main>
    <h1>MYSTER BOT pairing</h1>
    <form id="accessForm">
      <label for="token">Operator access token</label>
      <input id="token" type="password" autocomplete="current-password" required>
      <button type="submit">Continue</button>
    </form>
    <section id="options" hidden>
      <p>Choose how to link the bot's WhatsApp account:</p>
      <button id="showQr" type="button">View / scan QR code</button>
      <button id="showPair" type="button">Get 8-character pairing code</button>
    </section>
    <form id="phoneForm" hidden>
      <label for="phone">WhatsApp number with country code (8 to 15 digits)</label>
      <input id="phone" type="tel" inputmode="tel" placeholder="15551234567" required>
      <button type="submit">Generate code</button>
    </form>
    <img id="qrImage" alt="WhatsApp pairing QR code" hidden>
    <p id="pairingCode" hidden></p>
    <p id="result" role="status" aria-live="polite"></p>
  </main>
  <script>
    const accessForm = document.getElementById("accessForm");
    const tokenInput = document.getElementById("token");
    const options = document.getElementById("options");
    const phoneForm = document.getElementById("phoneForm");
    const phoneInput = document.getElementById("phone");
    const qrImage = document.getElementById("qrImage");
    const pairingCode = document.getElementById("pairingCode");
    const result = document.getElementById("result");
    let token = "";
    let activeMode = "";
    let displayedQrVersion = -1;

    async function request(url, fetchOptions = {}) {
      const response = await fetch(url, {
        ...fetchOptions,
        headers: {
          Authorization: "Bearer " + token,
          ...(fetchOptions.body ? { "Content-Type": "application/json" } : {}),
          ...fetchOptions.headers
        }
      });
      const body = await response.json();
      if (!response.ok) {
        if (response.status === 401) {
          token = "";
          accessForm.hidden = false;
          options.hidden = true;
        }
        throw new Error(body.error || "Request failed.");
      }
      return body;
    }

    async function waitForPairing() {
      try {
        const status = await request("/api/pairing/status");
        if (status.connected) {
          options.hidden = true;
          result.textContent = "The bot is already connected to WhatsApp.";
        } else if (status.pairingCode) {
          options.hidden = true;
          pairingCode.textContent = status.pairingCode;
          pairingCode.hidden = false;
          phoneForm.hidden = true;
          result.textContent = "Enter this 8-character code in WhatsApp > Linked devices > Link with phone number.";
        } else if (status.ready) {
          options.hidden = false;
          result.textContent = "";
        } else {
          result.textContent = "Waiting for the bot to start pairing...";
          window.setTimeout(waitForPairing, 2000);
        }
      } catch (error) {
        result.textContent = error.message;
      }
    }

    async function refreshQr() {
      if (activeMode !== "qr") return;
      try {
        const status = await request("/api/pairing/status");
        if (status.connected) {
          qrImage.hidden = true;
          result.textContent = "The bot is already connected to WhatsApp.";
          return;
        }
        if (status.pairingCode) {
          qrImage.hidden = true;
          pairingCode.textContent = status.pairingCode;
          pairingCode.hidden = false;
          result.textContent = "Enter this 8-character code in WhatsApp > Linked devices > Link with phone number.";
          return;
        }
        if (!status.ready) {
          qrImage.hidden = true;
          result.textContent = "Waiting for a QR code from WhatsApp...";
        } else if (status.qrVersion !== displayedQrVersion) {
          const body = await request("/api/pairing/qr");
          qrImage.src = body.image;
          qrImage.hidden = false;
          displayedQrVersion = status.qrVersion;
          result.textContent = "Scan with WhatsApp > Linked devices > Link a device. The QR refreshes automatically.";
        }
      } catch (error) {
        result.textContent = error.message;
      }
      if (activeMode === "qr") window.setTimeout(refreshQr, 1500);
    }

    accessForm.addEventListener("submit", async event => {
      event.preventDefault();
      token = tokenInput.value;
      try {
        options.hidden = true;
        accessForm.hidden = true;
        await waitForPairing();
      } catch (error) {
        result.textContent = error.message;
      }
    });

    document.getElementById("showQr").addEventListener("click", async () => {
      activeMode = "qr";
      displayedQrVersion = -1;
      qrImage.hidden = true;
      pairingCode.hidden = true;
      result.textContent = "Loading QR code...";
      await refreshQr();
    });

    document.getElementById("showPair").addEventListener("click", () => {
      activeMode = "code";
      qrImage.hidden = true;
      pairingCode.hidden = true;
      phoneForm.hidden = false;
      phoneInput.focus();
      result.textContent = "";
    });

    phoneForm.addEventListener("submit", async event => {
      event.preventDefault();
      activeMode = "code";
      pairingCode.hidden = true;
      result.textContent = "Generating pairing code...";
      try {
        const body = await request("/api/pairing/code", {
          method: "POST",
          body: JSON.stringify({ phone: phoneInput.value })
        });
        pairingCode.textContent = body.code;
        pairingCode.hidden = false;
        options.hidden = true;
        phoneForm.hidden = true;
        result.textContent = "Enter this 8-character code in WhatsApp > Linked devices > Link with phone number.";
      } catch (error) {
        result.textContent = error.message;
      }
    });
  </script>
</body>
</html>`;

function authorizePairing(req, res, next) {
  const expected = Buffer.from(config.pairingPageToken);
  if (!expected.length) {
    return res.status(503).json({ error: "Pairing page is disabled. Configure PAIRING_PAGE_TOKEN." });
  }

  const authorization = req.get("authorization") || "";
  const supplied = Buffer.from(authorization.replace(/^Bearer\s+/i, ""));
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return res.status(401).json({ error: "Invalid operator access token." });
  }
  next();
}

app.get("/pair", (_req, res) => {
  if (!config.pairingPageToken) {
    return res.status(404).send("Pairing page is not enabled.");
  }
  res.set({
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; form-action 'none'; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY"
  }).type("html").send(pairingPage);
});

app.get("/api/pairing/status", authorizePairing, (_req, res) => {
  res.set("Cache-Control", "no-store").json({
    ready: Boolean(pairingSession.qr && !pairingSession.connected && !pairingSession.pairingCodeRequested),
    connected: pairingSession.connected,
    pairingCode: pairingSession.pairingCode,
    qrVersion: pairingSession.qrVersion
  });
});

app.get("/api/pairing/qr", authorizePairing, async (_req, res) => {
  if (!pairingSession.qr || pairingSession.connected || pairingSession.pairingCodeRequested) {
    return res.status(409).json({ error: "QR code is not available yet. Wait for the bot to start pairing, then try again." });
  }
  try {
    const image = await QRCode.toDataURL(pairingSession.qr, { margin: 1, width: 320 });
    res.set("Cache-Control", "no-store").json({ image });
  } catch (error) {
    console.error("Could not generate pairing QR image:", error.message);
    res.status(500).json({ error: "Could not generate the QR code." });
  }
});

app.post("/api/pairing/code", authorizePairing, async (req, res) => {
  const phone = String(req.body?.phone || "").replace(/\D/g, "");
  if (phone.length < 8 || phone.length > 15) {
    return res.status(400).json({ error: "Enter a valid phone number with country code, using 8 to 15 digits." });
  }
  if (!pairingSession.sock || !pairingSession.qr || pairingSession.connected) {
    return res.status(409).json({ error: "Pairing is not ready yet. Wait for the bot to start pairing, then try again." });
  }
  if (pairingSession.pairingCodeRequested) {
    return res.status(409).json({ error: "A pairing code has already been requested. Use the existing code or restart pairing." });
  }

  const session = pairingSession;
  session.pairingCodeRequested = true;
  try {
    const code = await session.sock.requestPairingCode(phone);
    session.qr = null;
    session.pairingCode = code;
    console.log(`Pairing code generated: ${code}`);
    res.set("Cache-Control", "no-store").json({ code });
  } catch (error) {
    session.pairingCodeRequested = false;
    console.error("Pairing-code request failed:", error.message);
    res.status(500).json({ error: "Could not generate a pairing code. Wait a moment and try again." });
  }
});

app.get("/", (_req, res) => res.status(200).json({
  name: "MYSTER BOT",
  status: "running",
  connected: Boolean(global.mysterBotConnected)
}));
app.get("/health", (_req, res) => res.status(200).send("OK"));
app.listen(config.port, () => {
  console.log(`MYSTER BOT health server listening on port ${config.port}`);
});

const store = new BotStore(config.dataDir);

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState(config.authDir);
  const { version } = await fetchLatestBaileysVersion();

  const sock = makeWASocket({
    auth: state,
    version,
    logger: pino({ level: config.logLevel }),
    browser: ["MYSTER BOT", "Chrome", "1.0.0"],
    markOnlineOnConnect: config.markOnline,
    syncFullHistory: false
  });

  const session = {
    sock,
    qr: null,
    connected: false,
    pairingCodeRequested: false,
    pairingCode: null,
    qrVersion: 0
  };
  pairingSession = session;

  sock.ev.on("creds.update", saveCreds);
  registerHandlers(sock, store, config);

  sock.ev.on("connection.update", async update => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      session.qr = qr;
      session.qrVersion = ++pairingQrVersion;
      console.log("WhatsApp login QR generated.");
      qrcode.generate(qr, { small: true });
    }

    if (qr && config.pairingCode && config.ownerPhone &&
        !config.pairingPageToken && !session.pairingCodeRequested) {
      session.pairingCodeRequested = true;
      try {
        const code = await sock.requestPairingCode(config.ownerPhone);
        session.qr = null;
        session.pairingCode = code;
        console.log(`Pairing code: ${code}`);
      } catch (error) {
        session.pairingCodeRequested = false;
        console.error("Pairing-code request failed:", error.message);
      }
    }

    if (connection === "open") {
      session.connected = true;
      session.qr = null;
      global.mysterBotConnected = true;
      console.log("MYSTER BOT connected to WhatsApp.");
    }

    if (connection === "close") {
      session.connected = false;
      session.qr = null;
      global.mysterBotConnected = false;
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const shouldReconnect =
        statusCode !== DisconnectReason.loggedOut &&
        statusCode !== DisconnectReason.multideviceMismatch;

      if (shouldReconnect) {
        const delay = Math.min(config.reconnectBaseMs * (store.reconnects + 1), 30000);
        store.reconnects += 1;
        console.log(`Connection closed (${statusCode ?? "unknown"}). Reconnecting in ${delay}ms.`);
        setTimeout(startBot, delay);
      } else {
        console.error("WhatsApp session ended. Delete the auth directory to relink.");
      }
    }
  });
}

startBot().catch(error => {
  console.error("Fatal startup error:", error);
  process.exit(1);
});
