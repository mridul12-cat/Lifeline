// Linux portable service only. The development bridge owns all guest access.
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { extname } from "node:path";
import { createInterface } from "node:readline";
import { WebSocketServer } from "ws";

const types = { ".js": "text/javascript", ".css": "text/css", ".woff": "font/woff", ".woff2": "font/woff2" };
const files = new Map();
for (const name of readdirSync("dist/assets")) {
  const type = types[extname(name)];
  if (type) files.set("/assets/" + name, [type, readFileSync("dist/assets/" + name)]);
}
files.set("/", ["text/html; charset=utf-8", readFileSync("dist/index.html")]);
files.set("/healthz", ["text/plain", Buffer.from("ok")]);
const server = createServer((req, res) => {
  const path = req.url.split("?")[0];
  const file = files.get(path);
  if (!file || !["GET", "HEAD"].includes(req.method)) {
    res.writeHead(file ? 405 : 404).end();
    return;
  }
  res.writeHead(200, {
    "Content-Type": file[0], "Content-Length": file[1].length,
    "Cache-Control": path.startsWith("/assets/") ? "public,max-age=31536000,immutable" : "no-store",
    "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY",
  });
  res.end(file[1]);
});
server.maxConnections = 80;
const sessions = new Set();
const sockets = new WebSocketServer({ noServer: true, maxPayload: 64, perMessageDeflate: false });
let stopping = false;
server.on("upgrade", (req, socket, head) => {
  socket.on("error", () => socket.destroy());
  const origin = req.headers.origin;
  if (stopping || req.url !== "/core" || !origin ||
      !["http://" + req.headers.host, "https://" + req.headers.host].includes(origin))
    return socket.destroy();
  sockets.handleUpgrade(req, socket, head, (ws) => {
    if (sessions.size >= 8) return ws.close(1013, "Simulator full");
    const proc = spawn("./build/lifeline", [], {
      detached: true, stdio: ["pipe", "pipe", "inherit"], env: {},
    });
    sessions.add(proc);
    let closed = false, alive = true, budget = 60;
    const heartbeat = setInterval(() => {
      if (!alive) return ws.terminate();
      alive = false;
      ws.ping();
    }, 20000);
    const lifetime = setTimeout(() => ws.close(1000, "Session ended"), 30 * 60000);
    const refill = setInterval(() => { budget = 60; }, 1000);
    ws.on("pong", () => { alive = true; });
    function killGroup() {
      if (!proc.pid) return;
      try { process.kill(-proc.pid, "SIGKILL"); }
      catch (err) { if (err.code !== "ESRCH") throw err; }
    }
    function finish() {
      if (closed) return;
      closed = true;
      clearInterval(heartbeat);
      clearInterval(refill);
      clearTimeout(lifetime);
      // EOF lets the supervisor reap all four workers before exiting.
      proc.stdin.end();
      setTimeout(() => { if (sessions.has(proc)) killGroup(); }, 1500).unref();
    }
    ws.on("message", (data, binary) => {
      if (closed) return;
      if (binary || --budget < 0 || !/^(move -?[01] -?[01]|fail [1-6]|resume|reset)$/.test(data.toString()))
        return ws.terminate();
      if (!proc.stdin.write(data + "\n")) ws.terminate();
    });
    ws.on("error", () => ws.terminate());
    ws.on("close", finish);
    proc.stdin.on("error", () => ws.terminate());
    proc.on("error", () => ws.terminate());
    proc.on("exit", (code) => { if (code !== 0) killGroup(); });
    proc.on("close", () => {
      sessions.delete(proc);
      finish();
      ws.terminate();
    });
    createInterface({ input: proc.stdout }).on("line", line => {
      if (ws.readyState !== 1 || !line.startsWith("{")) return;
      if (ws.bufferedAmount > 262144) ws.terminate();
      else ws.send(line);
    });
  });
});
function shutdown() {
  stopping = true;
  server.close();
  for (const ws of sockets.clients) ws.terminate();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
server.listen(Number(process.env.PORT ?? 10000), "0.0.0.0");
