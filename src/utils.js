const { downloadContentFromMessage, isJidGroup, jidNormalizedUser } = require("@whiskeysockets/baileys");
const fs = require("fs");
const path = require("path");

function getText(message) {
  if (!message) return "";
  return message.conversation ||
    message.extendedTextMessage?.text ||
    message.imageMessage?.caption ||
    message.videoMessage?.caption ||
    "";
}

function isUrl(text) {
  return /https?:\/\/[^\s]+|chat\.whatsapp\.com\/[^\s]+|wa\.me\/[^\s]+/i.test(text);
}

async function saveMedia(message, mediaType, directory, baseName) {
  const mediaContent = message[`${mediaType}Message`];
  if (!mediaContent) return null;

  fs.mkdirSync(directory, { recursive: true });
  const stream = await downloadContentFromMessage(mediaContent, mediaType);
  const ext = mediaContent.mimetype?.split("/")[1]?.split(";")[0] || "bin";
  const safeBase = String(baseName).replace(/[^a-zA-Z0-9_.-]/g, "-");
  const output = path.join(directory, `${safeBase}-${Date.now()}.${ext}`);
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  fs.writeFileSync(output, Buffer.concat(chunks));
  return output;
}

function ownerJids(config) {
  const owners = [];
  if (config.ownerNumber) owners.push(jidNormalizedUser(config.ownerNumber));
  for (const jid of config.ownerNumbers) owners.push(jidNormalizedUser(jid));
  return [...new Set(owners)];
}

function isOwner(jid, config) {
  if (!jid) return false;
  return ownerJids(config).includes(jidNormalizedUser(jid));
}

module.exports = { getText, isUrl, saveMedia, isOwner, isJidGroup, jidNormalizedUser };
