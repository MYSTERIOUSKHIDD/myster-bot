const fs = require("fs");
const path = require("path");
const ytdl = require("ytdl-core");
const { getText, isUrl, saveMedia, isOwner, isJidGroup, jidNormalizedUser } = require("./utils");
const { replyWithAi } = require("./services/ai");
const mediaService = require("./services/media");

function menu(config) {
  return `╔═══〔 ${config.botName} 🐆 〕═══╗

🤖 GENERAL
• .menu — Show this menu
• .ping — Test bot response
• .alive — Bot status
• .owner — Owner information
• .ai on/off — Toggle AI replies

🎵 MEDIA
• .play <name> — Search and send audio
• .video <name> — Search and send video link

👥 GROUP
• .groupinfo — Group details
• .welcome on/off — Toggle welcome/leave messages
• .kick @user — Remove mentioned member
• .promote @user — Promote mentioned member
• .demote @user — Demote mentioned member

📱 STATUS
• .savestatus — Save the latest viewed status
• .status — Status feature information

⚙️ MODE
• PUBLIC_MODE and owner settings are controlled through Railway variables.

╚════════════════════════════╝`;
}

async function getAdminState(sock, groupJid, senderJid) {
  const metadata = await sock.groupMetadata(groupJid);
  const normalizedSender = jidNormalizedUser(senderJid);
  const normalizedBot = jidNormalizedUser(sock.user.id);
  const participantSender = metadata.participants.find(p => jidNormalizedUser(p.id) === normalizedSender);
  const participantBot = metadata.participants.find(p => jidNormalizedUser(p.id) === normalizedBot);
  return {
    metadata,
    senderAdmin: Boolean(participantSender?.admin),
    botAdmin: Boolean(participantBot?.admin)
  };
}

function mentions(message) {
  return message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
}

async function streamBuffer(url) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const stream = ytdl(url, { filter: "audioonly", quality: "highestaudio" });
    stream.on("data", chunk => {
      chunks.push(chunk);
      if (Buffer.concat(chunks).length > 20 * 1024 * 1024) stream.destroy(new Error("Audio exceeds 20 MB."));
    });
    stream.on("end", () => resolve(Buffer.concat(chunks)));
    stream.on("error", reject);
  });
}

