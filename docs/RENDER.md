# Run the portable simulator on Render

Use the [deployment branch](https://github.com/mridul12-cat/Lifeline/tree/deploy/render-free). The [verified release](https://github.com/mridul12-cat/Lifeline/tree/530b61edc2fe08c68bb3fde2e0e483f76deaa1b2) remains separate. Live sessions run the Linux backend. **QNX recording** plays six stored traces from an emulated QNX guest. Hosted timing is unsuitable for assessing QNX or wheelchair safety.

## Create one free web service

1. Sign in to [Render](https://dashboard.render.com/) with a free workspace. Check remaining [free allowances](https://render.com/docs/free) for instance hours, builds and outbound traffic. Use a workspace without a payment method. If asked to pay, add billing or start a trial, stop.
2. Choose **New → Web Service**. Connect GitHub and select **mridul12-cat/Lifeline**. Give Render access only to this repository. Choose branch **deploy/render-free** before confirming the runtime.
3. Choose a unique service name and the nearest available region. Select **Docker** and **Free**. Leave Root Directory blank, Dockerfile Path as `./Dockerfile` and Docker Build Context as `.`. Leave Docker Command empty.
4. Under Advanced set Health Check Path to `/healthz` and Auto-Deploy to **Off**. Leave environment variables, secrets, disks and additional services empty. Render supplies PORT. No QNX account or SSH key is needed.
5. Confirm the estimate is **$0** and click **Deploy Web Service**. Wait for Live and open the generated HTTPS URL in Chromium with WebGL 2 enabled. For later changes use Manual Deploy after reviewing the branch.

Alternatively, use **New → Blueprint**, select the same repository and **deploy/render-free** as the Blueprint source, then select `render.yaml` at the root. Review the proposed single free web service before applying. Use only one deployment method. If the branch cannot be selected, use the manual steps above.

## Check the public URL

- Visit `/healthz` and expect `ok`. The root page should show **Portable Simulation**. The browser upgrades the same host at `/core` over WSS. No second public port is needed.
- Drive with W, open Failure Lab and inject navigation crash. Release W. Check for zero speed, replacement and a required confirmation. Open a second tab to check that it stays independent.
- Open Two Futures and replay the six-second trial. In Black Box select a QNX recording, scrub and download JSON. The local incident buffer lives in the browser. Export before reconnecting or reloading.
- Free services can sleep after inactivity. Render handles the initial wait before sending HTML. The app explains cold starts while the renderer and socket connect. Do not run keep-alive pings to prevent sleep.

## Session limits

Node serves only the compiled page, supported assets and health response. Each accepted socket launches a separate supervisor with four workers. The production path never invokes SSH. The service allows eight simultaneous simulations, including the extra temporary socket per Two Futures trial. Four visitors can each run a comparison simultaneously if no other sessions occupy slots. This is a capacity limit, not a throughput guarantee.

Sessions end after 30 minutes. Disconnected clients may reconnect explicitly to a fresh stationary journey. Inputs and resume commands are never replayed. When full, wait for a slot and reconnect, or retry the comparison. Closing tabs releases capacity. Browser recordings can be reviewed independently of the live core.

The server checks browser origins, limits command payloads to 64 bytes and 60 commands per second per socket, and disconnects slow readers. Ping checks run every 20 seconds. Disconnect closes supervisor input. After 1.5 seconds a stuck process group is killed. Tini reaps orphans. Node uses a 128 MiB old-generation heap limit. Render enforces service-wide resources. No accounts, persistence, per-user quotas or guaranteed availability are provided. Monitor usage and suspend the service before free allowances run out.

## Verify before deploying

Run from the checkout root on Linux with Node 24, Docker BuildKit and npm. Keep QNX_GUEST unset. The container needs no mounts. Run the WebSocket suite only on your own idle local service because it temporarily uses all slots.

~~~sh
unset QNX_GUEST
npm ci
docker build -t lifeline:render .
docker run --rm -d --name lifeline-check -e PORT=10000 -p 127.0.0.1:10000:10000 lifeline:render
curl -f http://127.0.0.1:10000/healthz
node tests/hosted.mjs
CONTAINER_PORT=10000 npx playwright test -c playwright.hosted.ts tests/browser.spec.ts
docker stop lifeline-check
~~~

To test without Docker, run the following. Install Chromium with `npx playwright install chromium` if needed.

~~~sh
npm run native
npm test
VITE_HOSTED=true npm run build
npx playwright test -c playwright.hosted.ts tests/browser.spec.ts
PORT=10000 node server.mjs
~~~

Run `node tests/hosted.mjs` in a second terminal. The browser suite uses its own port 10081. A production build needs the hosted flag for the deployment label. The Dockerfile supplies it automatically.
