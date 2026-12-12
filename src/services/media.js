const { YouTube } = require("youtube-sr");
const ytdl = require("ytdl-core");

async function search(query) {
  if (!query) throw new Error("Provide a search term.");
  const results = await YouTube.search(query, { type: "video", limit: 1 });
  if (!results.length) throw new Error("No results found.");
  return results[0];
}

async function getInfo(url) {
  if (!ytdl.validateURL(url)) throw new Error("Invalid YouTube URL.");
  return ytdl.getInfo(url);
}

module.exports = { search, getInfo };
