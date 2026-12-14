import { TraceGuide, Velocity, demos, Signal, faultIcons } from "./Replay";
import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  Compass,
  FlaskConical,
  Columns2,
  Box,
  Volume2,
  VolumeX,
  CircleHelp,
  RotateCcw,
  Camera,
  ShieldCheck,
  Play,
  Pause,
  Download,
  Leaf,
  X,
  ChevronDown,
  ChevronUp,
  Check,
} from "lucide-react";
import "@fontsource-variable/inter";
import "@fontsource/space-grotesk/latin-700.css";
import "./style.css";

import { type Frame, at, idle, events, workers, faults } from "./data";
const modes = ["The Journey", "Failure Lab", "Two Futures", "Black Box"];
const icons = [Compass, FlaskConical, Columns2, Box];
const hints = [
  "",
  "Terminate the navigation worker.",
  "Interrupt joystick communication.",
  "Repeat the last sensor sample.",
  "Stop the display worker.",
  "Occupy one worker for 350 ms.",
  "Send contradictory drive requests.",
];
const hosted = import.meta.env.VITE_HOSTED === "true";
const url =
  (location.protocol === "https:" ? "wss://" : "ws://") +
  location.host +
  "/core";
let audio: AudioContext | undefined;
function sound(on: boolean) {
  if (!audio) {
    audio = new AudioContext();
    for (const freq of [146.83, 220, 293.66, 369.99, 440.4]) {
      const osc = audio.createOscillator(),
        gain = audio.createGain(),
        lfo = audio.createOscillator(),
        depth = audio.createGain();
      osc.frequency.value = freq;
      gain.gain.value = 0.009;
      lfo.frequency.value = 0.06 + Math.random() * 0.13;
      depth.gain.value = 0.007;
      lfo.connect(depth).connect(gain.gain);
      osc.connect(gain).connect(audio.destination);
      lfo.start();
      osc.start();
    }
  }
  if (on) audio.resume();
  else audio.suspend();
}
function save(frames: Frame[], guest = false) {
  const incidents = frames
    .filter((f, i) => f.injected >= 0 && f.injected !== frames[i + 1]?.injected)
    .map((f) => ({
      fault: faults[f.fault],
      atMs: f.injected,
      recoveryMs: f.ready < 0 ? null : f.ready - f.injected,
      stopMs: f.stopped < 0 ? null : f.stopped - f.injected,
    }));
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob(
      [
        JSON.stringify({
          backend: frames[0].backend,
          source: guest
            ? "Recorded QNX 8.0.0 QEMU trial · " + incidents[0]?.fault
            : "Journey snapshot",
          clock: "monotonic ms since process start",
          incidents,
          events: events(frames),
          frames,
        }),
      ],
      { type: "application/json" },
    ),
  );
  link.download = "lifeline-" + frames[0].t + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
