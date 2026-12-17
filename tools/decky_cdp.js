// Talk to the Steam client UI through the local CEF debug port.
// Usage: bun tools/decky_cdp.js <port> <eval|list|shot> [targetTitle] [fileOrExpression]
// Set up the tunnel first: ssh -N -L 18080:127.0.0.1:8080 deck

const port = process.argv[2] || "18080";
const action = process.argv[3] || "list";
const targetTitle = process.argv[4] || "SharedJSContext";
const arg = process.argv[5] || "";

const base = `http://127.0.0.1:${port}`;
const list = await (await fetch(`${base}/json/list`)).json();

if (action === "list") {
  for (const t of list) {
    console.log(t.id, JSON.stringify(t.title), t.url.slice(0, 100));
  }
  process.exit(0);
}

const target = list.find((t) => t.title === targetTitle) || list.find((t) => t.title.includes(targetTitle));
if (!target) {
  console.error("target not found", targetTitle);
  process.exit(1);
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener("open", resolve, { once: true });
  ws.addEventListener("error", reject, { once: true });
});
let nextId = 1;
const pending = new Map();
ws.addEventListener("message", (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(JSON.stringify(msg.error)));
    else resolve(msg.result);
  }
});
function send(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

try {
  if (action === "eval") {
    const expression = arg || "1+1";
    const res = await send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
      replMode: true,
    });
    console.log(JSON.stringify(res.result?.value ?? res.result ?? res, null, 2));
  } else if (action === "shot") {
    const out = arg || "/tmp/deck_shot.jpg";
    const res = await send("Page.captureScreenshot", { format: "jpeg", quality: 85 });
    const bytes = Buffer.from(res.data, "base64");
    await Bun.write(out, bytes);
    console.log("wrote", out, bytes.length);
  } else if (action === "source") {
    const res = await send("Debugger.enable");
    console.log(JSON.stringify(res));
  }
} finally {
  ws.close();
  process.exit(0);
}
