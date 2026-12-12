const fs = require("fs");
const path = require("path");
const ytdl = require("ytdl-core");
const { getText, isUrl, saveMedia, isOwner, isJidGroup, jidNormalizedUser } = require("./utils");
const { replyWithAi } = require("./services/ai");
const mediaService = require("./services/media");
const PluginManager = require("./plugin-manager");

function menu(config) {
  return `╔═══〔 ${config.botName} 🐆 〕═══╗

🤖 GENERAL
• .menu — Show this menu
• .ping — Test bot response
• .alive — Bot status
• .myster — About MYSTER BOT
• .owner — Owner information
• .ai on/off — Toggle AI replies

🎵 MEDIA
• .play <name> — Search and send audio
• .video <name> — Search and send a short video

👥 GROUP
• .groupinfo — Group details
• .welcome on/off — Toggle welcome/leave messages
• .antilink on/off — Toggle anti-link protection
• .kick @user — Remove mentioned member
• .promote @user — Promote mentioned member
• .demote @user — Demote mentioned member
• .lock / .unlock — Restrict group settings

📱 STATUS · OWNER DM
• .savestatus — Get the latest saved status path
• .status — View the latest saved status
• .statusreact <emoji> — React to the latest status

⚙️ MODE
• .stats — Bot activity statistics (owner)
• .plugins — List plugins / reload (owner)
• .sessionid — Show the private session reference (owner)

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

async function streamBuffer(url, filter, maxBytes = 20 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    const stream = ytdl(url, {
      filter,
      quality: filter === "audioonly" ? "highestaudio" : "highest"
    });
    stream.on("data", chunk => {
      chunks.push(chunk);
      size += chunk.length;
      if (size > maxBytes) {
        stream.destroy(new Error(`Media exceeds ${Math.floor(maxBytes / (1024 * 1024))} MB.`));
      }
    });
    stream.on("end", () => resolve(Buffer.concat(chunks)));
    stream.on("error", reject);
  });
}

function latestStatus(store) {
  const statuses = [...store.statusCache.values()];
  return statuses.at(-1);
}

function registerHandlers(sock, store, config, pluginManager = new PluginManager(path.join(__dirname, "plugins")), sessionId = "") {
  sock.ev.on("messages.upsert", async event => {
    if (event.type !== "notify") return;

    for (const message of event.messages) {
      if (!message?.message || !message.key?.remoteJid) continue;
      const jid = message.key.remoteJid;
      const sender = isJidGroup(jid)
        ? jidNormalizedUser(message.key.participant || message.participant || "")
        : jidNormalizedUser(message.key.participant || jid);

      if (jid === "status@broadcast") {
        const content = message.message;
        const mediaType = content.imageMessage ? "image" :
          content.videoMessage ? "video" :
          content.audioMessage ? "audio" : null;
        const status = { message, saved: null, mediaType, text: getText(content) };
        store.statusCache.set(message.key.id || `${sender}-${Date.now()}`, status);
        while (store.statusCache.size > 50) {
          store.statusCache.delete(store.statusCache.keys().next().value);
        }

        if (config.saveStatuses && mediaType) {
          try {
            status.saved = await saveMedia(content, mediaType, config.statusDir, sender || "status");
          } catch (error) {
            console.error("Could not save status:", error.message);
          }
        }
        continue;
      }

      if (message.key.fromMe) continue;

      const text = getText(message.message).trim();
      if (!text) continue;
      store.recordMessage(text.startsWith("."));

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
        } else if (commandName === ".stats") {
          if (!owner) throw new Error("Only the bot owner can view bot statistics.");
          const stats = store.getStats();
          await sock.sendMessage(jid, {
            text: `📊 *${config.botName} statistics*\nMessages: ${stats.messages}\nCommands: ${stats.commands}\nUptime: ${Math.floor(stats.uptimeSeconds / 3600)}h ${Math.floor((stats.uptimeSeconds % 3600) / 60)}m\nReconnects: ${stats.reconnects}\nConnection: ${global.mysterBotConnected ? "connected" : "disconnected"}`
          });
        } else if (commandName === ".sessionid") {
          if (!owner) throw new Error("Only the bot owner can view the session reference.");
          if (isJidGroup(jid)) throw new Error("Use .sessionid in a private chat with MYSTER BOT.");
          await sock.sendMessage(jid, {
            text: `🔐 Private session reference: ${sessionId}\nThis is not the WhatsApp authentication data.`
          });
        } else if (commandName === ".plugins") {
          if (!owner) throw new Error("Only the bot owner can manage plugins.");
          if (query.toLowerCase() === "reload") {
            const loaded = pluginManager.reload();
            await sock.sendMessage(jid, { text: `✅ Reloaded ${loaded.length} plugin command(s).` });
          } else {
            const loaded = pluginManager.list();
            await sock.sendMessage(jid, {
              text: loaded.length
                ? `🧩 *Loaded plugin commands*\n${loaded.map(plugin => `• .${plugin.command} — ${plugin.plugin}`).join("\n")}\n\nUse .plugins reload to reload.`
                : "🧩 No plugin commands are installed. Use .plugins reload after adding trusted plugins."
            });
          }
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
          const buffer = await streamBuffer(url, "audioonly");
          await sock.sendMessage(jid, {
            audio: buffer,
            mimetype: "audio/mpeg",
            fileName: `${result.title}.mp3`
          });
        } else if (commandName === ".video") {
          if (!query) throw new Error("Usage: .video video name");
          const result = await mediaService.search(query);
          await sock.sendMessage(jid, { text: `🎬 Found: *${result.title}*\nDownloading video (20 MB maximum)...` });
          const buffer = await streamBuffer(
            result.url,
            format => format.hasAudio && format.hasVideo && format.container === "mp4"
          );
          await sock.sendMessage(jid, {
            video: buffer,
            mimetype: "video/mp4",
            fileName: `${result.title}.mp4`,
            caption: result.duration ? `🎬 ${result.title} · ${result.duration}` : `🎬 ${result.title}`
          });
        } else if (commandName === ".savestatus") {
          if (!owner || isJidGroup(jid)) throw new Error("Status files are available to the owner in a private chat only.");
          const latest = latestStatus(store);
          if (!latest?.saved) throw new Error("View a status first, or status saving is disabled.");
          await sock.sendMessage(jid, { text: `💾 Status saved locally:\n${latest.saved}` });
        } else if (commandName === ".status") {
          if (!owner || isJidGroup(jid)) throw new Error("Status viewing is available to the owner in a private chat only.");
          const latest = latestStatus(store);
          if (!latest) {
            throw new Error("No saved status is available. Status privacy and account delivery determine what MYSTER BOT can view.");
          }
          if (latest.text && !latest.mediaType) {
            await sock.sendMessage(jid, { text: `📱 Latest status:\n${latest.text}` });
            continue;
          }
          if (!latest.saved || !fs.existsSync(latest.saved)) {
            throw new Error("Status media saving is disabled or this status could not be saved.");
          }
          if (fs.statSync(latest.saved).size > 20 * 1024 * 1024) {
            throw new Error("The latest saved status is too large to forward (20 MB maximum).");
          }
          const media = fs.readFileSync(latest.saved);
          const mime = latest.message.message[`${latest.mediaType}Message`]?.mimetype ||
            (latest.mediaType === "image" ? "image/jpeg" : latest.mediaType === "video" ? "video/mp4" : "audio/mpeg");
          await sock.sendMessage(jid, {
            [latest.mediaType]: media,
            mimetype: mime,
            caption: `📱 Latest saved status · @${(latest.message.key.participant || "").split("@")[0]}`,
            mentions: [latest.message.key.participant].filter(Boolean)
          });
        } else if (commandName === ".statusreact") {
          if (!owner || isJidGroup(jid)) throw new Error("Status reactions are available to the owner in a private chat only.");
          const latest = latestStatus(store);
          if (!latest) throw new Error("No status is available to react to.");
          const emoji = query || "❤️";
          if (Array.from(emoji).length > 8) throw new Error("Provide one short reaction emoji.");
          await sock.sendMessage("status@broadcast", {
            react: { text: emoji, key: latest.message.key }
          });
          await sock.sendMessage(jid, { text: `✅ Reacted to the latest status with ${emoji}.` });
        } else if ([".lock", ".unlock"].includes(commandName)) {
          if (!isJidGroup(jid)) throw new Error("This command only works in groups.");
          const admin = await getAdminState(sock, jid, sender);
          if (!admin.senderAdmin && !owner) throw new Error("Only group admins can use this command.");
          if (!admin.botAdmin) throw new Error("Make MYSTER BOT a group admin first.");
          await sock.groupSettingUpdate(jid, commandName === ".lock" ? "locked" : "unlocked");
          await sock.sendMessage(jid, { text: `✅ Group settings ${commandName === ".lock" ? "locked" : "unlocked"}.` });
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
          const pluginHandled = commandName.startsWith(".") && await pluginManager.execute(commandName.slice(1), {
            sock,
            store,
            config,
            message,
            jid,
            sender,
            command: commandName,
            args,
            query,
            owner
          });
          if (!pluginHandled && commandName.startsWith(".")) {
            await sock.sendMessage(jid, { text: `❓ Unknown command: ${commandName}. Use .menu to see available commands.` });
          } else if (!pluginHandled) {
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