function App() {
  const [loading, load] = useState("Preparing the hospital…");
  const [reason, setReason] = useState("Core disconnected");
  const [trialError, setTrialError] = useState(false);
  const replayFrom = useRef<number | null>(null);
  const [demo, setDemo] = useState(0);
  const [guest, setGuest] = useState(false);
  const [rate, setRate] = useState(1);
  const [mode, setMode] = useState(0),
    [help, setHelp] = useState(false),
    [audioOn, setAudio] = useState(false),
    [first, camera] = useState(false),
    [expanded, expand] = useState(true);
  const [live, setLive] = useState<Frame>(),
    [offline, setOffline] = useState(false),
    [trial, setTrial] = useState(1),
    [run, reRun] = useState(0),
    [busy, setBusy] = useState(false);
  const [record, setRecord] = useState<Frame[]>([]),
    [pos, seek] = useState(0),
    [playing, play] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null),
    history = useRef<Frame[]>([]),
    keys = useRef(new Set<string>()).current,
    ws = useRef<WebSocket | null>(null);
  const review = mode >= 2,
    frame = review ? at(record, pos) : live,
    p = frame?.safe ?? idle,
    locked = !!live && live.detected >= 0;
  const view = useRef({ frame, first, split: false });
  view.current = { frame, first: first && !review, split: mode === 2 };
  const send = (s: string) => {
    if (ws.current?.readyState === 1) ws.current.send(s);
  };
  useEffect(() => {
    const el = canvas.current!;
    const worker = new Worker(
      new URL("./renderer.worker.ts", import.meta.url),
      { type: "module" },
    );
    worker.onmessage = () => load("");
    worker.onerror = () =>
      load("3D unavailable · Check WebGL 2 in your browser");
    const off = el.transferControlToOffscreen();
    const snapshot = () => ({
      ...view.current,
      width: el.clientWidth,
      height: el.clientHeight,
    });
    worker.postMessage(
      { canvas: off, view: snapshot(), dpr: window.devicePixelRatio },
      [off],
    );
    const id = setInterval(() => worker.postMessage({ view: snapshot() }), 32);
    return () => {
      clearInterval(id);
      worker.terminate();
    };
  }, []);
  useEffect(() => {
    const socket = (ws.current = new WebSocket(url));
    socket.onmessage = (e) => {
      const f = JSON.parse(e.data) as Frame;
      const log = history.current;
      log.push(f);
      if (log.length > 15000) log.splice(0, 500);
      setLive(f);
    };
    socket.onclose = ({ code }) => {
      keys.clear();
      setReason(code === 1013 ? "Simulator full · Try again shortly" :
        code === 1000 && hosted ? "Session ended" : "Core disconnected");
      setOffline(true);
    };
    return () => socket.close();
  }, []);
  useEffect(() => {
    keys.clear();
    if (review || help || locked) {
      send("move 0 0");
      return;
    }
    function down(e: KeyboardEvent) {
      const k = e.key.toLowerCase();
      if (k === "c" && !e.repeat) camera((v) => !v);
      if (
        [
          "arrowup",
          "arrowdown",
          "arrowleft",
          "arrowright",
          "w",
          "a",
          "s",
          "d",
          " ",
        ].includes(k)
      ) {
        if (
          e.target instanceof HTMLSelectElement ||
          e.ctrlKey ||
          e.altKey ||
          e.metaKey
        )
          return;
        e.preventDefault();
        keys.add(k);
      }
    }
    const up = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    const stop = () => {
      keys.clear();
      send("move 0 0");
    };
    const pressed = (a: string, b: string) =>
      Number(keys.has(a) || keys.has(b));
    const id = setInterval(() => {
      const d = pressed("w", "arrowup") - pressed("s", "arrowdown"),
        r = pressed("d", "arrowright") - pressed("a", "arrowleft");
      send(keys.has(" ") ? "move 0 0" : "move " + d + " " + r);
    }, 60);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", stop);
    return () => {
      clearInterval(id);
      stop();
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", stop);
    };
  }, [review, help, locked]);
  useEffect(() => {
    play(false);
    setBusy(false);
    setTrialError(false);
    if (mode === 3) {
      const log = guest ? demos[demo].frames : history.current.slice();
      if (guest) {
        setRecord(log);
        seek(log[0].t);
        play(true);
        return;
      }
      setRecord(log);
      if (replayFrom.current !== null) {
        seek(Math.max(log[0]?.t ?? 0, replayFrom.current - 1100));
        replayFrom.current = null;
        play(true);
      } else seek(log.at(-1)?.t ?? 0);
      return;
    }
    if (mode !== 2) return;
    const socket = new WebSocket(url),
      log: Frame[] = [];
    let fired = false;
    setBusy(true);
    setRecord([]);
    seek(0);
    const id = setInterval(() => {
      if (socket.readyState === 1) socket.send("move 1 0");
    }, 65);
    socket.onmessage = (e) => {
      const f: Frame = JSON.parse(e.data);
      log.push(f);
      seek(f.t);
      setRecord(log.slice());
      if (f.t >= 1800 && !fired) {
        socket.send("fail " + trial);
        fired = true;
      }
      if (f.t >= 6000) {
        clearInterval(id);
        socket.close();
        setBusy(false);
      }
    };
    socket.onclose = () => {
      setTrialError(
        (log.at(-1)?.t ?? 0) < 6000 || !log.some((f) => f.fault === trial),
      );
      clearInterval(id);
      setBusy(false);
    };
    return () => {
      socket.onmessage = null;
      socket.onclose = null;
      clearInterval(id);
      socket.close();
    };
  }, [mode, trial, run, guest, demo]);
  const start = record[0]?.t ?? 0,
    end = record.at(-1)?.t ?? 0;
  useEffect(() => {
    if (!playing) return;
    let id = 0;
    const origin = performance.now() - pos / rate;
    function tick() {
      let next = (performance.now() - origin) * rate;
      seek(Math.min(end, next));
      if (next >= end) play(false);
      else id = requestAnimationFrame(tick);
    }
    tick();
    return () => cancelAnimationFrame(id);
  }, [playing, end, rate, demo, run]);
  const stream = React.useMemo(
    () => (mode === 3 ? events(record) : []),
    [record, mode],
  );
  const distance = Math.round(frame?.range || Math.hypot(p.x - 0.65, 30 - p.z)),
    arrived = distance <= 2;
  const jump = (t: number) => {
    play(false);
    seek(t);
  };
  const select = (i: number, replay = false, id = 0) => {
    play(false);
    setDemo(id);
    setGuest(replay);
    setRate(replay ? 0.25 : 1);

    if (i >= 2 || review) keys.clear();
    setMode(i);
    if (i === mode && i >= 2) reRun(run + 1);
  };
  const lastCase = React.useMemo(
    () =>
      mode === 3
        ? record
            .slice()
            .reverse()
            .find((f) => f.injected >= 0)
        : undefined,
    [record, mode],
  );
  const eventList = useRef<HTMLDivElement>(null);
  const activeIndex = stream.reduce((a, e, i) => (e.t <= pos ? i : a), -1);
  useEffect(() => {
    const el = eventList.current?.children[activeIndex];
    el?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, stream]);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setHelp(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  const incident = frame && frame.injected >= 0 ? frame : undefined;
  return (
    <main>
      <header>
        <div className="brand">
          <svg viewBox="0 0 54 38">
            <path d="M1 20 H12 L17 11 L24 34 L31 3 L37 25 L42 16 L45 20 H53" />
          </svg>
          LIFELINE
        </div>
        <nav>
          {modes.map((m, i) => {
            const Icon = icons[i];
            return (
              <button
                aria-current={mode === i ? "page" : undefined}
                className={mode === i ? "active" : ""}
                key={m}
                onClick={() => select(i)}
              >
                <Icon />
                {m}
              </button>
            );
          })}
        </nav>
        <div className="tools">
          <span className={"backend " + (guest ? "recorded" : "")}>
            <i />
            {guest
              ? "QNX recording"
              : offline
                ? "Offline"
                : live
                  ? hosted ? "Portable Simulation" : live.backend + " sim"
                  : "Connecting"}
          </span>
          <button
            aria-pressed={audioOn}
            aria-label="Toggle audio"
            onClick={() => {
              sound(!audioOn);
              setAudio(!audioOn);
            }}
          >
            {audioOn ? <Volume2 /> : <VolumeX />}
          </button>
          <button
            aria-label="Help"
            onClick={() => {
              play(false);
              setHelp(true);
            }}
          >
            <CircleHelp />
          </button>
        </div>
      </header>
      <section className={"stage mode" + mode}>
        <canvas ref={canvas} />
        {(loading || (hosted && !live && !offline && !guest)) && (
          <div className="loading">
            <Activity />
            <strong>LIFELINE</strong>
            <small>EVERY MILLISECOND MATTERS</small>
            <span>{loading || "Connecting to your private simulator…"}</span>
            {hosted && <p>Portable Simulation · Free hosting can take a minute to wake after inactivity.</p>}
          </div>
        )}
        <div className="veil" />
        {mode === 0 && (
          <>
            <div className={"intro" + (arrived ? " reunion" : "")}>
              <div className="eyebrow">
                <b />{" "}
                {arrived
                  ? "Destination reached"
                  : p.z < 18
                    ? "East wing  /  01"
                    : p.z < 26
                      ? "Garden ramp  /  02"
                      : "Garden  /  03"}
              </div>
              <h1>{arrived ? "Together again" : "The Journey"}</h1>
              <p>
                {arrived
                  ? "Maya made it. Her sister saved her a spot in the sun."
                  : "Maya’s little sister is waiting in the garden. Help Maya get there."}
              </p>
              {arrived ? (
                <button className="watch" onClick={() => select(2)}>
                  <Columns2 />
                  Compare two futures
                </button>
              ) : p.z < 0.1 && !locked ? (
                <button className="watch" onClick={() => select(3, true)}>
                  <Play />
                  Watch QNX replay
                </button>
              ) : (
                <div className="route">
                  <span
                    style={{
                      width: Math.min(100, Math.max(0, (p.z / 30) * 100)) + "%",
                    }}
                  />
                </div>
              )}
            </div>
            {!arrived && !incident && (
              <div
                className="marker"
                style={{
                  left:
                    50 +
                    Math.max(
                      -17,
                      Math.min(
                        17,
                        Math.sin(Math.atan2(0.65 - p.x, 30 - p.z) - p.a) * 36,
                      ),
                    ) +
                    "%",
                }}
              >
                <div>
                  <Leaf />
                </div>
                <strong>{distance} m</strong>
              </div>
            )}
          </>
        )}
        {!review && (
          <>
            <aside className="system panel">
              <button
                aria-expanded={expanded}
                className="status"
                onClick={() => expand(!expanded)}
              >
                <ShieldCheck />
                System health{expanded ? <ChevronUp /> : <ChevronDown />}
              </button>
              {expanded && (
                <>
                  <div
                    className={
                      "summary " + (locked || offline ? "warning" : "")
                    }
                  >
                    <i />
                    {offline
                      ? "Disconnected"
                      : locked
                        ? "Motion locked"
                        : live
                          ? "All systems online"
                          : "Connecting"}
                  </div>
                  <div className="list">
                    {workers.map((name, i) => {
                      const stale =
                        !live ||
                        offline ||
                        live.t - live.workers[i][2] > 180 ||
                        (i === 2 && live.t - live.sample > 220) ||
                        (live.bad === i && live.restarted < 0);
                      return (
                        <div
                          key={name}
                          title={
                            "PID " +
                            live?.workers[i][0] +
                            " · heartbeat " +
                            live?.workers[i][1]
                          }
                        >
                          <span>{name}</span>
                          <span className={stale ? "warning" : ""}>
                            <i />
                            {stale ? "Awaiting" : "Healthy"}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </aside>
            {mode === 1 && (
              <div className="lab panel">
                <div className="eyebrow">
                  <FlaskConical />
                  Failure Lab
                </div>
                <h2>Inject a failure</h2>
                <p className="guide">
                  {locked
                    ? "Motion locked until confirmation."
                    : Math.abs(p.v) > 0.05
                      ? "Choose a fault while moving."
                      : "Hold W and pick a fault, or watch a demo."}
                </p>
                {faultIcons.map((Icon, i) => (
                  <div key={i} className="faultRow">
                    <button
                      className="inject"
                      disabled={!live || offline || live.injected >= 0}
                      onClick={() => send("fail " + (i + 1))}
                    >
                      <Icon />
                      <span>
                        {faults[i + 1]}
                        <small>{hints[i + 1]}</small>
                      </span>
                    </button>
                    <button
                      className="demoAction"
                      aria-label={"Watch demo: " + faults[i + 1]}
                      onClick={() => select(3, true, i)}
                    >
                      <Play />
                      Demo
                    </button>
                  </div>
                ))}
              </div>
            )}
            {live && live.injected >= 0 ? (
              <div className="alert panel response" role="status">
                <strong>{faults[live.fault]}</strong> ·{" "}
                {live.ready >= 0
                  ? "Recovered"
                  : live.restarted >= 0
                    ? "Restarting"
                    : live.stopped >= 0
                      ? "Stopped"
                      : locked
                        ? "Stopping"
                        : "Injected"}
                <Signal frame={live} />
                <div className="responseTimes">
                  {(["detected", "stopped", "ready"] as const).map(
                    (name, i) => (
                      <span key={name}>
                        {["Detected", "Stopped", "Ready"][i]}
                        <b>
                          {live[name] >= 0
                            ? live[name] - live.injected + " ms"
                            : "—"}
                        </b>
                      </span>
                    ),
                  )}
                </div>
                {live.ready >= 0 && (
                  <button
                    className="reviewLive"
                    onClick={() => {
                      replayFrom.current = live.injected;
                      select(3);
                      setRate(0.25);
                    }}
                  >
                    <Play />
                    Replay this incident
                  </button>
                )}
                {live.ready >= 0 && (
                  <button className="primary" onClick={() => send("resume")}>
                    <Check />
                    Confirm resume
                  </button>
                )}
              </div>
            ) : (
              !!p.blocked && (
                <div className="alert panel">
                  Path blocked · Steer around the obstacle
                </div>
              )
            )}
            <div className="speed">
              <svg viewBox="0 0 112 112">
                <circle
                  cx="56"
                  cy="56"
                  r="48"
                  pathLength="100"
                  strokeDasharray="74 100"
                />
                <circle
                  cx="56"
                  cy="56"
                  r="48"
                  pathLength="100"
                  strokeDasharray={1 + Math.abs(p.v) * 36 + " 100"}
                />
                <circle
                  cx="56"
                  cy="56"
                  r="40"
                  pathLength="100"
                  strokeDasharray=".46 3.2"
                />
              </svg>
              <strong>
                {live?.fault === 4 && live.ready < 0
                  ? "—"
                  : (live?.display ?? 0).toFixed(1)}
              </strong>
              m/s
            </div>
            <div className="controls">
              {[["w", "a", "s", "d"], ["Space"]].map((group, i) => (
                <div key={i}>
                  {group.map((k) => (
                    <button
                      key={k}
                      className={
                        keys.has(k === "Space" ? " " : k) ? "held" : ""
                      }
                      onPointerDown={(e) => {
                        e.currentTarget.setPointerCapture(e.pointerId);
                        keys.add(k === "Space" ? " " : k);
                      }}
                      onLostPointerCapture={() =>
                        keys.delete(k === "Space" ? " " : k)
                      }
                    >
                      {k.toUpperCase()}
                    </button>
                  ))}
                  {i ? "Brake" : "Move"}
                </div>
              ))}
              <div>
                <button onClick={() => camera(!first)}>C</button>Camera
              </div>
            </div>
            <div className="actions">
              <button
                aria-label={
                  "Switch camera · " + (first ? "First person" : "Third person")
                }
                title="Switch camera"
                onClick={() => camera(!first)}
              >
                <Camera />
                {first ? "First person" : "Third person"}
              </button>
              <button
                title="Restart journey"
                disabled={!!live && live.injected >= 0}
                onClick={() => send("reset")}
              >
                <RotateCcw />
              </button>
            </div>
          </>
        )}
        {mode === 2 && (
          <>
            <div className="split" />
            {trialError && (
              <button className="verdict panel" onClick={() => reRun(run + 1)}>
                Trial incomplete · Retry
              </button>
            )}
            {!trialError && incident && incident.stopped >= 0 && (
              <div className="verdict panel">
                <strong>{(frame!.base.z - frame!.safe.z).toFixed(2)} m</strong>{" "}
                farther on the last command <span>·</span> LIFELINE stopped in{" "}
                <b>{incident.stopped - incident.injected} ms</b>
              </div>
            )}
            <div className="choice panel">
              <select
                aria-label="Comparison fault"
                value={trial}
                onChange={(e) => setTrial(+e.target.value)}
              >
                {faults.slice(1).map((s, i) => (
                  <option value={i + 1} key={s}>
                    {s}
                  </option>
                ))}
              </select>
              <button title="New trial" onClick={() => reRun(run + 1)}>
                <RotateCcw />
              </button>
            </div>
            {[frame?.base, frame?.safe].map((c, i) => (
              <div key={i} className={"compare panel side" + i}>
                <strong>{i ? "LIFELINE" : "Experimental baseline"}</strong>
                <div>
                  {c?.v.toFixed(2) ?? "—"} m/s · {c?.z.toFixed(2) ?? "—"} m
                </div>
                {incident
                  ? i
                    ? incident.stopped >= 0
                      ? "Stopped • locked"
                      : incident.detected >= 0
                        ? "Braking"
                        : "Monitoring"
                    : "Holding last command"
                  : "Approaching fault"}
              </div>
            ))}
          </>
        )}
        {mode === 3 && (
          <div className="recorder panel">
            <div className="eyebrow">
              <Box />
              Black Box
            </div>
            <div className="sourceTabs">
              <button aria-pressed={!guest} onClick={() => select(3)}>
                My journey
              </button>
              <button
                aria-pressed={guest}
                onClick={() => select(3, true, demo)}
              >
                QNX replay
              </button>
            </div>
            {guest ? (
              <TraceGuide
                key={demo}
                frame={frame}
                jump={jump}
                index={demo}
                choose={(i) => select(3, true, i)}
              />
            ) : (
              <>
                <h2>Incident recorder</h2>
                <div className="metrics">
                  {incident
                    ? faults[incident.fault]
                    : lastCase
                      ? "Last incident · " + faults[lastCase.fault]
                      : "No active fault"}
                  <br />
                  Recovery{" "}
                  {(incident ?? lastCase) && (incident ?? lastCase)!.ready >= 0
                    ? (incident ?? lastCase)!.ready -
                      (incident ?? lastCase)!.injected +
                      " ms"
                    : "—"}{" "}
                  · Speed {p.v.toFixed(2)} m/s
                </div>
                {lastCase && (
                  <button
                    className="reviewLive"
                    onClick={() => {
                      play(false);
                      seek(Math.max(start, lastCase.injected - 1100));
                      setRate(0.25);
                      requestAnimationFrame(() => play(true));
                    }}
                  >
                    <Play />
                    Replay last incident
                  </button>
                )}
                {!lastCase && (
                  <button className="empty" onClick={() => select(1)}>
                    No incident yet · Open Failure Lab →
                  </button>
                )}
                <div className="events" ref={eventList}>
                  {stream.map(({ t, label }, i) => (
                    <button
                      key={i}
                      className={
                        t <= pos && !(stream[i + 1]?.t <= pos) ? "current" : ""
                      }
                      onClick={() => jump(t)}
                    >
                      <time>{(t / 1000).toFixed(3)}</time>
                      {label}
                    </button>
                  ))}
                </div>
              </>
            )}
            <button
              disabled={!record.length}
              className="primary"
              onClick={() => save(record, guest)}
            >
              <Download />
              Download report
            </button>
          </div>
        )}
        {guest && frame && (
          <aside className="telemetry panel">
            <div className="eyebrow">
              <Activity />
              Recorded telemetry
            </div>
            <div>
              <small>Chair speed</small>
              <b>{Math.abs(p.v).toFixed(2)} m/s</b>
            </div>
            <div>
              <small>{workers[demos[demo].ready.bad]} PID</small>
              <b>{frame.workers[demos[demo].ready.bad][0]}</b>
            </div>
            <div>
              <small>Motion</small>
              <b className={frame.detected >= 0 ? "warning" : ""}>
                {frame.stopped >= 0
                  ? "Locked"
                  : frame.detected >= 0
                    ? "Braking"
                    : "Enabled"}
              </b>
            </div>
            <Signal frame={frame} />
          </aside>
        )}
        {review && (
          <div className="timeline panel">
            <button
              aria-label="Replay"
              disabled={busy || !end}
              onClick={() => {
                if (pos >= end) seek(start);
                play(!playing);
              }}
            >
              {playing ? <Pause /> : <Play />}
            </button>
            <time>{(pos / 1000).toFixed(2)} s</time>
            <div className="track">
              <div className="legend">
                <span>Speed · m/s</span>
                {mode === 2 && <span>Baseline</span>}
                <span>Fault</span>
              </div>
              <Velocity frames={record} pos={pos} split={mode === 2} />
              <input
                aria-label="Timeline"
                aria-valuetext={(pos / 1000).toFixed(2) + " seconds"}
                type="range"
                min={start}
                max={end}
                step="1"
                value={pos}
                disabled={busy}
                onChange={(e) => jump(+e.target.value)}
              />
            </div>
            <time>{busy ? "Recording" : (end / 1000).toFixed(2) + " s"}</time>
            <button
              className="rate"
              aria-label="Playback speed"
              disabled={busy}
              onClick={() => setRate(rate === 1 ? 0.25 : rate * 2)}
            >
              {rate}×
            </button>
          </div>
        )}
        {offline && !guest && (
          <button className="alert panel" onClick={() => location.reload()}>
            {reason} · Reconnect{hosted && " with a new session"}
          </button>
        )}
      </section>
      {help && (
        <div className="modal" onClick={() => setHelp(false)}>
          <article
            role="dialog"
            aria-modal="true"
            aria-label="Controls"
            className="panel"
            onClick={(e) => e.stopPropagation()}
          >
            <button autoFocus aria-label="Close" onClick={() => setHelp(false)}>
              <X />
            </button>
            <div className="eyebrow">
              <Activity />
              LIFELINE
            </div>
            <h2>Every Millisecond Matters</h2>
            <p>
              Drive Maya down the hospital corridor, through the automatic doors
              and up the ramp to her sister.
            </p>
            <p>
              Use WASD or the arrow keys to drive and steer. Hold Space to
              brake. Press C to switch views.
            </p>
            <p>
              Inject a fault in Failure Lab while moving. Confirm recovery
              before driving again. Two Futures runs an independent six-second
              trial. Black Box takes a snapshot of your live journey each time
              you open it. Each Demo opens a recorded QNX guest run at quarter
              speed. The speed graph marks faults in orange.
            </p>
            <small>
              Research simulator only. Never use with medical equipment.
              Portable runs do not verify QNX performance.
            </small>
          </article>
        </div>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
