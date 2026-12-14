# LIFELINE
**Every Millisecond Matters.**

**[Deploy the portable simulator on Render Free](docs/RENDER.md)** · This branch hosts Linux simulations and replays recorded QNX telemetry.

![Maya facing the garden signs in a sunlit hospital corridor](docs/assets/journey.jpg)

Maya is on her way to meet her younger sister in the hospital garden. Halfway down the corridor, navigation crashes. The software can restart a process. **Who gets to decide when the chair moves again?**

LIFELINE lets you drive a virtual wheelchair, break one part of its software and inspect the consequences. A C++ supervisor brings the simulation to a controlled stop. Even after the failed worker returns, Maya must confirm before driving again.

**[Start the QNX 8.0 codelab](docs/QNX-TUTORIAL.md)** · [Run on Linux](#run-locally) · [Build for QNX](#run-on-qnx-80) · [Inspect the evidence](docs/VALIDATION.md)

Research simulation only. No physical hardware validation, medical certification or clinical use. Never connect this software to medical equipment.

## One crash, two futures

![Two Futures showing the baseline continuing while the supervised chair stays locked](docs/assets/comparison.jpg)

Both chairs receive the same fault. The experimental baseline keeps the last command. The supervised model checks whether its inputs are still trustworthy. Scrub the two trajectories together to see where they diverge.

### What the QNX guest recorded

In a separate [navigation trace](docs/qnx-navigation.json), the chair was moving at 1.53 m/s. Times below start when the guest accepted the fault.

| Elapsed | Observation |
| ---: | --- |
| 220 ms | Supervisor detected the failure |
| 740 ms | Simulated chair reached zero speed |
| 1,120 ms | Navigation PID changed from 901142 to 905238 |
| 1,380 ms | Recovery ready, motion still locked |

The chair remained stationary for another 1,160 ms until confirmation. These are observations from **one QNX 8.0.0 x86-64 run under QEMU 10.0.13 software emulation (TCG)**, including configured waits. They provide no hardware timing guarantee.

Choose **Watch QNX replay** to inspect this run without an SDK. Compare **Chair stops** with **Healthy, still locked**, then play through **Resume confirmed**. The recording is independent of the live backend.

## Why QNX matters

A failed worker cannot be responsible for announcing its own disappearance. A periodic monotonic timer wakes the supervisor even when messages stop arriving. Separate processes let it replace one worker while retaining the chair state and the rider's resume lock.

~~~mermaid
flowchart TD
  subgraph Q["QNX 8.0 guest"]
    C["ChannelCreate · MsgReceive"]
    N[Navigation] <-->|"MsgSend / MsgReply"| C
    J[Joystick] <-->|"MsgSend / MsgReply"| C
    S[Sensors] <-->|"MsgSend / MsgReply"| C
    D[Display] <-->|"MsgSend / MsgReply"| C
    T["CLOCK_MONOTONIC timer"] -->|"20 ms pulses"| C
    C --> V["Supervisor · freshness, braking and resume"]
    P["SCHED_RR · supervisor 15, workers 10"] -.-> V
  end
  V <-->|"SSH · stdin and stdout"| B["Vite WebSocket bridge"]
  B <-->|"Commands and telemetry"| U["React + TypeScript · Three.js digital twin"]
~~~

The fixed-priority channel keeps the supervisor's scheduling priority independent of the sender. A heartbeat proves a worker answered. A separate sequence check catches a sensor returning the same old sample. [Read the implementation audit](docs/ARCHITECTURE.md) or [follow the C++ loop](native/main.cpp).

## Explore the four experiences

| Experience | Try it |
| --- | --- |
| The Journey | Hold W or ↑. Use A/D to steer, S to reverse, Space to brake and C to switch camera. Pass the cart on its left and stay near the centre through the doors. The speaker enables synthesized ambience. |
| Failure Lab | Choose Demo beside any fault for a guided QNX recording. For live injection, hold W and select the fault name. Release the key. Observe braking, worker replacement and the locked state. Choose Replay this incident to review your own run, or confirm resume and press W again. |
| Two Futures | Select any fault. Both views share the same native run. After six seconds, scrub or replay. The left model holds its last command. Compare the speed curves and distance gap. |
| Black Box | Choose My journey after an incident or QNX replay to switch between [six guest captures](docs/VALIDATION.md#additional-failure-lab-recordings). Select a timestamp, scrub or play the snapshot and download the raw frames, events and incident summary as JSON. Reopen to refresh. Export before reloading. |

| Failure Lab · six scenarios | Recovery · rider confirmation |
| --- | --- |
| ![Fault menu with six injection and demo controls](docs/assets/failure-lab.jpg) | ![Navigation worker recovered with motion locked pending confirmation](docs/assets/recovery.jpg) |
| **Black Box · local incident** | **Black Box · QNX recording** |
| ![Local navigation events and replay timeline](docs/assets/incident.jpg) | ![Recorded frozen sensor incident during braking with sample age highlighted](docs/assets/qnx-braking.jpg) |

Screenshots use the Linux portable build. The QNX recording panel plays [preserved guest telemetry](docs/qnx-sensors.json). The live backend is identified separately as **Portable sim** or **QNX sim**.

## Run locally

The tested portable path uses Linux, a C++17 compiler, Make, CMake 3.18+ and Node.js 24 with npm. Use a current Chromium browser with WebGL 2, worker animation frames and OffscreenCanvas. Hardware acceleration improves frame rate. No remote APIs, runtime AI, paid services, external assets or physical devices are needed.

```sh
git clone https://github.com/mridul12-cat/Lifeline.git
cd Lifeline
unset QNX_GUEST
npm ci
npm run native
npx vite --host 127.0.0.1 --port 3000
```

Open [127.0.0.1:3000](http://127.0.0.1:3000). The Vite server also hosts the WebSocket bridge. Opening index.html directly or hosting only dist will not start the simulator. Run from the project root. Keep the terminal open. The alternative npm run dev command binds all interfaces and should only be used on a trusted network.

## Run on QNX 8.0

Follow [codelab sections 2–3](docs/QNX-TUTORIAL.md) to install a licensed SDP, build a private image and configure a running x86-64 QEMU guest with batch SSH. Eligible non-commercial developers can check QNX Everywhere. Neither SDK nor image is included.

From the repository root in the configured host shell, with the portable server stopped, adjust the SDP path and SSH alias as needed.

~~~sh
npm ci
source "$HOME/qnx800/qnxsdp-env.sh"
export QNX_GUEST=lifeline-qnx
./scripts/qnx-check.sh
npx vite --host 127.0.0.1 --port 3000
~~~

The helper cross-compiles both binaries, checks the guest OS, deploys them to a disposable guest and runs unit, six fault and command expiry checks. Open [the app](http://127.0.0.1:3000) and check **QNX sim**. With QNX_GUEST unset, the helper only cross-compiles and Vite uses the local Linux binary.

The [original build and test record](docs/qnx-verification.txt) covers QCC 12.2.0, QNX guest tests and bridge telemetry. [Validation notes](docs/VALIDATION.md) distinguish test runs from the recorded examples.

## Verify the portable project

Stop the interactive server with Ctrl+C so Playwright can manage its own instance. After the portable native build, run the following from the repository root with QNX_GUEST unset.

```sh
npm test
npm run build
# If /usr/bin/chromium is unavailable, install the Playwright browser once.
npx playwright install chromium
npm run e2e
```

CTest exercises the chair dynamics and freshness rules. Vitest checks timeline selection and event extraction. The Node process harness drives the compiled binary and checks PID changes, stopping, premature resume rejection and command expiration. Playwright starts or reuses the local app.

## Troubleshooting

- **Core disconnected** — Verify that build/lifeline exists and that QNX_GUEST is unset for a Linux run. Restart Vite after changing backend settings.
- **Blank scene** — Check WebGL 2 and OffscreenCanvas support in a current Chromium build. The native tests can run without a browser.
- **Resume is unavailable** — Release driving keys, wait for fresh worker signals and a complete stop, then confirm. A restart never grants motion on its own.
- **Report appears out of date** — Leave Black Box and reopen it. Export before reloading the tab.

## Source map

- [native/model.hpp](native/model.hpp) — chair motion, collision envelopes and freshness checks
- [native/main.cpp](native/main.cpp) — process lifecycle, protocol, fault injection and paired trajectories
- [vite.config.mjs](vite.config.mjs) — local and SSH-backed WebSocket sessions
- [src/world.ts](src/world.ts) — original procedural geometry, characters, lighting, doors and cameras
- [src/main.tsx](src/main.tsx) and [src/data.ts](src/data.ts) — controls, playback, audio and recording

Project code and procedural assets are under [MIT](LICENSE). Third-party packages retain their own licenses. The app uses Three.js, React, Lucide icons, Inter and Space Grotesk via Fontsource. See [third-party notices](THIRD-PARTY-NOTICES.txt). QNX tools and guest images require separate authorization and are excluded from the release.
