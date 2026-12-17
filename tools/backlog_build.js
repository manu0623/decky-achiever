// Build backlog_detailed.csv from backlog.csv + caches (no network if cache is complete).
// Sources: IStoreBrowseService GetItems (pub/dev/year), Steam appdetails (genre, some pub/dev/year), SteamSpy (genre, pub/dev).
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ROM_META } from "./roms_meta.js";

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false;
      } else field += c;
    } else if (c === '"') inQ = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); field = ""; if (row.length > 1) rows.push(row); row = []; }
    else if (c !== "\r") field += c;
  }
  if (field.length || row.length) { row.push(field); if (row.length > 1) rows.push(row); }
  const head = rows.shift();
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}
const csvCell = (v) => {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
const load = (name) => {
  const p = join(tmpdir(), name);
  return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : {};
};

const games = parseCsv(readFileSync("backlog.csv", "utf8"));
const ids = [...new Set(games.filter((g) => g.source === "steam").map((g) => g.appid))];
const itemsPath = join(tmpdir(), "dc_steam_items_cache.json");
const items = load("dc_steam_items_cache.json");

const missing = ids.filter((id) => !(id in items));
if (missing.length) {
  console.log("fetching store items for", missing.length, "appids");
  for (let i = 0; i < missing.length; i += 200) {
    const chunk = missing.slice(i, i + 200);
    const body = {
      ids: chunk.map((a) => ({ appid: Number(a) })),
      context: { language: "english", country_code: "US" },
      data_request: { include_basic_info: true, include_release: true },
    };
    const r = await fetch("https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=" + encodeURIComponent(JSON.stringify(body)), { signal: AbortSignal.timeout(20000) });
    const j = await r.json();
    for (const it of j.response?.store_items || []) {
      const d = it.release?.steam_release_date || it.release?.original_release_date;
      const year = d ? String(new Date(d * 1000).getUTCFullYear()) : "";
      items[String(it.appid ?? it.id)] = it.success
        ? {
            ok: true,
            dev: (it.basic_info?.developers || []).map((x) => x.name).join(", "),
            pub: (it.basic_info?.publishers || []).map((x) => x.name).join(", "),
            year,
          }
        : { ok: false };
    }
    console.log("batch", i / 200 + 1, "got", (j.response?.store_items || []).length);
    writeFileSync(itemsPath, JSON.stringify(items));
  }
}

const steam = load("dc_steam_meta_cache.json");
const spy = load("dc_steamspy_cache.json");
const decodeHtml = (s) => String(s || "")
  .replace(/&amp;/gi, "&")
  .replace(/&quot;/gi, '"')
  .replace(/&#0?39;|&#x27;|&apos;/gi, "'")
  .replace(/&lt;/gi, "<")
  .replace(/&gt;/gi, ">")
  .replace(/&nbsp;/gi, " ")
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
const clean = (s) => decodeHtml(String(s || "").replace(/^'/, "")).trim();

// Steam apps that are tools, not games (Proton, runtimes, servers, SDKs, editors, soundtracks, videos).
const STEAM_TOOL = /proton|steam linux runtime|legacy steam runtime|steamworks|steamvr|steam 360 video player|dedicated server|\bserver\b|test server|\bsdk\b|authoring tools|mod tools|modding tools|modding manager|mod uploader|workshop tool|workshop upload tool|creation kit|map editor|\beditor\b|development kit|benchmark tool|soundtrack|bonus content|official score|mortal kombat: legacy|modding tools content|geck - new vegas|\bruntime\b|\bfex\b|ubisoft connect services|playtest server|retroarch|level creator|developer tools|dedserver|sixense/i;
// Steam apps whose main genre says software, not a game.
const SOFTWARE_GENRE = /utilities|animation & modeling|design & illustration|photo editing|video production|audio production|software training|game development/i;
// Non-Steam shortcuts that are emulators or frontends, not games.
const SHORTCUT_TOOL = /azahar|citron|dolphin|duckstation|\beden\b|emulationstation|pcsx2|ppsspp|retroarch|rpcs3|ryujinx|shadps4|yuzu/i;

const STATUS = { completed: "Completed", playing: "Playing", backlog: "Backlog", not_played: "Not played", on_hold: "On hold", dropped: "Dropped" };
const removedTools = [];
const rows = games.flatMap((g) => {
  if (g.source === "steam" && STEAM_TOOL.test(g.name)) { removedTools.push(g.name); return []; }
  if (g.source !== "steam" && SHORTCUT_TOOL.test(g.name)) { removedTools.push(g.name); return []; }
  const it = g.source === "steam" ? items[g.appid] : null;
  const st = g.source === "steam" ? steam[g.appid] : null;
  const sp = g.source === "steam" ? spy[g.appid] : null;
  const dev = clean((it?.ok && it.dev) || (st?.ok && st.dev) || (sp?.ok && sp.dev));
  const pub = clean((it?.ok && it.pub) || (st?.ok && st.pub) || (sp?.ok && sp.pub));
  const year = (it?.ok && it.year) || (st?.ok && st.year) || "";
  const genre = clean((st?.ok && st.genre) || (sp?.ok && sp.genre));
  if (SOFTWARE_GENRE.test(genre)) { removedTools.push(g.name); return []; }
  const played = Number(g.playtime_minutes || 0) / 60;
  return [{
    Title: clean(g.name),
    System: g.source === "steam" ? "Steam" : "Non-Steam",
    Publisher: pub,
    Developer: dev,
    Year: year,
    Medium: g.source === "steam" ? "Digital" : "Shortcut",
    Status: STATUS[g.status] || g.status,
    Genre: genre,
    "Playtime (h)": played.toFixed(1),
    "Last played": g.last_played || "",
    Installed: g.installed === "true" ? "Yes" : "No",
  }];
});
console.log("removed tools", removedTools.length);

// ROMs scanned from the Deck (tools/roms.json).
if (existsSync("tools/roms.json")) {
  const roms = JSON.parse(readFileSync("tools/roms.json", "utf8"));
  for (const r of roms) {
    const meta = ROM_META[r.system + "|" + r.title];
    rows.push({
      Title: clean(r.title),
      System: r.system,
      Publisher: meta ? meta[1] : "",
      Developer: meta ? meta[2] : "",
      Year: meta ? String(meta[0]) : "",
      Medium: "ROM",
      Status: "Not played",
      Genre: meta ? meta[3] : "",
      "Playtime (h)": "0.0",
      "Last played": "",
      Installed: "Yes",
    });
  }
  console.log("roms without metadata", roms.filter((r) => !ROM_META[r.system + "|" + r.title]).length);
  console.log("roms added", roms.length);
}
rows.sort((a, b) => a.Title.localeCompare(b.Title, "en", { sensitivity: "base" }));

const header = Object.keys(rows[0]);
const out = [header.join(","), ...rows.map((r) => header.map((h) => csvCell(r[h])).join(","))].join("\n") + "\n";
writeFileSync("backlog_detailed.csv", out);
console.log("rows", rows.length, "bytes", out.length);
console.log("missing publisher", rows.filter((r) => !r.Publisher).length, "missing year", rows.filter((r) => !r.Year).length, "missing developer", rows.filter((r) => !r.Developer).length, "missing genre", rows.filter((r) => !r.Genre).length);
const statusCounts = {};
for (const r of rows) statusCounts[r.Status] = (statusCounts[r.Status] || 0) + 1;
console.log("status", JSON.stringify(statusCounts));
