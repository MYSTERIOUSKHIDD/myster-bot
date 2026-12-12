const path = require("path");

function digits(value) {
  return String(value || "").replace(/\D/g, "");
}

function jid(value) {
  const phone = digits(value);
  return phone ? `${phone}@s.whatsapp.net` : "";
}

function list(value) {
  return (value || "").split(",").map(digits).filter(Boolean);
}

const dataDir = process.env.DATA_DIR || "/data";
const authDir = process.env.AUTH_DIR || path.join(dataDir, "auth");
const ownerPhone = digits(process.env.OWNER_NUMBER);

module.exports = {
  botName: process.env.BOT_NAME || "MYSTER BOT",
  ownerPhone,
  ownerNumber: jid(ownerPhone),
  ownerNumbers: list(process.env.OWNER_NUMBERS).map(jid).filter(Boolean),
  publicMode: (process.env.PUBLIC_MODE || "true").toLowerCase() === "true",
  aiEnabled: (process.env.AI_ENABLED || "true").toLowerCase() === "true",
  aiApiUrl: process.env.AI_API_URL || "https://api.openai.com/v1/chat/completions",
  aiApiKey: process.env.AI_API_KEY || "",
  aiModel: process.env.AI_MODEL || "gpt-4o-mini",
  aiSystemPrompt: process.env.AI_SYSTEM_PROMPT ||
    "You are MYSTER BOT, a helpful, concise, friendly WhatsApp assistant.",
  pairingCode: (process.env.PAIRING_CODE || "false").toLowerCase() === "true",
  pairingPageToken: process.env.PAIRING_PAGE_TOKEN || "",
  port: Number(process.env.PORT || 3000),
  dataDir,
  authDir,
  statusDir: process.env.STATUS_DIR || path.join(dataDir, "status"),
  deletedDir: process.env.DELETED_DIR || path.join(dataDir, "deleted"),
  logLevel: process.env.LOG_LEVEL || "silent",
  markOnline: (process.env.MARK_ONLINE || "false").toLowerCase() === "true",
  reconnectBaseMs: Number(process.env.RECONNECT_BASE_MS || 3000),
  antiLinkEnabled: (process.env.ANTI_LINK_DEFAULT || "true").toLowerCase() === "true",
  rejectCalls: (process.env.REJECT_CALLS || "true").toLowerCase() === "true",
  callResponse: process.env.CALL_RESPONSE ||
    "This number is managed by MYSTER BOT and does not accept calls.",
  saveStatuses: (process.env.SAVE_STATUSES || "true").toLowerCase() === "true",
  saveAntiDelete: (process.env.SAVE_ANTI_DELETE || "true").toLowerCase() === "true"
};
