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
      antiLinkEnabled: Object.fromEntries(this.antiLinkEnabled)
    };
    fs.writeFileSync(this.settingsPath, JSON.stringify(state, null, 2));
  }

  setMapValue(map, key, value) {
    map.set(key, value);
    this.save();
  }
}

module.exports = BotStore;
