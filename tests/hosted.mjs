// Exercise a running portable production server, including a Docker container.
import assert from "node:assert/strict";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import WebSocket from "ws";

const origin = new URL(process.argv[2] ?? "http://127.0.0.1:10000").origin;
const url = origin.replace(/^http/, "ws") + "/core";
const clients = new Set();
function connect() {
  const ws = new WebSocket(url, { origin });
  clients.add(ws);
  ws.on("close", () => clients.delete(ws));
  ws.on("message", data => { ws.frame = JSON.parse(data); });
  return ws;
}
async function until(ws, test) {
  for (let i = 0; i < 300; i++) {
    if (ws.frame && test(ws.frame)) return ws.frame;
    await delay(20);
  }
  assert.fail("Timed out waiting for " + test);
}
const started = ws => until(ws, f => f.workers.every(w => w[1] > 0));
const ids = f => f.workers.map(w => w[0]);
try {
  assert.equal(await (await fetch(origin + "/healthz")).text(), "ok");
  assert.equal((await fetch(origin + "/docs/qnx-navigation.json")).status, 404);
  await assert.rejects(once(new WebSocket(url, { origin: "https://example.invalid" }), "open"));
  const other = connect();
  const idle = await started(other);
  assert.equal(idle.backend, "Portable");
  for (let i = 1; i <= 6; i++) {
    const ws = connect();
    const before = await started(ws);
    assert.equal(new Set([...ids(before), ...ids(idle)]).size, 8);
    const timer = setInterval(() => {
      if (ws.readyState === 1) ws.send("move 1 0");
    }, 60);
    try {
      await until(ws, f => f.safe.v > 1);
      ws.send("fail " + i);
      await until(ws, f => f.detected >= 0);
      ws.send("resume");
      const ready = await until(ws, f => f.ready >= 0);
      assert.equal(ready.bad, [0, 0, 1, 2, 3, 0, 0][i]);
      assert.notEqual(ids(before)[ready.bad], ids(ready)[ready.bad]);
      assert(ready.stopped >= ready.detected && ready.ready >= ready.restarted);
      ws.send("resume");
      const held = await until(ws, f => f.t > ready.t + 350);
      assert(held.ready >= 0 && held.safe.v === 0 && held.safe.z === ready.safe.z);
    } finally { clearInterval(timer); }
    ws.send("move 0 0");
    await until(ws, f => f.command[0] === 0 && f.t > f.ready + 700);
    ws.send("resume");
    await until(ws, f => f.injected < 0);
    assert.equal(other.frame.injected, -1);
    assert.equal(other.frame.safe.z, 0);
    assert.deepEqual(ids(other.frame), ids(idle));
    ws.terminate();
    await once(ws, "close");
    console.log("Isolated fault and recovery", i);
  }
  await delay(500);
  const group = Array.from({length: 7}, connect);
  const frames = await Promise.all(group.map(started));
  assert(frames.every(f => f.safe.v === 0 && f.injected < 0));
  assert.equal((await once(connect(), "close"))[0], 1013);
  group[0].terminate();
  await delay(500);
  const fresh = await started(connect());
  assert.notDeepEqual(ids(fresh), ids(frames[0]));
  assert.equal(fresh.safe.z, 0);
  console.log("Capacity, disconnect cleanup and fresh session passed");
} finally {
  for (const ws of clients) ws.terminate();
}
