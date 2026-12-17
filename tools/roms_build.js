// Scan the ROM folders on the Deck over SSH and write roms.json (list of ROM games).
// Not part of the plugin build.
import { writeFileSync } from "node:fs";

const SYSTEMS = {
  gb: "Game Boy",
  gba: "Game Boy Advance",
  gbc: "Game Boy Color",
  gc: "GameCube",
  n3ds: "Nintendo 3DS",
  n64: "Nintendo 64",
  nds: "Nintendo DS",
  nes: "NES",
  ps3: "PS3",
  psp: "PSP",
  psx: "PS1",
  snes: "SNES",
  switch: "Switch",
};
const ROM_EXT = /\.(zip|7z|gb|gbc|gba|nds|3ds|cia|n64|z64|v64|nes|fds|sfc|smc|iso|rvz|wbfs|wia|xci|nsp|m3u|chd|pbp|cso|gcm|wad|a26|a52|a78|lnx|ngp|ngc|ws|wsc|vb|vec|col|int|min|pce|sg|md|smd|gen|32x|sms|gg|pico|z64)$/i;

const cmd = `cd "$HOME/Emulation/roms" && find . -mindepth 2 -maxdepth 2 ! -name '.*' -printf '%y\\t%p\\n'`;
const r = Bun.spawnSync(["ssh", "-o", "ConnectTimeout=8", "-o", "BatchMode=yes", "deck", cmd]);
if (r.exitCode !== 0) {
  console.error("ssh failed:", new TextDecoder().decode(r.stderr));
  process.exit(1);
}
const text = new TextDecoder().decode(r.stdout);

const OVERRIDES = {
  "The Legend of Zelda- Link's Awakening": "The Legend of Zelda: Link's Awakening",
  "The Legend of Zelda - Link's Awakening": "The Legend of Zelda: Link's Awakening",
  "Legend of Zelda A Link Between Worlds": "The Legend of Zelda: A Link Between Worlds",
  "The Legend of Zelda Links Awakening": "The Legend of Zelda: Link's Awakening (NSP)",
  "The Legend of Zelda Skyward Sword HD": "The Legend of Zelda: Skyward Sword HD",
  "Bayonetta Origins Cereza and the Lost Demon": "Bayonetta Origins: Cereza and the Lost Demon",
};

function cleanTitle(raw, isDir) {
  let t = raw;
  if (isDir) t = t.replace(/\.(m3u|iso)$/i, "");
  else t = t.replace(ROM_EXT, "");
  t = t.replace(/\.m3u$/i, "");
  t = t.replace(/\s*\([^)]*\)/g, "").replace(/\s*\[[^\]]*\]/g, "");
  const m = t.match(/^(.*), The( - |$)(.*)$/);
  if (m) t = ("The " + m[1] + m[2] + m[3]).trim();
  t = t.replace(/([a-z])- ([A-Z])/g, "$1 - $2");
  t = t.replace(/\s+/g, " ").trim();
  t = OVERRIDES[t] || t;
  return t;
}

const seen = new Set();
const roms = [];
for (const line of text.split(/\r?\n/)) {
  if (!line) continue;
  const [type, rel] = line.split("\t");
  const m = rel.match(/^\.\/([^/]+)\/([^/]+)$/);
  if (!m) continue;
  const sys = m[1];
  const name = m[2];
  if (!SYSTEMS[sys]) continue;
  if (type === "f" && !ROM_EXT.test(name)) continue; // skip systeminfo.txt, guides, scripts
  if (type !== "d" && type !== "f" && type !== "l") continue;
  if (type === "d" && !/\.(m3u|iso)$/i.test(name)) continue; // only disc folders with m3u/iso
  if (name.startsWith(".")) continue;
  const title = cleanTitle(name, type === "d");
  const key = sys + "\0" + title.toLowerCase();
  if (seen.has(key)) continue;
  seen.add(key);
  roms.push({ title, system: SYSTEMS[sys], folder: sys, file: rel });
}
roms.sort((a, b) => a.title.localeCompare(b.title, "en", { sensitivity: "base" }));
writeFileSync("tools/roms.json", JSON.stringify(roms, null, 1) + "\n");
const bySys = {};
for (const x of roms) bySys[x.system] = (bySys[x.system] || 0) + 1;
console.log("roms", roms.length, JSON.stringify(bySys));
for (const x of roms) console.log(" ", x.system + " | " + x.title);
