import { expect, it } from "vitest";
import { at, events, type Frame } from "../src/data";
const sample = (t: number, injected = -1) =>
  ({
    t,
    injected,
    detected: -1,
    ready: -1,
    restarted: -1,
    stopped: -1,
    fault: 2,
    workers: [[1, t, t]],
    command: [0, 0],
  }) as Frame;
const log = [sample(10), sample(30, 30), sample(50, 30)];
it("scrubs to the last known sample without looking ahead", () => {
  expect(at(log, 29).t).toBe(10);
  expect(at(log, 30).t).toBe(30);
  expect(at(log, 99).t).toBe(50);
});
it("records the first receipt and deduplicates incident transitions", () => {
  expect(events(log).map((e) => e.label)).toEqual([
    "Recording begins",
    "Navigation → heartbeat #10 · PID 1",
    "Joystick disconnect",
  ]);
});

import { demos } from "../src/Replay";
it.each(demos.map((demo, index) => [index + 1, demo] as const))(
  "QNX demo %i records a locked stop, replacement and confirmation",
  (id, { frames, ready, resume, rejected }) => {
    expect(ready.fault).toBe(id);
    expect(ready.bad).toBe([0, 0, 1, 2, 3, 0, 0][id]);
    expect(frames.every((f) => f.backend === "QNX")).toBe(true);
    expect(ready.workers[ready.bad][0]).not.toBe(
      frames[0].workers[ready.bad][0],
    );
    expect(at(frames, ready.injected).safe.v).toBeGreaterThan(0);
    expect(rejected.afterFrame).toBeLessThan(ready.ready);
    expect(
      frames
        .filter((f) => f.t >= ready.stopped && f.t < resume.t)
        .every((f) => f.safe.v === 0 && f.detected >= 0),
    ).toBe(true);
    expect(frames.at(-1)!.safe.v).toBeGreaterThan(0);
  },
);
