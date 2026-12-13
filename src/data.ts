export type Chair = {
  x: number;
  z: number;
  a: number;
  v: number;
  travel: number;
  blocked: number;
};
export type Frame = {
  t: number;
  display: number;
  range: number;
  backend: string;
  fault: number;
  bad: number;
  injected: number;
  detected: number;
  ready: number;
  restarted: number;
  stopped: number;
  workers: number[][];
  safe: Chair;
  base: Chair;
  sample: number;
  command: number[];
  expired: number;
};
export const idle = { x: 0, z: 0, a: 0, v: 0, travel: 0, blocked: 0 };
export const faults = [
  "Unplanned outage",
  "Navigation crash",
  "Joystick disconnect",
  "Frozen sensors",
  "Display failure",
  "CPU overload",
  "Command conflict",
];
export const workers = ["Navigation", "Joystick", "Sensors", "Display"];
export function at(frames: Frame[], ms: number) {
  let l = 0,
    r = frames.length - 1;
  while (l < r) {
    const mid = Math.ceil((l + r) / 2);
    if (frames[mid].t <= ms) l = mid;
    else r = mid - 1;
  }
  return frames[l];
}
export function events(frames: Frame[]) {
  const result: { t: number; label: string }[] = [];
  const add = (t: number, label: string) => result.push({ t, label });
  frames.forEach((f, i) => {
    const p = frames[i - 1];
    if (!p) add(f.t, "Recording begins");
    if (f.injected >= 0 && (!p || p.injected < 0))
      add(f.injected, faults[f.fault]);
    if (f.detected >= 0 && (!p || p.detected < 0))
      add(f.detected, workers[f.bad] + " • stop requested");
    if (f.stopped >= 0 && (!p || p.stopped < 0))
      add(f.stopped, "Motion stopped");
    if (f.restarted >= 0 && (!p || p.restarted < 0))
      add(f.restarted, workers[f.bad] + " restarted");
    if (f.ready >= 0 && (!p || p.ready < 0)) add(f.ready, "Recovered • locked");
    if (p?.ready >= 0 && f.ready < 0 && f.detected < 0)
      add(f.t, "Resume confirmed");
    if (p && f.expired && !p.expired) add(f.t, "Command expired");
    if (p && String(f.command) !== String(p.command))
      add(f.t, "Navigation → drive " + f.command.join(" / "));
    f.workers.forEach(([pid, seq, time], j) => {
      if (seq > 0 && (p?.workers[j][0] !== pid || !p.workers[j][1]))
        add(time, workers[j] + " → heartbeat #" + seq + " · PID " + pid);
    });
  });
  return result.sort((a, b) => a.t - b.t);
}
