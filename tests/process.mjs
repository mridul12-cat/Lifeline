import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { createInterface } from "node:readline";
const proc = process.env.QNX_GUEST
  ? spawn("ssh", [
      "-T",
      "-o",
      "BatchMode=yes",
      process.env.QNX_GUEST,
      "/tmp/lifeline",
    ])
  : spawn("./build/lifeline");
proc.stderr.pipe(process.stderr, { end: false });
const send = (line) => proc.stdin.write(line + "\n");
const frames = createInterface({ input: proc.stdout })[Symbol.asyncIterator]();
async function until(test) {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const { value, done } = await frames.next();
    assert(!done);
    const f = JSON.parse(value);
    if (test(f)) return f;
  }
  throw Error("Expected state did not arrive");
}
let drive = 0;
const timer = setInterval(() => send("move " + drive + " 0"), 60);
try {
  const start = await until((f) => f.workers.every((w) => w[1] > 0));
  assert.equal(start.backend, process.env.QNX_GUEST ? "QNX" : "Portable");
  assert.equal(new Set(start.workers.map((w) => w[0])).size, 4);
  for (let i = 1; i <= 6; i++) {
    drive = 1;
    const before = await until((f) => f.safe.v > 1);
    send("fail " + i);
    const detected = await until((f) => f.detected >= 0);
    assert.equal(detected.bad, [0, 0, 1, 2, 3, 0, 0][i]);
    send("resume");
    const ready = await until((f) => f.ready >= 0);
    assert(ready.stopped >= ready.detected && ready.ready >= ready.restarted);
    assert.equal(ready.safe.v, 0);
    assert(ready.base.z > ready.safe.z);
    assert.notEqual(before.workers[ready.bad][0], ready.workers[ready.bad][0]);
    drive = 0;
    await until((f) => f.command[0] === 0 && f.t > ready.t + 250);
    send("resume");
    await until((f) => f.injected < 0);
    console.log(
      "Passed fault",
      i,
      ready.ready - ready.injected,
      "ms until ready",
    );
  }
  drive = 1;
  await until((f) => f.safe.v > 1);
  clearInterval(timer);
  await until((f) => f.expired && f.safe.v === 0);
  console.log("Expired command stopped");
} finally {
  clearInterval(timer);
  proc.stdin.end();
}
