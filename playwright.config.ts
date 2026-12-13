import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
const port = process.env.QNX_GUEST ? 3031 : 3000;
const baseURL = "http://127.0.0.1:" + port;
export default defineConfig({
  timeout: 95000,
  expect: { timeout: 14000 },
  use: {
    baseURL,
    viewport: { width: 1100, height: 740 },
    launchOptions: {
      executablePath: existsSync("/usr/bin/chromium")
        ? "/usr/bin/chromium"
        : undefined,
      args: ["--enable-unsafe-swiftshader"],
    },
  },
  webServer: {
    command: "npx vite --host 127.0.0.1 --port " + port,
    url: baseURL,
    reuseExistingServer: true,
  },
});
