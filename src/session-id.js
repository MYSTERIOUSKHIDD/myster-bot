const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const SESSION_ID_PATTERN = /^MYSTER-[A-Za-z0-9_-]{32}$/;

function ensureSessionId(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  fs.chmodSync(dataDir, 0o700);
  const file = path.join(dataDir, "SESSION_ID");

  try {
    const stored = fs.readFileSync(file, "utf8").trim();
    if (!SESSION_ID_PATTERN.test(stored)) {
      throw new Error("Stored SESSION_ID is invalid; refusing to replace it.");
    }
    fs.chmodSync(file, 0o600);
    return stored;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  const sessionId = `MYSTER-${crypto.randomBytes(24).toString("base64url")}`;
  try {
    const descriptor = fs.openSync(file, "wx", 0o600);
    try {
      fs.writeFileSync(descriptor, `${sessionId}\n`);
      fs.fsyncSync(descriptor);
    } finally {
      fs.closeSync(descriptor);
    }
    return sessionId;
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    return ensureSessionId(dataDir);
  }
}

module.exports = { ensureSessionId };
