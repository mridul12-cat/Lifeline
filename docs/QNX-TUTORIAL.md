# When the heartbeat lies
## Build and test a process watchdog on QNX SDP 8.0

A virtual wheelchair is moving toward a hospital garden. Navigation crashes. The supervisor must notice the silence, stop the chair and keep it stopped until the rider confirms. Now try a harder failure. A range sensor answers every request with an old measurement. Which check catches it?

In this lab you will cross-compile a five-process C++ application, boot it in an x86-64 QNX guest, inject both failures and reconstruct a recovery from monotonic timestamps. Everything runs in simulation. Never connect the exercise to medical equipment.

**Audience** — Developers familiar with a Linux terminal and basic C++. No prior QNX experience required. Start in the root of an extracted LIFELINE source release or repository checkout. All source and test files used below are included.

| Route | Requirements | Finish line |
|---|---|---|
| Trace lab | Node.js 24 | Analyze a recorded QNX incident in sections 1 and 6 |
| Full lab | Linux x86-64, licensed QNX SDP 8.0, QEMU, Node.js 24 | Reproduce the experiment on your own guest through section 7 |

If you have Git, start with a fresh checkout. Skip this block if you already extracted the source.

~~~sh
git clone https://github.com/mridul12-cat/Lifeline.git
cd Lifeline
~~~

**Reproducibility** — The trace exercise uses fixed data. The native path was exercised on Linux with a licensed x86-64 guest under TCG. Account eligibility, installation paths, available image components, host ports and SSH identities depend on your machine. Keep the guest private and use a disposable image.

### 1. Make a prediction before you run anything

Read [the freshness checks](../native/model.hpp) in Guard::stale. A heartbeat can be at most 180 ms old. A range sample can be at most 220 ms old. Suppose both were last updated at 100 ms. At 300 ms, the worker has sent another heartbeat at 280 ms but repeated the sample sequence. Should the chair stop yet? What about 340 ms?

At 300 ms the sample age is 200 ms. At 340 ms it is 240 ms, beyond the threshold even if the worker is still communicating. Checking the measured distance alone would incorrectly flag a stationary chair. The sequence distinguishes repeated values from repeated samples.

Open the [recorded trace](qnx-navigation.json). Run this inspection from the source root. You can run the same code later on your own capture by changing the filename.

```sh
node - docs/qnx-navigation.json <<'JS'
const assert = require('node:assert/strict')
const {frames,commands} = JSON.parse(require('node:fs').readFileSync(process.argv[2]))
assert(frames.every(f => f.backend === 'QNX'))
const start = frames.find(f => f.injected >= 0)
const ready = frames.find(f => f.ready >= 0)
const resumes = commands.filter(c => c.command === 'resume')
assert(start.safe.v > 0 && ready.bad === 0)
assert.notEqual(start.workers[0][0],ready.workers[0][0])
const lock = frames.filter(f => f.t >= ready.ready && f.t <= resumes[1].afterFrame)
assert(resumes[0].afterFrame < ready.ready)
assert(lock.length && lock.at(-1).t - ready.ready >= 1000)
assert(lock.every(f => f.safe.v === 0 && f.safe.z === ready.safe.z && f.ready >= 0))
assert(frames.at(-1).injected < 0 && frames.at(-1).safe.v > 0)
console.table(['detected','stopped','restarted','ready'].map(event =>
  ({event, guestMs:ready[event], elapsedMs:ready[event]-start.injected})))
console.log('Navigation PID',start.workers[0][0],'→',ready.workers[0][0])
JS
```

**Visual cross-check** — With the [host app](../README.md) running, click Watch QNX replay. Every milestone reads the same JSON. At Healthy, still locked compare the navigation PID and chair speed with your calculation. Use the graph to scrub and the speed control to change playback rate. This view is a recording even when the running backend is Linux.

The included run yields elapsed values of 220, 740, 1120 and 1380 ms. They are observations from one emulated guest. Your PIDs and times will differ. The assertions check behavior independently of those exact numbers.

### 2. Prepare a licensed cross-build

Use a Debian or Ubuntu x86-64 development machine. The recorded run used Debian 13, QEMU 10.0.13 with software emulation and QCC 12.2.0. Allow several GB of free space. Install these host packages if missing, and install Node.js 24 with npm separately.

```sh
sudo apt-get install build-essential cmake file openssh-client qemu-system-x86 qemu-utils seabios
```

