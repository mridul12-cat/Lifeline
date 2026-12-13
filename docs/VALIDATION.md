# Verification record

The original evidence is preserved byte for byte from the verified source snapshot. The release checks below used the same native code. Times in the published trace belong to the original QNX run, not to a statistical sample.

| Environment | Checks completed on December 12, 2026 |
|---|---|
| Debian 13 x86-64, GCC 14.2, Node 24 | Clean source extraction, npm ci, CMake build, CTest dynamics, two Vitest checks, six subprocess fault cases, command expiry, TypeScript and Vite build |
| Chromium on Linux | Playwright drove the chair, switched to Failure Lab while moving, injected a crash, confirmed zero speed and resumed. It selected an incident in Black Box, downloaded and parsed JSON, replayed Two Futures, scrubbed to 3 s, switched camera and reached the garden. |
| QNX 8.0.0 x86-64 on QEMU 10.0.13 TCG | Repeated scripts/qnx-check.sh and tests/qnx-trace.mjs. Unit checks, all six faults, expiry and the explicit resume assertions passed. |
| Codelab reproduction | Built a fresh guest disk and key pair using the installed SDK. Used explicit local firmware paths and waited for serial startup. Ran the SSH checks and analyzed both the original and fresh traces. Both passed. |

The original browser regression used the portable backend. The original QNX verification separately exercised the SSH WebSocket path.

## Browser verification with the guest

After the UI update, Chromium also exercised the production bundle against a live QNX 8.0.0 guest through Vite preview and SSH. The test paused the bundled recording at three milestones, returned to live driving, injected the navigation crash, confirmed recovery, checked the exported backend and incident, replayed the two outcomes, switched camera and reached the garden. Test code is in [browser.spec.ts](../tests/browser.spec.ts).

To repeat, finish the [guest setup](QNX-TUTORIAL.md), keep the guest running and use the same Bash environment with QNX_GUEST exported. Stop any other app server in this checkout. Run npm run build and start the preview with the command below.

```sh
npx vite preview --host 127.0.0.1 --port 3031 --strictPort
```

In a second terminal in the project directory run `QNX_GUEST=lifeline-qnx npm run e2e`. Playwright reuses the preview server. For a Linux run unset QNX_GUEST, build the portable binary and use npm run e2e on port 3000.

## Scope

No physical equipment, worst-case latency, clinical effectiveness or certification was tested.

## Evidence integrity

Run this from the project root on Linux.

```sh
sha256sum -c docs/evidence.sha256
```

- [Guest transcript](qnx-verification.txt) contains selected compiler output, hashes of the original executables and the guest test results. Local paths and the original revision identify the build environment. The release excludes compiled binaries.
- [Trace](qnx-navigation.json) contains the actual host command sequence and guest frames from a separate navigation crash test. Use [section 1 of the codelab](QNX-TUTORIAL.md) to check the interlock without installing QNX.
- [Native review](ARCHITECTURE.md) explains the timing assumptions, single-fault scope and untested failure modes.

## Additional Failure Lab recordings

On December 13, 2026 the same verified executable (SHA-256 beginning 7e936e52) ran on QNX 8.0.0 x86-64 under QEMU TCG. Each recording is a separate run of tests/qnx-trace.mjs over SSH. The original navigation file is unchanged. Each capture includes an intentionally premature resume, the lock after recovery and a separate scripted confirmation followed by motion.

| Harness argument | Raw guest frames and host commands | Affected worker |
|---|---|---|
| 1 (default) | [Navigation crash](qnx-navigation.json) | Navigation |
| 2 | [Joystick disconnect](qnx-joystick.json) | Joystick |
| 3 | [Frozen sensors](qnx-sensors.json) | Sensors |
| 4 | [Display failure](qnx-display.json) | Display |
| 5 | [CPU overload](qnx-overload.json) | Navigation |
| 6 | [Command conflict](qnx-conflict.json) | Navigation |

Verify the five additional files with `sha256sum -c docs/demos.sha256`. After the guest deployment step of the codelab, use `node tests/qnx-trace.mjs 3 > /tmp/frozen.json` with QNX_GUEST exported to repeat the sensor test. The numbers are guest monotonic milliseconds. Playback speed only affects presentation. The 350 ms busy loop and conflicting direction flags describe the injected workload in native/main.cpp. They are not CPU measurements or a capture of individual IPC messages.

## Release provenance

The short revision in the compiler transcript belongs to private development history. The public repository starts with a clean snapshot. The CMake configuration and native files were compared with that original revision and are unchanged. To check the published inputs and saved recordings from the project root, run the following.

~~~sh
sha256sum -c docs/native.sha256
sha256sum -c docs/evidence.sha256
sha256sum -c docs/demos.sha256
~~~

These checks detect changes relative to the manifests. They do not establish that a new build will be byte-identical.

### December 13 release checks

The Linux release checkout passed CTest, eight Vitest checks, all six process scenarios, command expiry, TypeScript and the production build. The existing QNX executable matched the SHA-256 in the transcript. On QNX 8.0.0 x86-64 under QEMU TCG it passed the guest unit test, six scenarios, command expiry and separate navigation and frozen sensor trace assertions.

Two earlier guest suite attempts timed out waiting for simulated speed to exceed 1 m/s, once before the expiry test and once before fault 5. The complete suite passed after a fresh guest boot with the browser suite run separately. No timeout or assertion was changed. The cause of the earlier timeouts was not established. Run CPU-intensive checks separately and retain failed results when evaluating repeatability.

All three Chromium tests passed on the portable release checkout with the guest stopped. They cover the garden journey, injection and resume, paired replay, incident downloads, all six recorded demos and a live frozen sensor replay that preserves the lock. The first concurrent run timed out waiting for garden arrival. The isolated run used the same assertions and deadlines on a separate local Vite port.
