require("dotenv").config();

const express = require("express");
const pino = require("pino");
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

  sock.ev.on("creds.update", saveCreds);
  registerHandlers(sock, store, config);

  sock.ev.on("connection.update", async update => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      console.log("WhatsApp login QR generated.");
      qrcode.generate(qr, { small: true });
    }

    if (qr && config.pairingCode && config.ownerPhone) {
      try {
        const code = await sock.requestPairingCode(config.ownerPhone);
        console.log(`Pairing code: ${code}`);
      } catch (error) {
        console.error("Pairing-code request failed:", error.message);
      }
    }

    if (connection === "open") {
      global.mysterBotConnected = true;
      console.log("MYSTER BOT connected to WhatsApp.");
    }

    if (connection === "close") {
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
