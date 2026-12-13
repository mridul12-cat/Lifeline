# What happens between a keystroke and a wheel turn?

LIFELINE is a process supervision experiment for a virtual chair. It has no actuator interface, medical validation or timing guarantee. Maya and her sister are fictional. All values describe the model.

## Process boundaries

```mermaid
flowchart LR
  subgraph Host["Linux host"]
    UI["React controls and recorder"] <-->|WebSocket| B["Vite bridge"]
    UI -->|Selected frames| R["Three.js worker"]
  end
  subgraph Guest["QNX 8.0 guest"]
    S["Supervisor and paired chair models"]
    T["Monotonic timer"] -->|Pulse| S
    J["Joystick"] <-->|Beat / Command| S
    N["Navigation"] <-->|Beat / Command| S
    A["Range sensor"] <-->|Beat / Command| S
    D["Display"] <-->|Beat / Command| S
  end
  B <-->|SSH stdin / JSON lines| S
```

The portable build runs the same process topology on Linux. It replaces SSH with local process pipes and QNX worker IPC with Unix datagrams. The renderer never issues a process restart.

The bridge starts a local process or an SSH command on a QNX guest. No native control code runs inside the renderer. The 3D worker samples the current frame and skips drawing when the GPU still has work pending. Heartbeats and control expiration continue if rendering slows. One browser connection owns one process tree. Two Futures opens a second connection. Keep the bridge on a trusted machine. It is a development server without multi-user authentication.

## Control protocol

The supervisor reads newline-delimited ASCII. `move D R` sets longitudinal and yaw intent, each −1, 0 or 1. `fail N` starts one controlled fault, `resume` confirms a recovered state, and `reset` moves a healthy simulation back to its origin. The browser refreshes movement about every 60 ms. A command expires after 300 ms at the supervisor. Space requests zero input. Leaving the driving modes also sends zero.

The parent sends inputs in replies to worker heartbeats. The joystick returns input, the navigator produces drive and direction flags, the range worker samples distance to the garden goal and the display worker derives the speed readout. The supervisor owns collision geometry and both models. The children exchange fixed-size structs within one machine and ABI. On Linux each child gets a private Unix datagram socket pair. On QNX, children initiate synchronous MsgSend requests and the supervisor uses MsgReceive and MsgReply. A 20 ms monotonic timer pulse drives the QNX loop with round-robin priority 15 above workers at 10. Linux uses a 20 ms sleep. Neither interval is a measured worst-case response time.

| Fault | Intervention | Detection |
| --- | --- | --- |
| 1 Navigation crash | Worker exits with code 91 | Heartbeat age exceeds 180 ms |
| 2 Joystick disconnect | Input worker sleeps | Same deadline |
| 3 Frozen sensors | Heartbeats continue with unchanged range and sequence | Sample age exceeds 220 ms |
| 4 Display failure | Readout worker exits with code 94 | Missing heartbeat, speed readout unavailable |
| 5 CPU overload | Bounded 350 ms spin in navigation | Missing heartbeat |
| 6 Command conflict | Navigation asserts forward and reverse together | Supervisor checks both flags |

When detection latches, target velocity and yaw rate become zero. The model limits linear deceleration to 3.4 m/s² in this state. A collision can stop motion immediately. After a configured 900 ms observation period the parent reaps or terminates the failed worker and forks a replacement. The ready state requires fresh heartbeats, a current sensor sample, no conflict, zero motion and at least 250 ms since replacement. A new PID alone cannot release the lock. Resume requires a separate command and neutral input and navigation. A failed second component can hold the system locked. The lab supports one injected failure at a time. It does not protect against loss of the supervisor, kernel failure or arbitrary corrupted memory.

## Reproducible comparison

One native loop advances both chairs with the same monotonic delta, pedestrian positions and obstacles. Before injection they share one pose. At injection the experimental baseline holds the last navigation command indefinitely, ignoring subsequent health and user input. This is an illustrative assumption, not a claim about products. The protected chair continues under supervision. Two Futures drives forward, requests injection near 1.8 seconds and records through 6 seconds. Both render views read the same captured frame. The stored trajectory controls wheel rotation, doors, pedestrians and the camera. The decorative breathing animation also uses simulation time.

Positions are metres, yaw is radians, speed is m/s and timestamps are monotonic milliseconds since process start. Positive z is forward, mapped to negative Three.js z. The kinematic integrator caps each step at 80 ms. The ramp changes visual height and pitch. There is no slope force, tire, body, clinical or contact dynamics model. Collision envelopes approximate furniture and people.

## Native implementation audit

[Supervisor and workers](../native/main.cpp) · [Freshness and dynamics](../native/model.hpp) · [QNX toolchain](../native/qnx.cmake)

