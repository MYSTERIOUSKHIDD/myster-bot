const fs = require("fs");
const path = require("path");

class BotStore {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.settingsPath = path.join(dataDir, "settings.json");
    this.reconnects = 0;
    this.aiEnabled = new Map();
    this.welcomeEnabled = new Map();
    this.antiLinkEnabled = new Map();
    this.messageCache = new Map();
    this.statusCache = new Map();
    this.stats = {
      messages: 0,
      commands: 0,
      startedAt: Date.now()
    };
    fs.mkdirSync(this.dataDir, { recursive: true });
    this.load();
  }

  load() {
    if (!fs.existsSync(this.settingsPath)) return this.save();
    try {
      const state = JSON.parse(fs.readFileSync(this.settingsPath, "utf8"));
      this.restoreMap(this.aiEnabled, state.aiEnabled);
      this.restoreMap(this.welcomeEnabled, state.welcomeEnabled);
      this.restoreMap(this.antiLinkEnabled, state.antiLinkEnabled);
      this.stats.messages = Number(state.stats?.messages) || 0;
      this.stats.commands = Number(state.stats?.commands) || 0;
    } catch (error) {
      console.error("Could not read bot settings:", error.message);
    }
  }

  restoreMap(target, values) {
    if (!values || typeof values !== "object") return;
    for (const [key, value] of Object.entries(values)) target.set(key, Boolean(value));
  }

  save() {
    const state = {
      aiEnabled: Object.fromEntries(this.aiEnabled),
      welcomeEnabled: Object.fromEntries(this.welcomeEnabled),
      antiLinkEnabled: Object.fromEntries(this.antiLinkEnabled),
      stats: {
        messages: this.stats.messages,
        commands: this.stats.commands
      }
    };
    fs.writeFileSync(this.settingsPath, JSON.stringify(state, null, 2));
  }

  recordMessage(isCommand) {
    this.stats.messages += 1;
    if (isCommand) this.stats.commands += 1;
    if (this.stats.messages % 25 === 0) this.save();
  }

  getStats() {
    return {
      messages: this.stats.messages,
      commands: this.stats.commands,
      uptimeSeconds: Math.floor((Date.now() - this.stats.startedAt) / 1000),
      reconnects: this.reconnects
    };
  }

  setMapValue(map, key, value) {
    map.set(key, value);
    this.save();
  }
}

module.exports = BotStore;
