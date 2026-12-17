// Probe the installed Achiever backend through Decky Loader.
// Usage: bun tools/decky_probe.js [localPort]

const port = process.argv[2] || "1338";
const base = `http://127.0.0.1:${port}`;

const tokenResponse = await fetch(`${base}/auth/token`);
if (!tokenResponse.ok) {
  throw new Error(`Could not get Decky token: HTTP ${tokenResponse.status}`);
}
const token = (await tokenResponse.text()).trim();
const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?auth=${encodeURIComponent(token)}`);
await new Promise((resolve, reject) => {
  ws.addEventListener("open", resolve, { once: true });
  ws.addEventListener("error", () => reject(new Error("WebSocket connection failed")), { once: true });
});

let nextId = 1;
const pending = new Map();
function call(route, ...args) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ type: 0, id, route, args }));
  });
}
ws.addEventListener("message", (event) => {
  let msg;
  try {
    msg = JSON.parse(event.data);
  } catch {
    return;
  }
  if (msg.type === 1) {
    const p = pending.get(msg.id);
    pending.delete(msg.id);
    if (p) p.resolve(msg.result);
  } else if (msg.type === -1) {
    const p = pending.get(msg.id);
    pending.delete(msg.id);
    if (p) p.reject(new Error(msg.error?.error || JSON.stringify(msg.error)));
  }
});

try {
  const version = await call("updater/get_version_info");
  console.log("decky:", JSON.stringify(version?.current ?? version));
  const plugins = await call("loader/get_plugins");
  console.log("plugins:", JSON.stringify(Array.isArray(plugins) ? plugins.map((p) => p.name) : plugins));
  console.log("get_settings:", JSON.stringify(await call("loader/call_plugin_method", "Achiever", "get_settings")));
  for (const appid of [2552430, 2552431]) {
    const checklist = await call("loader/call_plugin_method", "Achiever", "get_checklist", appid, "");
    const data = checklist?.data;
    console.log(
      `get_checklist ${appid}:`,
      JSON.stringify(
        data
          ? {
              ok: checklist.ok,
              available: data.available,
              listId: data.listId,
              title: data.title,
              titles: (data.titles || []).map((t) => t.id),
              error: data.error,
              savePath: data.savePath,
              slot: data.slot,
              slots: data.slots,
              playtime: data.playtime,
              sections: data.sections?.length,
              rows: (data.sections || []).map((s) => `${s.id}:${s.done}/${s.total}`),
              warning: data.warning,
            }
          : checklist,
      ),
    );
  }
  const checklistSettings = await call("loader/call_plugin_method", "Achiever", "get_checklist", 2552430, "");
  console.log("checklist sample section:", JSON.stringify(checklistSettings?.data?.sections?.[0]?.items?.slice(0, 3) ?? null));
  console.log(
    "checklist list status:",
    JSON.stringify(await call("loader/call_plugin_method", "Achiever", "get_checklist_list_status", 2552430)),
  );
  console.log(
    "checklist search:",
    JSON.stringify(
      await call("loader/call_plugin_method", "Achiever", "search_checklist_games", "kingdom", 5),
    ),
  );
  console.log(
    "checklist library:",
    JSON.stringify(
      await call("loader/call_plugin_method", "Achiever", "get_checklist_library", [2552430]),
    ),
  );
  const state = await call("loader/call_plugin_method", "Achiever", "get_state", "markdown", false);
  console.log(
    "get_state:",
    JSON.stringify({
      ok: state?.ok,
      error: state?.error,
      games: state?.data?.summary?.all_games_total,
      statuses: state?.data?.summary?.status_counts,
    }),
  );
} catch (e) {
  console.error("probe failed:", e.message);
} finally {
  ws.close();
}
process.exit(0);