Obtain [QNX Everywhere](https://www.qnx.com/products/everywhere/) if eligible for free non-commercial use. In myQNX License Manager accept and deploy the SDP 8.0 license. Install the official QNX Software Center and use its account interface to activate the seat and install SDP 8.0 with x86-64 host tools, target runtime, networking and image utilities. Our baseline was com.qnx.qnx800. Keep logs, entitlement data, keys and images private. No license key belongs in this repository.

In Bash, set the installation path to the directory containing qnxsdp-env.sh. Keep this terminal for the rest of the lab. The headless Node tests use only built-in modules.

```sh
export PROJECT="$PWD"
source "$HOME/qnx800/qnxsdp-env.sh"
command -v q++ mkqnximage qemu-system-x86_64 ssh node
node --version
unset QNX_GUEST
./scripts/qnx-check.sh
file build-qnx/lifeline
```

**Checkpoint** — Both executables must build. Look for gcc_ntox86_64 on the compiler lines and /usr/lib/ldqnx-64.so.2 on the file line. A host Linux loader means you are inspecting the wrong binary. [The toolchain](../native/qnx.cmake) selects QNX, the compiler variant and the target sysroot. QCC defines __QNXNTO__ automatically. This step proves a build only.

### 3. Boot a private guest without a network bridge

Use a new image directory and an ephemeral SSH key. Run the following once in the same Bash shell. This configuration uses software emulation and a loopback-only forwarded port. It requires no KVM device. Verify that port 22228 is free first. The guest is disposable and the helper will overwrite /tmp/unit and /tmp/lifeline **inside it**.

```sh
umask 077
export LAB="$(mktemp -d)"
mkdir "$LAB/vm" "$LAB/bin"
ssh-keygen -q -t ed25519 -N '' -f "$LAB/key"
cd "$LAB/vm"
mkqnximage --type=qemu --arch=x86_64 --ssh-ident="$LAB/key.pub" --sshd-pregen=yes
test -s output/disk-qemu && test -s local/misc_files/ssh_host_ed25519_key.pub
qemu-system-x86_64 -accel tcg -cpu max -smp 2 -m 768 \
  -display none -vga none -serial file:output/console -monitor none \
  -drive file=output/disk-qemu,format=raw,if=ide \
  -netdev user,id=net0,restrict=on,hostfwd=tcp:127.0.0.1:22228-:22 \
  -device virtio-net-pci,netdev=net0,romfile= \
  -object rng-random,filename=/dev/urandom,id=rng0 -device virtio-rng-pci,rng=rng0 &
VM_PID=$!
tail -F output/console
```

Wait for **Startup complete** and the QNX version. Press Ctrl+C to exit tail. The emulator runs in the background. If QEMU cannot find firmware, supply the installed SeaBIOS file with -bios and the QEMU data directory with -L. See [mkqnximage options](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.utilities/topic/m/mkqnximage.html).

Pin the guest host key generated locally. This temporary SSH wrapper lets the supplied scripts use a private configuration without editing your ordinary SSH settings.

```sh
awk '{print "[127.0.0.1]:22228",$1,$2}' local/misc_files/ssh_host_ed25519_key.pub > "$LAB/known"
cat > "$LAB/config" <<CFG
Host lifeline-qnx
  HostName 127.0.0.1
  Port 22228
  User root
  IdentityFile $LAB/key
  IdentitiesOnly yes
  StrictHostKeyChecking yes
  UserKnownHostsFile $LAB/known
  ConnectTimeout 10
CFG
printf '%s\n' '#!/bin/sh' 'exec /usr/bin/ssh -F "$LAB/config" "$@"' > "$LAB/bin/ssh"
chmod 700 "$LAB/bin/ssh"
export PATH="$LAB/bin:$PATH"
export QNX_GUEST=lifeline-qnx
cd "$PROJECT"
ssh -T -o BatchMode=yes "$QNX_GUEST" 'uname -a; pidin info'
```

**Checkpoint** — Expect QNX, release 8.0.0 and x86_64. If host key verification fails, compare the generated public key and check the port. Never disable host key checking.

### 4. Read one control cycle

Open [native/main.cpp](../native/main.cpp). Follow each symbol in order.

Start at `priority(int p)`. The supervisor requests round-robin scheduling at priority 15 and workers at 10. The channel uses `_NTO_CHF_FIXED_PRIORITY` so servicing a lower-priority request does not change the receiver's priority. Scheduling alone cannot tell whether data is fresh.

1. In main, ChannelCreate creates the supervisor's channel. ConnectAttach gives the timer a connection. SIGEV_PULSE_INIT configures a pulse delivered by a periodic CLOCK_MONOTONIC timer.
2. In child, each worker connects to the parent and calls MsgSend with a Beat. It waits for a Command. A worker cannot send its next heartbeat while this call is outstanding.
3. MsgReceive returns a positive receive ID for a request. The reply lambda checks the worker slot and PID, updates timestamps and prepares the next command. MsgReply releases the sender.
4. A zero receive ID denotes a pulse. The loop advances to deadline checks without replying. The clock can therefore wake the supervisor even after navigation exits. The nominal 20 ms period is a design setting.
5. Read the resume condition. Predict what happens if you request resume before recovery, or keep pressing forward after restart. Test both below.

### 5. Inject the failure

```sh
./scripts/qnx-check.sh
node tests/qnx-trace.mjs > "$LAB/navigation.json"
```

The [guest helper](../scripts/qnx-check.sh) checks the OS, copies both executables, runs unit assertions and launches [six fault tests](../tests/process.mjs). Expect six “Passed fault” lines followed by “Expired command stopped”. A nonzero exit needs investigation even if some lines passed.

The [trace test](../tests/qnx-trace.mjs) accelerates, requests failure 1 and sends a premature resume. It holds forward intent through recovery, waits at least one second at rest, requests neutral input, confirms resume and drives again. Repeat the entire section 1 analysis block, replacing `docs/qnx-navigation.json` with `"$LAB/navigation.json"` in its first line. For a second observation, run the browser against this guest.

```sh
npm ci
npx vite --host 127.0.0.1 --port 3000
```

Open http://127.0.0.1:3000 and check **QNX sim**. Select Failure Lab, drive and inject Frozen sensors. Release the key. Open Black Box and download the report. Inspect workers[2] as [PID, sequence, send time]. Find an advancing send time with a repeated sequence and unchanged sample timestamp. Repeat with Navigation crash and inspect workers[0]. Stop Vite with Ctrl+C before cleanup.

### 6. Explain the result

| Question | Evidence in the supplied guest capture |
| --- | --- |
| When did the fault enter the model? | The host requested injection after frame 1121. The guest accepted it at 1141 ms. Use the latter as time zero. |
| Did recovery mean movement? | The navigation PID changed from 901142 to 905238. From 2521 through 3681 ms the model stayed stationary. |
| What released the lock? | The early request after frame 1361 failed. A fresh confirmation after frame 3681 cleared the lock by frame 3701. Subsequent input produced 0.51 m/s at the last sample. |
| Why did detection exceed 180 ms? | The threshold is relative to the last heartbeat. Fault acceptance, worker receipt, timer ticks and scheduling occur at different instants. |

**Extension** — In the frozen sensor recording, calculate t minus sample at detection and compare it with t minus workers[2][2]. Explain why a heartbeat-only watchdog could continue indefinitely. A fresh range sample requires a sequence change, even when its numerical value stays constant.

Run this from the repository root with Node alone.

~~~sh
node - docs/qnx-sensors.json <<'JS'
const {frames} = JSON.parse(require('node:fs').readFileSync(process.argv[2]))
const f = frames.find(frame => frame.detected >= 0)
console.log('Sample age (ms)', f.t - f.sample)
console.log('Heartbeat age (ms)', f.t - f.workers[2][2])
JS
~~~

The first detected frame shows **231 ms** for the sample and **9 ms** for the heartbeat. Only the sample exceeds its limit. To repeat on your own running guest after section 5, run `node tests/qnx-trace.mjs 3 > "$LAB/frozen.json"` and substitute `"$LAB/frozen.json"` for the input above. Compare the two ages against their thresholds.

### 7. Troubleshoot and close the lab

| Symptom | Check |
| --- | --- |
| Missing compiler or license | Source the correct environment in the current shell. Check activation in Software Center and the installed x86-64 variant. |
| Image build refuses the directory | Use an empty directory. Keep SSH keys outside it. |
| SSH times out | Read output/console. Confirm sshd, virtio networking, port forwarding and the guest host key. |
| Scheduling fails or the loader is missing | Inspect the guest security policy for SCHED_RR and install the matching target runtime. Retain failed runs. |
| Unexpected timeouts | Check host CPU contention and guest scheduling. Emulation does not establish worst-case latency. |

Close the browser bridge, preserve any private traces you need, then stop only this lab's VM from the original shell.

```sh
ssh "$QNX_GUEST" sync
kill "$VM_PID"
wait "$VM_PID" || true
unset QNX_GUEST
export PATH="${PATH#"$LAB/bin:"}"
```

The temporary directory contains a private SSH identity and licensed guest material. Keep it out of version control. Compare [the verification transcript](qnx-verification.txt) with your run and review the [architecture and limits](ARCHITECTURE.md).
