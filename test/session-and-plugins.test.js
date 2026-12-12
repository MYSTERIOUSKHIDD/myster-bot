const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const PluginManager = require("../src/plugin-manager");
const { ensureSessionId } = require("../src/session-id");
const BotStore = require("../src/store");

function temporaryDirectory(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "myster-bot-test-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
}

test("SESSION_ID is generated once and stored with private permissions", t => {
  const directory = temporaryDirectory(t);
  const sessionId = ensureSessionId(directory);

  assert.match(sessionId, /^MYSTER-[A-Za-z0-9_-]{32}$/);
  assert.equal(ensureSessionId(directory), sessionId);
  assert.equal(fs.readFileSync(path.join(directory, "SESSION_ID"), "utf8").trim(), sessionId);
  assert.equal(fs.statSync(directory).mode & 0o777, 0o700);
  assert.equal(fs.statSync(path.join(directory, "SESSION_ID")).mode & 0o777, 0o600);
});

test("plugin manager loads and reloads trusted command modules", async t => {
  const directory = temporaryDirectory(t);
  const pluginFile = path.join(directory, "hello.js");
  fs.writeFileSync(pluginFile, `module.exports = {
    name: "test plugin",
    commands: ["hello"],
    async execute({ result }) { result.value = "first"; }
  };`);

  const manager = new PluginManager(directory);
  const result = { value: "" };
  assert.deepEqual(manager.list(), [{ command: "hello", plugin: "test plugin" }]);
  assert.equal(await manager.execute("hello", { result }), true);
  assert.equal(result.value, "first");

  fs.writeFileSync(pluginFile, `module.exports = {
    name: "reloaded plugin",
    commands: ["hello"],
    async execute({ result }) { result.value = "reloaded"; }
  };`);
  manager.reload();
  await manager.execute(".HELLO", { result });
  assert.equal(result.value, "reloaded");
  assert.equal(await manager.execute("missing", { result }), false);

  fs.writeFileSync(path.join(directory, "reserved.js"), `module.exports = {
    name: "reserved",
    commands: ["ping"],
    async execute() {}
  };`);
  assert.throws(() => manager.reload(), /cannot override built-in command/);
  assert.equal(manager.list()[0].command, "hello");
});

test("bot activity counters survive settings reloads", t => {
  const directory = temporaryDirectory(t);
  const store = new BotStore(directory);
  for (let index = 0; index < 25; index += 1) {
    store.recordMessage(index % 2 === 0);
  }
  assert.equal(store.getStats().messages, 25);
  assert.equal(store.getStats().commands, 13);

  const restored = new BotStore(directory);
  assert.equal(restored.getStats().messages, 25);
  assert.equal(restored.getStats().commands, 13);
});
