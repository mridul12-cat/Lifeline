import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
test("drive, inject, confirm, inspect, compare and arrive", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const click = (name: string) =>
    page.getByRole("button", { name }).first().click();
  const backend = process.env.QNX_GUEST ? "QNX" : "Portable";
  await page.goto("/");
  await expect(page.locator(".loading")).toHaveCount(0, { timeout: 30000 });
  await expect(page.getByText(process.env.HOSTED_TEST ? "Portable Simulation" : backend + " sim")).toBeVisible();
  await click("Watch QNX replay");
  await expect(page.getByText("QNX recording")).toBeVisible();
  await click("Chair stops");
  await expect(page.locator(".timeline time").first()).toHaveText("1.88 s");
  await expect(page.locator(".telemetry")).toContainText("0.00 m/s");
  await click("Healthy, still locked");
  await expect(page.locator(".telemetry")).toContainText("905238");
  await expect(page.locator(".telemetry")).toContainText("Locked");
  await click("Resume confirmed");
  await expect(page.locator(".telemetry")).toContainText("Enabled");
  await click("The Journey");
  await expect(page.getByText(process.env.HOSTED_TEST ? "Portable Simulation" : backend + " sim")).toBeVisible();
  await page.keyboard.down("w");
  await click("Failure Lab");
  await expect(page.locator(".speed strong")).toHaveText("2.0");
  await click("Navigation crash");
  await page.keyboard.up("w");
  await expect(page.getByText("Confirm resume")).toBeVisible();
  await expect(page.locator(".speed strong")).toHaveText("0.0");
  await click("Confirm resume");
  await expect(page.getByText("All systems online")).toBeVisible();
  await click("Black Box");
  await click("Navigation crash");
  const dl = page.waitForEvent("download");
  await click("Download report");
  const log = JSON.parse(readFileSync(await (await dl).path(), "utf8"));
  expect(log.frames.find((f: any) => f.injected >= 0).safe.v).toBeGreaterThan(
    0,
  );
  expect(log.backend).toBe(backend);
  expect(log.incidents[0].recoveryMs).toBeGreaterThan(0);
  await click("Two Futures");
  await expect(
    page.getByText("Stopped • locked", { exact: false }),
  ).toBeVisible();
  await expect(page.getByLabel("Replay")).toBeEnabled();
  await click("Replay");
  await page.getByLabel("Timeline").fill("3000");
  await expect(page.locator(".timeline time").first()).toHaveText("3.00 s");
  await click("The Journey");
  await page.keyboard.press("c");
  await expect(page.getByText("First person")).toBeVisible();
  await page.getByTitle("Restart journey").click();
  await page.keyboard.down("w");
  await expect(page.getByText("Together again")).toBeVisible({
    timeout: 35000,
  });
  await page.keyboard.up("w");
  expect(errors).toEqual([]);
});

test("play each recorded Failure Lab scenario and export its own trace", async ({
  page,
}) => {
  test.setTimeout(180000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.locator(".loading")).toHaveCount(0, { timeout: 30000 });
  for (let i = 0; i < 6; i++) {
    await page.getByRole("button", { name: "Failure Lab" }).click();
    await page.locator(".demoAction").nth(i).click();
    await expect(page.getByLabel("QNX fault demo")).toHaveValue(String(i));
    await page.locator(".steps button").first().click();
    await expect(page.locator(".telemetry .signal")).toBeVisible();
    await page.getByRole("button", { name: "Chair stops" }).click();
    await expect(page.locator(".telemetry")).toContainText("0.00 m/s");
    await page.getByRole("button", { name: "Healthy, still locked" }).click();
    await expect(page.locator(".telemetry")).toContainText("New PID");
    await page.getByRole("button", { name: "Resume confirmed" }).click();
    await expect(page.locator(".telemetry")).toContainText("Enabled");
    const file = page.waitForEvent("download");
    await page.getByText("Download report").click();
    const report = JSON.parse(readFileSync(await (await file).path(), "utf8"));
    expect(report.backend).toBe("QNX");
    expect(report.frames.find((f: any) => f.injected >= 0).fault).toBe(i + 1);
  }
  await page.getByLabel("QNX fault demo").selectOption("2");
  await expect(page.locator(".timeline time").first()).not.toHaveText("0.00 s");
  await page.getByRole("button", { name: "Braking begins" }).click();
  await expect(page.locator(".signal")).toContainText("Sample age");
  expect(errors).toEqual([]);
});

test("replay a live frozen sensor incident without releasing the lock", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".loading")).toHaveCount(0, { timeout: 30000 });
  await page.getByRole("button", { name: "Failure Lab" }).click();
  await page.keyboard.down("w");
  await expect(page.locator(".speed strong")).toHaveText("2.0");
  await page.locator(".inject").nth(2).click();
  await page.keyboard.up("w");
  await page.getByText("Replay this incident").click();
  await expect(page.getByText("Replay last incident")).toBeVisible();
  await expect(page.locator(".sourceTabs button").first()).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "Failure Lab" }).click();
  await expect(page.getByText("Confirm resume")).toBeVisible();
  await page.getByText("Confirm resume").click();
  await expect(page.getByText("All systems online")).toBeVisible();
});

test("hosted reconnect starts at rest without carrying held keys", async ({ page }) => {
  test.skip(!process.env.HOSTED_TEST, "Production server only");
  await page.addInitScript(() => {
    const NativeSocket = window.WebSocket;
    window.WebSocket = class extends NativeSocket {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        Object.assign(window, { disconnectCore: () => this.close(4000) });
      }
    };
  });
  await page.goto("/");
  await expect(page.getByText("Portable Simulation", { exact: true })).toBeVisible();
  await expect(page.locator(".loading")).toHaveCount(0);
  await page.keyboard.down("w");
  await expect(page.locator(".speed strong")).toHaveText("2.0");
  await page.evaluate(() => (window as any).disconnectCore());
  await page.getByRole("button", { name: /Reconnect with a new session/ }).click();
  await expect(page.getByText("All systems online")).toBeVisible();
  await expect(page.locator(".speed strong")).toHaveText("0.0");
  await page.keyboard.up("w");
});
