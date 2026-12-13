import React from "react";
import { Check, LockKeyhole, Play, ShieldCheck } from "lucide-react";
import type { Frame } from "./data";
import capture from "../docs/qnx-navigation.json";
import joystick from "../docs/qnx-joystick.json";
import sensors from "../docs/qnx-sensors.json";
import display from "../docs/qnx-display.json";
import overload from "../docs/qnx-overload.json";
import conflict from "../docs/qnx-conflict.json";
import { faults, workers } from "./data";
import { Power, Joystick, Radio, MonitorOff, Cpu, Split } from "lucide-react";

export const demos = [
  capture,
  joystick,
  sensors,
  display,
  overload,
  conflict,
].map((log) => {
  const frames: Frame[] = log.frames;
  const ready = frames.find((f) => f.ready >= 0)!;
  const resume = frames.find((f) => f.t > ready.ready && f.injected < 0)!;
  const rejected = log.commands.find((c) => c.command === "resume")!;
  return { frames, ready, resume, rejected };
});
export const faultIcons = [Power, Joystick, Radio, MonitorOff, Cpu, Split];
const stories = [
  [
    "Navigation fails",
    "Navigation exits. The last movement command can no longer be trusted.",
    "The navigation heartbeat is overdue.",
  ],
  [
    "Joystick offline",
    "The input worker goes silent while the chair is moving.",
    "Joystick heartbeats have stopped. Forward input is no longer trusted.",
  ],
  [
    "Sensors freeze",
    "The range worker keeps sending heartbeats but repeats its last sample.",
    "The sample is stale even though the worker is still responding.",
  ],
  [
    "Display offline",
    "The speed display goes dark. The supervisor still tracks motion.",
    "The display heartbeat is overdue. Watch the independent chair speed.",
  ],
  [
    "CPU overload",
    "Navigation spends 350 ms on a simulated workload and misses heartbeats.",
    "A busy worker missed its deadline. The supervisor can still brake.",
  ],
  [
    "Commands clash",
    "Navigation signals forward and reverse at the same time.",
    "Contradictory direction flags trigger braking without a heartbeat timeout.",
  ],
];
export function Signal({ frame: f }: { frame: Frame }) {
  if (!f.fault || f.injected < 0) return null;
  const Icon = faultIcons[f.fault - 1];
  const slot = f.bad >= 0 ? f.bad : demos[f.fault - 1].ready.bad;
  const age = f.t - f.workers[slot][2];
  const detail = [
    "Heartbeat age · " + age + " ms",
    "Joystick silent · " + age + " ms since beat",
    "Sample age · " + (f.t - f.sample) + " ms",
    "Readout —  ·  Chair " + f.safe.v.toFixed(2) + " m/s",
    "350 ms load · Beat age " + age + " ms",
    "Forward + reverse requested",
  ][f.fault - 1];
  return (
    <div className={"signal " + (f.restarted >= 0 ? "replaced" : "")}>
      <Icon />
      <span>
        {f.restarted >= 0
          ? workers[f.bad] + " · New PID " + f.workers[f.bad][0]
          : detail}
      </span>
    </div>
  );
}
export function TraceGuide({
  frame,
  jump,
  index,
  choose,
}: {
  frame?: Frame;
  jump: (t: number) => void;
  index: number;
  choose: (id: number) => void;
}) {
  const { ready: milestones, resume: resumed, rejected } = demos[index];
  const origin = milestones.injected;
  const worker = workers[milestones.bad];
  const story = stories[index];
  const times = [
    [origin, story[0], story[1]],
    [milestones.detected, "Braking begins", story[2]],
    [
      milestones.stopped,
      "Chair stops",
      "Speed reaches zero. Motion stays locked while the supervisor checks recovery.",
    ],
    [
      milestones.restarted,
      "Worker replaced",
      worker +
        " restarts with a new process ID. The supervisor waits for fresh data.",
    ],
    [
      milestones.ready,
      "Healthy, still locked",
      "Forward input alone cannot restart motion. The rider must confirm.",
    ],
    [
      resumed.t,
      "Resume confirmed",
      "Neutral input and a new confirmation release the lock. Maya moves again.",
    ],
  ] as const;
  const step = times.filter(([t]) => t <= (frame?.t ?? 0)).length - 1;
  return (
    <div className="trace">
      <div className="eyebrow">
        <ShieldCheck />
        QNX 8.0.0 · QEMU
      </div>
      <select
        aria-label="QNX fault demo"
        className="demoPicker"
        value={index}
        onChange={(e) => choose(+e.target.value)}
      >
        {faults.slice(1).map((name, i) => (
          <option key={name} value={i}>
            {name}
          </option>
        ))}
      </select>
      <p>
        {step < 0
          ? "Maya accelerates. Watch the " +
            worker +
            " process as the fault is injected."
          : times[step][2]}
      </p>
      <div className="steps">
        {times.map(([t, title], i) => (
          <button
            key={title}
            className={i === step ? "now" : i < step ? "past" : ""}
            onClick={() => jump(t)}
            aria-current={step === i ? "step" : undefined}
          >
            <span>{i < step ? <Check /> : i === step ? <Play /> : i + 1}</span>
            {title}
            <time>+{t - origin} ms</time>
          </button>
        ))}
      </div>
      <div className="traceFoot">
        <LockKeyhole />
        {(frame?.t ?? 0) > rejected.afterFrame
          ? "Early resume rejected · " +
            (rejected.afterFrame - origin) +
            " ms after fault"
          : "Watch for the early resume request"}
      </div>
    </div>
  );
}
export function Velocity({
  frames,
  pos,
  split,
}: {
  frames: Frame[];
  pos: number;
  split: boolean;
}) {
  const start = frames[0]?.t ?? 0,
    span = Math.max(1, (frames.at(-1)?.t ?? 0) - start);
  const x = (t: number) => ((t - start) * 100) / span;
  const paths = React.useMemo(() => {
    const line = (key: "safe" | "base") =>
      frames
        .map(
          (f, i) =>
            (i ? "L" : "M") +
            x(f.t).toFixed(3) +
            " " +
            (31 - Math.abs(f[key].v) * 14).toFixed(2),
        )
        .join("");
    return {
      safe: line("safe"),
      base: split ? line("base") : "",
      ticks: frames.filter(
        (f, i) => f.injected >= 0 && frames[i - 1]?.injected !== f.injected,
      ),
    };
  }, [frames, split]);
  return (
    <div className="velocity" aria-hidden="true">
      <svg viewBox="0 0 100 34" preserveAspectRatio="none">
        {paths.ticks.map((f) => (
          <line
            key={f.t}
            x1={x(f.t)}
            x2={x(f.t)}
            y1="0"
            y2="34"
            stroke="#ff976e"
            strokeDasharray="3 2"
          />
        ))}
        {split && <path d={paths.base} stroke="#ffac76" />}
        <path d={paths.safe} stroke="#52e8cc" />
        <line x1={x(pos)} x2={x(pos)} y1="0" y2="34" stroke="white" />
      </svg>
    </div>
  );
}
