// Fill missing Steam metadata from SteamSpy (developer, publisher, genre).
// Cache lives in the OS temp folder. Not part of the plugin build.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const steamPath = join(tmpdir(), "dc_steam_meta_cache.json");
const spyPath = join(tmpdir(), "dc_steamspy_cache.json");
const steam = existsSync(steamPath) ? JSON.parse(readFileSync(steamPath, "utf8")) : {};
const spy = existsSync(spyPath) ? JSON.parse(readFileSync(spyPath, "utf8")) : {};

const raw = readFileSync("backlog.csv", "utf8");
const ids = [...new Set(raw.split(/\r?\n/).slice(1).map((l) => l.split(",")).filter((r) => r[2] === "steam").map((r) => r[0]))];
const todo = ids.filter((id) => !(steam[id]?.ok) && !(id in spy));
const total = todo.length;
console.log("need", total, "spy cached", ids.filter((id) => id in spy).length);
let done = 0;
const t0 = Date.now();
async function fetchOne(id) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(`https://steamspy.com/api.php?request=appdetails&appid=${id}`, { signal: AbortSignal.timeout(15000) });
      if (r.status === 429 || r.status >= 500) { await Bun.sleep(2000 * (attempt + 1)); continue; }
      const j = await r.json();
      if (!j || !j.name) return { ok: false };
      return { ok: true, name: j.name || "", dev: j.developer || "", pub: j.publisher || "", genre: j.genre || "" };
    } catch { await Bun.sleep(500); }
  }
  return { ok: false };
}
let stopped = false;
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { stopped = true; writeFileSync(spyPath, JSON.stringify(spy)); process.exit(1); });
async function worker() {
  while (todo.length && !stopped) {
    const id = todo.shift();
    spy[id] = await fetchOne(id);
    done++;
    if (done % 25 === 0) {
      console.log("spy", done, "/", total, "elapsed", Math.round((Date.now() - t0) / 1000) + "s");
      writeFileSync(spyPath, JSON.stringify(spy));
    }
    await Bun.sleep(120);
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
writeFileSync(spyPath, JSON.stringify(spy));
console.log("spy done in", Math.round((Date.now() - t0) / 1000) + "s", "ok", Object.values(spy).filter((v) => v.ok).length, "failed", Object.values(spy).filter((v) => !v.ok).length);
