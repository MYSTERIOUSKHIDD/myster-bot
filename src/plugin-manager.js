const fs = require("fs");
const path = require("path");

const BUILTIN_COMMANDS = new Set([
  "ai", "alive", "antilink", "demote", "groupinfo", "kick", "lock",
  "menu", "owner", "ping", "play", "plugins", "promote", "savestatus",
  "sessionid", "stats", "status", "statusreact", "unlock", "video", "welcome"
]);

class PluginManager {
  constructor(directory) {
    this.directory = directory;
    this.commands = new Map();
    fs.mkdirSync(this.directory, { recursive: true });
    this.reload();
  }

  reload() {
    const next = new Map();
    const files = fs.readdirSync(this.directory)
      .filter(file => file.endsWith(".js"))
      .sort();

    for (const file of files) {
      const location = path.join(this.directory, file);
      delete require.cache[require.resolve(location)];
      const plugin = require(location);
      if (!plugin || typeof plugin.name !== "string" ||
          !Array.isArray(plugin.commands) || typeof plugin.execute !== "function") {
        throw new Error(`Plugin ${file} must export name, commands, and execute().`);
      }

      for (const command of plugin.commands) {
        const name = String(command).replace(/^\./, "").toLowerCase();
        if (!/^[a-z0-9_-]+$/.test(name)) {
          throw new Error(`Plugin ${file} has an invalid command name: ${command}`);
        }
        if (BUILTIN_COMMANDS.has(name)) {
          throw new Error(`Plugin ${file} cannot override built-in command .${name}.`);
        }
        if (next.has(name)) throw new Error(`Duplicate plugin command: .${name}`);
        next.set(name, { name: plugin.name, execute: plugin.execute });
      }
    }

    this.commands = next;
    return this.list();
  }

  list() {
    return [...this.commands.entries()].map(([command, plugin]) => ({
      command,
      plugin: plugin.name
    }));
  }

  async execute(command, context) {
    const plugin = this.commands.get(command.replace(/^\./, "").toLowerCase());
    if (!plugin) return false;
    await plugin.execute(context);
    return true;
  }
}

module.exports = PluginManager;
