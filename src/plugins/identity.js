module.exports = {
  name: "MYSTER BOT identity",
  commands: ["myster"],
  async execute({ sock, jid, config }) {
    await sock.sendMessage(jid, {
      text: `🐆 ${config.botName} is a modular WhatsApp assistant powered by Baileys.`
    });
  }
};
