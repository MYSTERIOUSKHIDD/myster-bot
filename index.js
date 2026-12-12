
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason
} = require("@whiskeysockets/baileys");

const pino = require("pino");

async function startBot() {
  const { state, saveCreds } =
    await useMultiFileAuthState("./auth_info");

  const sock = makeWASocket({
    auth: state,
    logger: pino({ level: "silent" }),
    browser: ["MYSTER BOT", "Chrome", "1.0.0"]
  });

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      console.log("Scan the QR code using WhatsApp Linked Devices.");
      require("qrcode-terminal").generate(qr, { small: true });
    }

    if (connection === "open") {
      console.log("MYSTER BOT CONNECTED!");
    }

    if (connection === "close") {
      const code = lastDisconnect?.error?.output?.statusCode;

      if (code !== DisconnectReason.loggedOut) {
        startBot();
      } else {
        console.log("Session logged out. Relink WhatsApp.");
      }
    }
  });

  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;

    for (const msg of messages) {
      if (!msg.message || msg.key.fromMe) continue;

      const jid = msg.key.remoteJid;
      if (!jid || jid === "status@broadcast") continue;

      const text =
        msg.message.conversation ||
        msg.message.extendedTextMessage?.text || "";

      const command = text.trim().toLowerCase();

      if (command === ".ping") {
        await sock.sendMessage(jid, {
          text: "🐆 MYSTER BOT is online!"
        });
      }

      else if (command === ".menu") {
        await sock.sendMessage(jid, {
          text: `🐆 MYSTER BOT

Available commands:

.ping - Check bot status
.menu - Show commands
.alive - Check if bot is active

More features coming soon!`
        });
      }

      else if (command === ".alive") {
        await sock.sendMessage(jid, {
          text: "MYSTER BOT is alive and running! 🐆"
        });
      }
    }
  });
}

startBot().catch(console.error);