function registerHandlers(sock, store, config) {
  sock.ev.on("messages.upsert", async event => {
    if (event.type !== "notify") return;

    for (const message of event.messages) {
      if (!message?.message || !message.key?.remoteJid) continue;
      const jid = message.key.remoteJid;
      const sender = isJidGroup(jid)
        ? jidNormalizedUser(message.key.participant || message.participant || "")
        : jidNormalizedUser(message.key.participant || jid);

      if (jid === "status@broadcast") {
        if (config.saveStatuses) {
          const content = message.message;
          const mediaType = content.imageMessage ? "image" :
            content.videoMessage ? "video" :
            content.audioMessage ? "audio" : null;
          if (mediaType) {
            try {
              const saved = await saveMedia(content, mediaType, config.statusDir, sender || "status");
              if (saved) store.statusCache.set(jid, { message, saved });
            } catch (error) {
              console.error("Could not save status:", error.message);
            }
          }
        }
        continue;
      }

      if (message.key.fromMe) continue;

      const text = getText(message.message).trim();
      if (!text) continue;

      store.messageCache.set(message.key.id, message);
      if (store.messageCache.size > 500) {
        const oldest = store.messageCache.keys().next().value;
        store.messageCache.delete(oldest);
      }

      const owner = isOwner(sender, config);
      if (!config.publicMode && !owner) continue;

      const lower = text.toLowerCase();
      const [command, ...args] = text.split(/\s+/);
      const commandName = command.toLowerCase();
      const query = args.join(" ").trim();

      try {
        if (commandName === ".ping") {
          await sock.sendMessage(jid, { text: "🏓 Pong! MYSTER BOT is online." });
        } else if (commandName === ".menu") {
          await sock.sendMessage(jid, { text: menu(config) });
        } else if (commandName === ".alive") {
          await sock.sendMessage(jid, { text: `✅ ${config.botName} is alive and running.` });
        } else if (commandName === ".owner") {
          await sock.sendMessage(jid, {
            text: config.ownerNumber
              ? `👑 Owner: wa.me/${config.ownerNumber.split("@")[0]}`
              : "👑 Owner number is not configured."
          });
        } else if (commandName === ".ai" && lower.startsWith(".ai ")) {
          if (!owner) {
            await sock.sendMessage(jid, { text: "❌ Only the bot owner can change AI settings." });
          } else {
            const enabled = lower.endsWith("on");
            store.setMapValue(store.aiEnabled, jid, enabled);
            await sock.sendMessage(jid, {
              text: `🤖 AI replies ${enabled ? "enabled" : "disabled"}${isJidGroup(jid) ? " for this chat" : ""}.`
            });
          }
        } else if (commandName === ".welcome") {
          if (!owner && isJidGroup(jid)) {
            const admin = await getAdminState(sock, jid, sender);
            if (!admin.senderAdmin) throw new Error("Only group admins can use .welcome.");
          } else if (!owner) {
            throw new Error("Only the bot owner can change welcome settings.");
          }
          if (lower.endsWith("on") || lower.endsWith("off")) {
            const enabled = lower.endsWith("on");
            store.setMapValue(store.welcomeEnabled, jid, enabled);
            await sock.sendMessage(jid, { text: `👋 Welcome messages ${enabled ? "enabled" : "disabled"}.` });
          } else {
            await sock.sendMessage(jid, { text: "Usage: .welcome on or .welcome off" });
          }
        } else if (commandName === ".groupinfo") {
          if (!isJidGroup(jid)) throw new Error("This command only works in groups.");
          const { metadata } = await getAdminState(sock, jid, sender);
          await sock.sendMessage(jid, {
            text: `👥 *${metadata.subject}*\nMembers: ${metadata.participants.length}\nDescription: ${metadata.desc || "None"}`
          });
        } else if ([".kick", ".promote", ".demote"].includes(commandName)) {
          if (!isJidGroup(jid)) throw new Error("This command only works in groups.");
          const admin = await getAdminState(sock, jid, sender);
          if (!admin.senderAdmin && !owner) throw new Error("Only group admins can use this command.");
          if (!admin.botAdmin) throw new Error("Make MYSTER BOT a group admin first.");
          const targets = mentions(message.message);
          if (!targets.length) throw new Error(`Tag a member to ${commandName.slice(1)}.`);
          if (commandName === ".kick") await sock.groupParticipantsUpdate(jid, targets, "remove");
          if (commandName === ".promote") await sock.groupParticipantsUpdate(jid, targets, "promote");
          if (commandName === ".demote") await sock.groupParticipantsUpdate(jid, targets, "demote");
          await sock.sendMessage(jid, { text: `✅ ${commandName.slice(1)} completed.` });
        } else if (commandName === ".play") {
          if (!query) throw new Error("Usage: .play song name");
          const result = await mediaService.search(query);
          const url = result.url;
          await sock.sendMessage(jid, { text: `🔎 Found: *${result.title}*\n${url}\nDownloading audio...` });
          const buffer = await streamBuffer(url);
          await sock.sendMessage(jid, {
            audio: buffer,
            mimetype: "audio/mpeg",
            fileName: `${result.title}.mp3`
          });
        } else if (commandName === ".video") {
          if (!query) throw new Error("Usage: .video video name");
          const result = await mediaService.search(query);
          await sock.sendMessage(jid, {
            text: `🎬 *${result.title}*\n${result.duration ? `Duration: ${result.duration}\n` : ""}${result.url}`
          });
        } else if (commandName === ".savestatus") {
          const latest = store.statusCache.get(jid);
          if (!latest?.saved) throw new Error("View a status first, or status saving is disabled.");
          await sock.sendMessage(jid, { text: `💾 Status saved locally:\n${latest.saved}` });
        } else if (commandName === ".status") {
          await sock.sendMessage(jid, {
            text: "📱 Status support depends on WhatsApp privacy and Baileys events. MYSTER BOT saves eligible received statuses to the persistent data volume."
          });
        } else if (commandName.startsWith(".antilink")) {
          if (!isJidGroup(jid)) throw new Error("This command only works in groups.");
          if (!owner) {
            const admin = await getAdminState(sock, jid, sender);
            if (!admin.senderAdmin) throw new Error("Only group admins can change anti-link.");
          }
          if (lower.endsWith("on") || lower.endsWith("off")) {
            const enabled = lower.endsWith("on");
            store.setMapValue(store.antiLinkEnabled, jid, enabled);
            await sock.sendMessage(jid, { text: `🔗 Anti-link ${enabled ? "enabled" : "disabled"}.` });
          } else {
            await sock.sendMessage(jid, { text: "Usage: .antilink on or .antilink off" });
          }
        } else {
          const isGroup = isJidGroup(jid);
          const aiEnabled = store.aiEnabled.has(jid)
            ? store.aiEnabled.get(jid)
            : config.aiEnabled;
          if (!isGroup && aiEnabled) {
            const answer = await replyWithAi(config, text);
            await sock.sendMessage(jid, { text: answer });
          } else if (isGroup && aiEnabled) {
            const botMentioned = (message.message.extendedTextMessage?.contextInfo?.mentionedJid || [])
              .some(id => jidNormalizedUser(id) === jidNormalizedUser(sock.user.id));
            if (botMentioned) {
              const answer = await replyWithAi(config, text);
              await sock.sendMessage(jid, { text: answer, mentions: [sender] });
            }
          }
        }

        if (isJidGroup(jid) && text && isUrl(text)) {
          const enabled = store.antiLinkEnabled.has(jid)
            ? store.antiLinkEnabled.get(jid)
            : config.antiLinkEnabled;
          if (enabled) {
            const admin = await getAdminState(sock, jid, sender);
            if (!admin.senderAdmin && !owner) {
              await sock.sendMessage(jid, { delete: message.key });
              await sock.sendMessage(jid, {
                text: `🔗 Links are not allowed here, @${sender.split("@")[0]}.`,
                mentions: [sender]
              });
            }
          }
        }
      } catch (error) {
        console.error("Handler error:", error.message);
        await sock.sendMessage(jid, { text: `❌ ${error.message}` }).catch(() => {});
      }
    }
  });

  sock.ev.on("messages.update", async updates => {
    for (const update of updates) {
      const protocol = update.update?.message?.protocolMessage ||
        update.message?.protocolMessage;
      if (!protocol) continue;
      if (protocol.type !== 0) continue;

      const removedKey = protocol.key || update.key;
      const original = store.messageCache.get(removedKey?.id);
      if (!original || !config.saveAntiDelete) continue;

      fs.mkdirSync(config.deletedDir, { recursive: true });
      const text = getText(original.message);
      const file = path.join(config.deletedDir, `${removedKey.id || Date.now()}-${Date.now()}.txt`);
      fs.writeFileSync(file, `Deleted message\nFrom: ${original.key.participant || original.key.remoteJid}\nChat: ${original.key.remoteJid}\n\n${text || "[Media or unsupported message]"}`);
    }
  });

  sock.ev.on("group-participants.update", async update => {
    if (!store.welcomeEnabled.has(update.id) && !store.welcomeEnabled.has(update.id)) {
      const enabled = true;
      store.welcomeEnabled.set(update.id, enabled);
    }
    if (!store.welcomeEnabled.get(update.id)) return;

    for (const participant of update.participants) {
      const phone = participant.split("@")[0];
      if (update.action === "add") {
        await sock.sendMessage(update.id, {
          text: `👋 Welcome @${phone} to the group!`,
          mentions: [participant]
        });
      } else if (update.action === "remove") {
        await sock.sendMessage(update.id, {
          text: `👋 Goodbye @${phone}.`,
          mentions: [participant]
        });
      }
    }
  });

  sock.ev.on("calls.update", async calls => {
    for (const call of calls) {
      if (!["offer", "ringing"].includes(call.status)) continue;
      if (config.rejectCalls && typeof sock.rejectCall === "function") {
        try {
          await sock.rejectCall(call.id, call.from);
        } catch (error) {
          console.error("Could not reject call:", error.message);
        }
      }
      if (config.callResponse) {
        await sock.sendMessage(call.from, { text: config.callResponse }).catch(() => {});
      }
    }
  });
}

module.exports = { registerHandlers };
