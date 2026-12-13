// Run after scripts/qnx-check.sh has deployed /tmp/lifeline.
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { createInterface } from "node:readline";
const fault = Number(process.argv[2] ?? 1);
assert(Number.isInteger(fault) && fault >= 1 && fault <= 6);
const slot = [0, 0, 1, 2, 3, 0, 0][fault];
const guest = process.env.QNX_GUEST;
assert(guest, "Set QNX_GUEST to a verified SSH alias");
const proc = spawn(
  "ssh",
  ["-T", "-o", "BatchMode=yes", guest, "/tmp/lifeline"],
  { stdio: ["pipe", "pipe", "inherit"] },
);
const deadline = setTimeout(() => proc.kill(), 20000);
const trace = {
  environment: "QNX guest via SSH",
  clock: "guest monotonic milliseconds",
  commands: [],
  frames: [],
};
let stage = 0,
  drive = 1,
  last = -Infinity,
  held;
const send = (command, t) => {
  proc.stdin.write(command + "\n");
  trace.commands.push({ afterFrame: t, command });
};
try {
  for await (const line of createInterface({ input: proc.stdout })) {
    const f = JSON.parse(line);
    assert.equal(f.backend, "QNX");
    trace.frames.push(f);
    if (stage === 0 && f.safe.v >= 1.5) {
      send("fail " + fault, f.t);
      stage = 1;
    }
    if (stage === 1 && f.detected >= 0) {
      assert.equal(f.fault, fault);
      assert.equal(f.bad, slot);
      send("resume", f.t);
      stage = 2;
    }
    if (stage === 2 && f.ready >= 0) {
      assert(f.stopped >= f.detected && f.ready >= f.restarted);
      assert.notEqual(f.workers[slot][0], trace.frames[0].workers[slot][0]);
      held = f;
      stage = 3;
    }
    if (stage === 3) {
      assert.equal(f.ready, held.ready);
      assert.equal(f.safe.v, 0);
      assert.equal(f.safe.z, held.safe.z);
      if (f.t - held.t >= 1000) drive = 0;
      if (!drive && f.command[0] === 0) {
        send("resume", f.t);
        stage = 4;
      }
    }
    if (stage === 4 && f.injected < 0) {
      drive = 1;
      stage = 5;
    }
    if (stage === 5 && f.safe.v > 0.5 && f.safe.z > held.safe.z) {
      stage = 6;
      break;
    }
    if (f.t - last >= 60) {
      send("move " + drive + " 0", f.t);
      last = f.t;
    }
  }
  assert.equal(stage, 6);
  console.log(JSON.stringify(trace));
} finally {
  clearTimeout(deadline);
  proc.stdin.end();
}
