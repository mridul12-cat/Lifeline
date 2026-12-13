import { WebSocketServer } from "ws";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { loadEnv } from "vite";
const previewHost = loadEnv(
  "development",
  process.cwd(),
  "PREVIEW_HOST",
).PREVIEW_HOST;
function attach(server) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 64 });
  server.httpServer?.on("upgrade", (req, socket, head) => {
    if (req.url != "/core") return;
    if (
      sockets.clients.size >= 12 ||
      !req.headers.origin ||
      !URL.canParse(req.headers.origin) ||
      (new URL(req.headers.origin).host !== req.headers.host &&
        new URL(req.headers.origin).hostname !== previewHost)
    )
      return socket.destroy();
    sockets.handleUpgrade(req, socket, head, (ws) => {
      const proc = process.env.QNX_GUEST
        ? spawn("ssh", [
            "-T",
            "-o",
            "BatchMode=yes",
            process.env.QNX_GUEST,
            "/tmp/lifeline",
          ])
        : spawn("./build/lifeline");
      proc.stderr.pipe(process.stderr, { end: false });
      proc.stdin.on("error", () => ws.close());
      proc.on("error", () => ws.close());
      proc.on("close", () => ws.close());
      createInterface({ input: proc.stdout }).on("line", (line) => {
        if (
          line.startsWith("{") &&
          ws.readyState === 1 &&
          ws.bufferedAmount < 262144
        )
          ws.send(line);
      });
      ws.on("message", (data) => {
        if (/^(move -?[01] -?[01]|fail [1-6]|resume|reset)$/.test(String(data)))
          proc.stdin.write(data + "\n");
      });
      ws.on("error", () => ws.terminate());
      ws.on("close", () => proc.stdin.end());
    });
  });
}
export default {
  plugins: [
    {
      name: "lifeline",
      configureServer: attach,
      configurePreviewServer: attach,
    },
  ],
  server: {
    strictPort: true,
    allowedHosts: previewHost ? [previewHost] : [],
  },
};
