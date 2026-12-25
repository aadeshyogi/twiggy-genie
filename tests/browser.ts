import { chromium, expect, type Page } from "@playwright/test";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import type { ChatEvent } from "@twiggy/contracts";

const url = process.env.TEST_DATABASE_URL;
assert(url);
const port = process.argv.includes("--live") ? "35226" : "35225";
const base = "http://127.0.0.1:" + port;
const live = process.argv.includes("--live");
if (live) assert(process.env.GEMINI_API_KEY);
const server = spawn(process.execPath, ["apps/server/main.ts"], {
  stdio: "inherit",
  env: {
    ...process.env,
    DATABASE_URL: url,
    APP_ORIGIN: base,
    PORT: port,
    NODE_ENV: "test",
    GEMINI_API_KEY: live ? process.env.GEMINI_API_KEY : "",
  },
});
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true }).first();
const email = () => randomUUID() + "@example.test";
const password = randomUUID();
async function signup(p: Page, user: string) {
  await p.goto(base);
  await button(p, "New to Twiggy? Sign up").click();
  await p.getByLabel("Email").fill(user);
  await p.getByLabel("Password").fill(password);
  await p.getByLabel("Street address").fill("Test Garden");
  await button(p, "Create account").click();
  await expect(p.locator(".welcome")).toBeVisible();
}
async function shot(p: Page, name: string) {
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await p.screenshot({ path: ".local/phase6-regression/" + name + ".png" });
}
async function chat(p: Page, s: string) {
  await p.getByLabel("Message Genie").fill(s);
  const response = p.waitForResponse((r) => r.url() === base + "/api/chat");
  await button(p, "Send").click();
  const r = await response;
  assert(r.ok());
  const events: ChatEvent[] = (await r.text())
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  const last = events.at(-1);
  assert(last?.type === "done");
  console.log(
    "turn",
    last.tools,
    "tools",
    last.usage.map((u) => [u.version, u.status]),
    events.find((e) => e.type === "error")?.code ?? "ok",
  );
  await expect(p.locator(".layout")).toHaveAttribute("aria-busy", "false");
  return events;
}
try {
  for (let i = 0; i < 60; i++) {
    if (
      await fetch(base + "/ready")
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await wait(250);
  }
  const browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
  });
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    p.setDefaultTimeout(10000);
    p.on("pageerror", (e) => console.log(e.name));
    const user = email();
    await signup(p, user);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await p.route(
      "**/api/conversations",
      async (route) => {
        await gate;
        await route.continue();
      },
      { times: 1 },
    );
    await p.reload({ waitUntil: "domcontentloaded" });
    await expect(p.getByText("Restoring your session…")).toBeVisible();
    await expect(p.getByLabel("Email")).toHaveCount(0);
    release();
    await expect(p.locator(".welcome")).toBeVisible();
    await p.route("**/api/profile", (route) => route.abort(), { times: 1 });
    await p.reload();
    await expect(button(p, "Try again")).toBeVisible();
    await expect(p.getByLabel("Email")).toHaveCount(0);
    await button(p, "Try again").click();
    await expect(p.locator(".welcome")).toBeVisible();
    if (process.argv.includes("--bonus")) {
      const evidence = async (page: Page, name: string) => {
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
        await page.screenshot({
          path: ".local/phase6-regression/" + name + ".png",
        });
      };
      await p.addInitScript(() => {
        class Mock {
          onresult?: (e: unknown) => void;
          onend?: () => void;
          onerror?: (e: unknown) => void;
          start() {
            if (sessionStorage.getItem("deny"))
              this.onerror?.({ error: "not-allowed" });
          }
          abort() {}
          stop() {
            this.onresult?.({ results: [[{ transcript: "isko do kar do" }]] });
            this.onend?.();
          }
        }
        Object.defineProperty(window, "SpeechRecognition", {
          value: sessionStorage.getItem("off") ? undefined : Mock,
        });
        Object.defineProperty(window, "webkitSpeechRecognition", {
          value: undefined,
        });
        Object.defineProperty(window, "speechSynthesis", {
          value: {
            speak: () => sessionStorage.setItem("spoken", "yes"),
            cancel: () => sessionStorage.removeItem("spoken"),
          },
        });
      });
      await p.reload();
      await p.locator(".picks summary").click();
      await expect(p.locator(".picks .row").first()).toContainText("min");
      await evidence(p, "picks");
      await p.locator(".picks button").first().click();
      await expect(button(p, "Review order")).toBeVisible();
      await button(p, "Clear").click();
      await expect(p.locator("aside .empty")).toBeVisible();
      await p.getByLabel("Speech language").selectOption("hi-IN");
      await button(p, "Dictate").click();
      await button(p, "Cancel").click();
      await button(p, "Dictate").click();
      await button(p, "Stop").click();
      await expect(p.getByLabel("Edit transcript")).toHaveValue(
        "isko do kar do",
      );
      await evidence(p, "dictation");
      await p.getByLabel("Edit transcript").fill("edited");
      await button(p, "Use text").click();
      await expect(p.getByLabel("Message Genie")).toHaveValue("edited");
      await p.evaluate(() => sessionStorage.setItem("deny", "1"));
      await button(p, "Dictate").click();
      await expect(p.getByText(/Microphone blocked/)).toBeVisible();
      await p.evaluate(() => sessionStorage.setItem("off", "1"));
      await p.reload();
      await expect(p.getByText(/Mic unavailable/)).toBeVisible();
      console.log("PASS speech mock");
      await chat(p, "add D0001");
      await button(p, "Read aloud").click();
      assert(await p.evaluate(() => sessionStorage.getItem("spoken")));
      await button(p, "Stop reading").click();
      await p.evaluate(() => {
        let clipboard = "";
        Object.defineProperty(navigator, "clipboard", {
          value: {
            writeText: async (s: string) => {
              clipboard = s;
            },
            readText: async () => clipboard,
          },
        });
      });
      await button(p, "Start group order").click();
      await button(p, "Copy invite").click();
      await expect(p.getByText("Invite copied").first()).toBeVisible();
      const url = await p.evaluate(() => navigator.clipboard.readText());
      const join = async (name: string) => {
        const guest = await browser.newPage({
          viewport: { width: 390, height: 844 },
        });
        guest.setDefaultTimeout(10000);
        await guest.goto(url);
        await guest.getByLabel("Display name").fill(name);
        if (name === "Mira") await evidence(guest, "join");
        await button(guest, "Join order").click();
        await expect(guest.locator("article").first()).toBeVisible();
        return guest;
      };
      const a = await join("Mira"),
        b = await join("Dev");
      await Promise.all(
        [a, b].map((g) => g.locator("article button").first().click()),
      );
      await expect(p.locator("aside .people")).toContainText("Mira · ₹343");
      await expect(p.locator("aside .people")).toContainText("Dev · ₹343");
      await expect(button(p, "Confirm order")).toHaveCount(0);
      const denied = await a
        .context()
        .request.post(base + "/api/orders/preview", {
          headers: { origin: base, "x-csrf": "1" },
          data: {},
        });
      assert.equal(denied.status(), 401);
      await a.reload();
      await expect(a.locator(".people")).toContainText("Dev · ₹343");
      await evidence(a, "guest");
      await evidence(p, "host");
      await button(p, "End sharing").click();
      await expect(a.getByText("Sharing ended")).toBeVisible();
      await b.goto(url);
      await b.getByLabel("Display name").fill("Test");
      await button(b, "Join order").click();
      await expect(b.getByText("Sharing ended")).toBeVisible();
      await button(p, "Review order").click();
      await button(p, "Confirm order").click();
      await expect(p.locator("aside .empty")).toBeVisible();
      console.log("PASS shared cart");
    } else if (live) {
      const events = await chat(p, "Suggest three vegetarian dosas under ₹400");
      assert(
        events.some(
          (e) => e.type === "done" && e.usage.some((u) => u.status === 200),
        ),
      );
      assert(
        events.some((e) => e.type === "choices") &&
          events.filter((e) => e.type === "delta").length >= 2,
      );
      assert(events.some((e) => e.type === "delta" && e.text.includes("₹")));
      await shot(p, "gemini");
      console.log("PASS Gemini cards and NDJSON");
    } else {
      await button(p, "Preferences").click();
      await p.getByLabel("Budget").fill("10000");
      await p.getByLabel("peanut").check();
      await button(p, "Save preferences").click();
      await expect(p.locator(".diet")).toContainText("10000");
      await shot(p, "desktop");
      await button(p, "Explore menus").click();
      await p.locator(".place").first().click();
      for (const n of [0, 1]) await p.getByRole("checkbox").nth(n).check();
      await button(p, "Add selected (2)").click();
      await expect(button(p, "Confirm order")).toBeVisible();
      await shot(p, "preview");
      await button(p, "Decline").click();
      await expect(p.getByText(/Checkout stopped/)).toBeVisible();
      await button(p, "Increase quantity").click();
      await expect(p.locator(".counter").first()).toHaveText("2");
      await button(p, "Decrease quantity").click();
      await expect(p.locator(".counter").first()).toHaveText("1");
      await button(p, "Remove dish").click();
      await expect(p.locator(".counter")).toHaveCount(1);
      await button(p, "Clear").click();
      await expect(p.locator(".empty")).toBeVisible();
      console.log("PASS signup profile multi-dish preview decline cart");
      await chat(p, "add " + Array(10).fill("D0001").join(", "));
      await expect(button(p, "Approve step 1")).toBeVisible();
      await button(p, "Approve step 1").click();
      await expect(button(p, "Confirm again")).toBeVisible();
      await p.reload();
      await button(p, "Confirm again").click();
      await expect(p.getByText(/Order placed/)).toBeVisible();
      await expect(p.locator(".reply .usual")).toBeVisible();
      await button(p, "New chat").click();
      await p.locator(".welcome .usual").click();
      await expect(button(p, "Approve step 1")).toBeVisible();
      await button(p, "Decline").click();
      await expect(p.getByText(/Checkout stopped/)).toBeVisible();
      await button(p, "Clear").click();
      await expect(p.locator(".empty")).toBeVisible();
      console.log("PASS double approval reload usual");
      await p.context().setOffline(true);
      await expect(p.getByText(/Offline/)).toBeVisible();
      await p.context().setOffline(false);
      await expect(p.getByText(/Offline/)).toHaveCount(0);
      await button(p, "My orders").click();
      await expect(p.locator(".reached")).toHaveCount(2, { timeout: 38000 });
      await shot(p, "timeline");
      await button(p, "Cancel order").click();
      await expect(p.getByText(/CANCELLED/)).toBeVisible();
      console.log("PASS SSE accepted cancellation reconnect");
      await button(p, "Sign out").click();
      await signup(p, email());
      await expect(p.locator(".recent button")).toHaveCount(0);
      await button(p, "My orders").click();
      await expect(p.getByText("No orders yet.")).toBeVisible();
      await button(p, "Close").click();
      await button(p, "Sign out").click();
      await p.setViewportSize({ width: 390, height: 844 });
      await p.getByLabel("Email").fill(user);
      await p.getByLabel("Password").fill(password);
      await button(p, "Sign in").click();
      await expect(p.getByText(/CANCELLED/)).toBeVisible();
      await button(p, "Navigation").click();
      await button(p, "New chat").click();
      await shot(p, "mobile");
      await chat(p, "add D0001");
      await expect(button(p, "Confirm order")).toBeVisible();
      await p.locator(".mobile").last().click();
      await expect(p.locator("dialog .counter")).toHaveText("1");
      await shot(p, "mobile-cart");
      await button(p, "Close").click();
      await p.clock.install();
      await p.clock.fastForward(301000);
      await expect(button(p, "Expired · Refresh preview")).toBeVisible();
      await p.context().request.post(base + "/api/logout", {
        headers: { origin: base, "x-csrf": "1" },
        data: {},
      });
      await expect(p.getByText(/Session expired/)).toBeVisible({
        timeout: 7000,
      });
      console.log(
        "PASS account isolation login mobile drawer preview expiry session revocation",
      );
    }
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
}