| Mechanism and source location | What it contributes | Boundary |
|---|---|---|
| QNX ChannelCreate with _NTO_CHF_FIXED_PRIORITY in main | A single receiver accepts worker requests and timer pulses. Fixed priority prevents sender-driven priority changes on the receiving thread. | A single receiver is also a single point of failure. |
| QNX ConnectAttach with _NTO_SIDE_CHANNEL in main and child | Workers attach to the parent's local channel. The timer uses a separate connection. Side-channel IDs avoid occupying normal file descriptors. | Connections are local to the guest. SSH carries host requests separately. |
| QNX MsgSend, MsgReceive, MsgReply in child and main | A Beat request blocks its sender until a Command reply. The receiver handles one request at a time, with at most one in flight per worker. | A hung supervisor can block senders. The code checks the PID and slot from the payload, assumes trusted children and does not authenticate a sender. |
| QNX SIGEV_PULSE_INIT with POSIX timer_create and timer_settime | A CLOCK_MONOTONIC timer queues a pulse at priority 15 every nominal 20 ms. The loop can check a silent worker independently of incoming messages. | The code treats every zero receive ID as a tick. It assumes one pulse source. Delays and coalescing are possible. |
| POSIX sched_setscheduler with SCHED_RR in the QNX branch | Supervisor priority 15 takes precedence over worker priority 10 when both compete for the same CPU. Startup fails on rejected priority changes. | This does not reserve a core, bound IPC latency or prove a deadline. |
| POSIX fork, waitpid and kill on both backends | Child failure leaves the parent and other workers in separate address spaces. The parent reaps or terminates one worker and replaces it. | Processes share an executable and trust domain. There is no redundant supervisor or privilege sandbox. |

### What happens when navigation exits?

```sequenceDiagram
  participant H as Host
  participant S as Supervisor
  participant N as Navigation
  participant T as QNX timer
  H->>S: fail 1
  N->>S: Beat
  S->>N: Command with fault 1
  Note over N: Worker exits
  T-->>S: Periodic pulses
  Note over S: Heartbeat too old, latch braking
  H->>S: Early resume
  Note over S: Reject and continue braking
  S->>N: Fork replacement after observation interval
  N->>S: Beat from new PID
  S->>N: Command
  Note over S: Ready and still locked
  H->>S: Neutral input then explicit resume
  Note over S: Clear latch only if guards pass
  H->>S: Fresh movement intent
```

**Review findings.** Detection uses worker send time, not arrival time. Input expiration uses the parent's receipt time. Delayed host input can therefore arrive as a new command. The model integrates a capped time step and the supervisor writes telemetry synchronously. A blocked output pipe or slow process replacement can delay checks. The implementation ignores the return value of MsgReply. The app handles controlled single faults, with no evidence of tolerance to arbitrary IPC corruption, supervisor stalls or concurrent failures. The comparison uses one loop, so it cannot measure independent OS scheduling between the two policies.

### Reading the evidence

The [transcript](qnx-verification.txt) records build lines, binary hashes, guest identity and harness results. Its source revision identifies the original local build. The [trace](qnx-navigation.json) is a separate run with host commands indexed by the last observed guest frame. The Black Box UI records a different per-session snapshot. Neither capture is a kernel trace. See the [codelab](QNX-TUTORIAL.md) for assertions you can repeat.

## Incident semantics

Black Box snapshots the current journey on entry. Open it again to refresh. The in-memory window holds at most 15,000 frames, dropping 500 at a time. Reloading discards it. Reports contain the observed frames, transition events and incident summaries. A worker tuple is [PID, sequence, send time]. Negative event times mean pending. `injected` is acceptance of the request, `detected` is supervisor detection, `stopped` is first zero speed and yaw rate, `restarted` is worker replacement and `ready` is the current recovery-ready timestamp, which can reset if freshness is lost. Recovery is ready minus injection and includes deliberate waits. For an unexpected outage the first observed detection is the only available start. The user's decision time is separate. These are sampled application observations. They exclude the browser-to-core request path and cannot establish real-time guarantees. A delayed browser or congested socket can skip observations. Never interpret a portable run as a QNX measurement.

## Playback and data provenance

Black Box has two sources. My journey freezes the browser session on entry. QNX replay reads the selected [guest recording](VALIDATION.md#additional-failure-lab-recordings) directly. The Demo buttons open these recordings without injecting faults into the current journey. Replay this incident instead snapshots the live journey and starts shortly before the fault. Neither replay sends a resume command. Selecting a milestone seeks to the corresponding guest timestamp. The guide uses the first frame with a healthy replacement and the first cleared incident after it. Host request times identify the last observed frame and do not establish an exact processing time. The original capture retains the raw input sequence. Download report exports a derived event summary and frames with a source label.

The timeline plots absolute speed in m/s against guest or host simulation time. A vertical orange marker indicates injection. In Two Futures the teal line is supervised motion and the orange curve is the baseline. The displayed distance gap is the difference in forward positions in the straight-line trial. The stop interval starts at injection. Changing playback rate only changes presentation time.
