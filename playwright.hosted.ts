import config from "./playwright.config";
import { defineConfig } from "@playwright/test";
process.env.HOSTED_TEST = "1";
const port = process.env.CONTAINER_PORT;
const baseURL = "http://127.0.0.1:" + (port || "10081");
export default defineConfig({
  ...config,
  use: { ...config.use, baseURL },
  webServer: port ? undefined : { command: "PORT=10081 node server.mjs", url: baseURL },
});
