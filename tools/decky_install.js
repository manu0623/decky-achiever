// Install a plugin ZIP through Decky Loader's local websocket.
// Usage: bun tools/decky_install.js <localPort> install <deckZipPath>
//        bun tools/decky_install.js <localPort> restart

const port = process.argv[2] || "1338";
const action = process.argv[3] || "install";
const zipPath = process.argv[4] || "/tmp/AchievementGuide.zip";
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
let resolvePrompt;
const promptSeen = new Promise((resolve) => {
  resolvePrompt = resolve;
});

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
  if (msg.type === 5) {
    console.log(`event ${msg.event} ${JSON.stringify(msg.args)}`);
    if (msg.event === "loader/add_plugin_install_prompt" && resolvePrompt) {
      resolvePrompt(msg.args[2]);
    }
  } else if (msg.type === 1) {
    const p = pending.get(msg.id);
    pending.delete(msg.id);
    if (p) p.resolve(msg.result);
  } else if (msg.type === -1) {
    const p = pending.get(msg.id);
    pending.delete(msg.id);
    if (p) p.reject(new Error(msg.error?.error || JSON.stringify(msg.error)));
  }
});

ws.addEventListener("close", () => {
  for (const entry of pending.values()) entry.reject(new Error("WebSocket closed"));
  pending.clear();
});

if (action === "install") {
  console.log("installing", zipPath);
  const installResult = await call(
    "utilities/install_plugin",
    `file://${zipPath}`,
    "Achiever",
    "dev",
    "",
    0,
  );
  console.log("install_plugin returned", JSON.stringify(installResult));
  const requestId = await Promise.race([
    promptSeen,
    new Promise((_, reject) => setTimeout(() => reject(new Error("No install prompt event received")), 20000)),
  ]);
  console.log("confirming install request", requestId);
  try {
    const confirmResult = await Promise.race([
      call("utilities/confirm_plugin_install", requestId),
      new Promise((_, reject) => setTimeout(() => reject(new Error("confirm reply timed out")), 30000)),
    ]);
    console.log("confirm returned", JSON.stringify(confirmResult));
  } catch (e) {
    console.log("confirm wait ended:", e.message);
  }
} else if (action === "restart") {
  try {
    console.log("calling updater/do_restart");
    const result = await call("updater/do_restart");
    console.log("restart returned", JSON.stringify(result));
  } catch (e) {
    console.log("restart call ended:", e.message);
  }
}

ws.close();
process.exit(0);
