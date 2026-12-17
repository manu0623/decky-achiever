// One-step refresh of the backlog data from the Steam Deck.
// 1. Copy the library export (backlog.csv) from the Deck over SSH.
// 2. Scan the ROM folders on the Deck (tools/roms_build.js -> tools/roms.json).
// 3. Fill metadata that is not cached yet from SteamSpy.
// 4. Rebuild backlog_detailed.csv (tools/backlog_build.js).
// 5. Write a summary of changes to tools/last_update.txt.
// Run from any folder: bun tools/update_backlog.js
import { readFileSync, writeFileSync, existsSync, renameSync, unlinkSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..");
process.chdir(ROOT);
const step = (name) => console.log("\n== " + name + " ==");
const run = (args) => Bun.spawnSync(args, { stdout: "inherit", stderr: "inherit" }).exitCode;

function parseCsv(text) {
  const rows = [];
  let row = [], field = "", inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
      else field += c;
    } else if (c === '"') inQ = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); if (row.length > 1) rows.push(row); row = []; field = ""; }
    else if (c !== "\r") field += c;
  }
  if (field.length || row.length) { row.push(field); if (row.length > 1) rows.push(row); }
  const head = rows.shift() || [];
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}

const notes = [];
const stamp = new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";

// 1. Library export from the Deck.
step("Library list from Deck");
let libOk = false;
const r = Bun.spawnSync(["ssh", "-o", "ConnectTimeout=8", "-o", "BatchMode=yes", "deck", 'cat "$HOME/Documents/Deck Companion/backlog.csv"']);
if (r.exitCode === 0) {
  const text = new TextDecoder().decode(r.stdout);
  if (text.startsWith("appid,name,")) {
    writeFileSync("backlog.csv.new", text);
    renameSync("backlog.csv.new", "backlog.csv");
    libOk = true;
    console.log("backlog.csv updated:", text.trimEnd().split("\n").length - 1, "lines");
  } else notes.push("Deck sent an empty or bad backlog.csv; kept the old file.");
} else {
  const err = new TextDecoder().decode(r.stderr).trim().split("\n")[0] || "no error text";
  notes.push("Could not reach the Deck (" + err + "); kept the old backlog.csv.");
}
if (!libOk) console.log(notes[notes.length - 1]);

// Remember old rows to report what changed.
const oldRows = existsSync("backlog_detailed.csv")
  ? parseCsv(readFileSync("backlog_detailed.csv", "utf8"))
  : [];
const key = (x) => x.System + "|" + x.Title;

// 2. ROM scan.
step("Scan ROMs on Deck");
const oldRoms = existsSync("tools/roms.json") ? readFileSync("tools/roms.json", "utf8") : null;
if (run([process.execPath, "tools/roms_build.js"]) !== 0) {
  if (oldRoms !== null) writeFileSync("tools/roms.json", oldRoms);
  notes.push("ROM scan failed; kept the old tools/roms.json.");
} else if (oldRoms !== null) {
  const before = new Set(JSON.parse(oldRoms).map((x) => x.system + "|" + x.title));
  const after = JSON.parse(readFileSync("tools/roms.json", "utf8"));
  const newRoms = after.filter((x) => !before.has(x.system + "|" + x.title)).map((x) => x.title);
  if (newRoms.length) notes.push("New ROMs without metadata: " + newRoms.join("; "));
}

// 3. SteamSpy for appids not cached yet.
step("SteamSpy metadata");
if (run([process.execPath, "tools/steamspy_enrich.js"]) !== 0) notes.push("SteamSpy enrich step failed; used cached data only.");

// 4. Rebuild the detailed CSV.
step("Build backlog_detailed.csv");
if (run([process.execPath, "tools/backlog_build.js"]) !== 0) {
  notes.push("Build failed; backlog_detailed.csv was not updated.");
  writeFileSync("tools/last_update.txt", stamp + "\n" + notes.join("\n") + "\n");
  console.error("\nUPDATE FAILED");
  process.exit(1);
}

// 5. Summary of changes.
const newRows = parseCsv(readFileSync("backlog_detailed.csv", "utf8"));
// Number repeated titles so two rows with the same title do not hide each other.
const withKey = (rows) => {
  const count = {};
  return rows.map((x) => {
    const k = key(x);
    count[k] = (count[k] || 0) + 1;
    return { x, k: k + "#" + count[k] };
  });
};
const oldList = withKey(oldRows);
const newList = withKey(newRows);
const oldMap = new Map(oldList.map((e) => [e.k, e.x]));
const newMap = new Map(newList.map((e) => [e.k, e.x]));
const added = newList.filter((e) => !oldMap.has(e.k)).map((e) => e.x);
const removed = oldList.filter((e) => !newMap.has(e.k)).map((e) => e.x);
const changed = newList.filter((e) => {
  const o = oldMap.get(e.k);
  if (!o) return false;
  return ["Publisher", "Developer", "Year", "Genre", "Status", "Playtime (h)", "Last played", "Installed"].some((k) => String(o[k] ?? "") !== String(e.x[k] ?? ""));
});
const blankNew = newList.filter((e) => {
  if (oldMap.has(e.k)) return false;
  return ["Publisher", "Developer", "Year", "Genre"].some((k) => !e.x[k]);
}).map((e) => e.x);

const lines = [
  "Last update: " + stamp,
  "Rows: " + newRows.length + " (added " + added.length + ", removed " + removed.length + ", changed " + changed.length + ")",
  ...added.map((x) => "  + [" + x.System + "] " + x.Title),
  ...removed.map((x) => "  - [" + x.System + "] " + x.Title),
  ...blankNew.map((x) => "  ! missing metadata: [" + x.System + "] " + x.Title + " (" + ["Publisher", "Developer", "Year", "Genre"].filter((k) => !x[k]).join(", ") + ")"),
  ...notes,
];
writeFileSync("tools/last_update.txt", lines.join("\n") + "\n");
console.log("\n== Summary ==");
console.log(lines.join("\n"));
console.log("\nThe sheet artifact does not change by itself. Ask in Freebuff chat: \"Sync the backlog sheet\".");
