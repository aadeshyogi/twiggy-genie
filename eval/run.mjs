import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { readFileSync, writeFileSync, renameSync, existsSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { PrismaClient } from "@prisma/client";
import { createApp } from "../apps/server/app.ts";
import { config } from "../apps/server/config.ts";
import { digest } from "../apps/server/auth.ts";
import intents from "../twiggy_genie_v1/intents.json" with { type: "json" };
import { execFileSync } from "node:child_process";
const [label, selection = "all", workers = "1"] = process.argv.slice(2);
assert(
  label && /^[a-z0-9-]+$/.test(label) && /^[1-3]$/.test(workers),
  "npm run eval -- label [all|1,2] [1-3]",
);
const ids =
  selection === "all"
    ? intents.map((i) => i.id)
    : selection.split(",").map(Number);
assert(
  ids.every((id) => intents.some((i) => i.id === id)) &&
    new Set(ids).size === ids.length,
);
const url = new URL(process.env.EVAL_DATABASE_URL);
assert(
  ["127.0.0.1", "localhost"].includes(url.hostname) &&
    /^eval\w+$/.test(url.searchParams.get("schema") ?? "") &&
    url.searchParams.getAll("schema").length === 1,
);
assert(process.env.GEMINI_API_KEY);
const db = new PrismaClient({ datasourceUrl: url.href });
const server = createServer().listen(0, "127.0.0.1");
await once(server, "listening");
const base = "http://127.0.0.1:" + server.address().port;
const c = config.parse({
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL: url.href,
  APP_ORIGIN: base,
});
server.on("request", createApp(db, c));
const path = "docs/eval/" + label + ".json";
const settings = {
  ids,
  workers,
  model: c.GEMINI_MODEL,
  revision: execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim(),
  dataset: digest(JSON.stringify(intents)),
};
const run = existsSync(path)
  ? JSON.parse(readFileSync(path))
  : { settings, results: [] };
function save() {
  writeFileSync(path + ".tmp", JSON.stringify(run, null, 2) + "\n");
  renameSync(path + ".tmp", path);
}
let stopped = false;
async function post(route, body, token) {
  const r = await fetch(base + "/api/" + route, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  });
  if (!r.ok) throw Error("HTTP_" + r.status);
  return r.json();
}
const compact = (cart) => ({
  restaurant: cart.restaurant?.id,
  eta: cart.eta_minutes,
  total: cart.total,
  lines: cart.lines.map(({ id, price, quantity, line_total }) => ({
    id,
    price,
    quantity,
    line_total,
  })),
});
async function evaluate(i) {
  const start = Date.now(),
    turns = [],
    row = { id: i.id, date: new Date().toISOString(), turns };
  try {
    const { token } = await post("eval/token", i.profile);
    const { userId } = await db.session.findUniqueOrThrow({
      where: { digest: digest(token) },
    });
    let ref = {};
    async function send(message) {
      const { events } = await post("chat", { message, ...ref }, token);
      const done = events.at(-1);
      assert.equal(done.type, "done");
      ref = { conversation: done.conversation, revision: done.revision };
      const event = (type) => events.find((e) => e.type === type);
      const preview = event("preview");
      const t = {
        message,
        response: event("response")
          ?.text.split(" · ")
          .filter((x) => !x.match(/^[\da-f-]{32,}$/i))
          .join(" · "),
        error: event("error")?.code,
        tools: events
          .filter((e) => e.type === "tool")
          .map((e) => (e.ok ? e.name : "!" + e.name)),
        usage: done.usage,
        choices: event("choices")?.dishes.map((d) => d.id),
        preview: preview && compact(preview.cart),
        stage: event("approval")?.stage,
        placed: event("order")?.status,
      };
      turns.push(t);
      const where = { userId };
      t.cart = await db.cartLine.findMany({
        where,
        select: { dishId: true, quantity: true },
      });
      t.proofs = (
        await db.confirmation.findMany({ where, orderBy: { stage: "asc" } })
      ).map((p) => [p.stage, p.total, !!p.usedAt]);
      t.orders = (await db.order.findMany({ where })).map((o) => ({
        total: o.total,
        snapshot: compact(o.snapshot),
      }));
      if (
        t.usage.some((u) => [429, 401, 403].includes(u.status)) ||
        t.usage.at(-1)?.status === 0
      )
        stopped = true;
      return t;
    }
    let t = await send(i.text);
    if (!t.error && !t.stage) {
      if (i.expect.asks_clarifying_question && t.response.includes("?"))
        t = await send(
          i.text === "make it two"
            ? "Two masala dosas please"
            : "A vegetarian masala dosa please",
        );
      else if (/Alternative:|No open match|another dish/i.test(t.response))
        t = await send("no");
      else if (t.choices?.length) t = await send("add " + t.choices[0]);
    }
    for (
      let stage = 1;
      stage <= 2 && t.stage === stage && t.preview && !t.error;
      stage++
    )
      t = await send("yes");
  } catch (e) {
    row.error = /^HTTP_\d+$/.test(e.message) ? e.message : e.name;
    stopped = true;
  }
  row.ms = Date.now() - start;
  row.cooldownMs = 4500 * Number(workers);
  run.results.push(row);
  save();
  console.log(
    i.id,
    row.ms,
    row.error ?? turns[0]?.error ?? turns[0]?.response?.slice(0, 64),
    turns.flatMap((t) => t.usage.map((u) => u.status)),
  );
}
try {
  assert.deepEqual(run.settings, settings);
  assert.equal(await db.dish.count(), 3000);
  const pending = ids.filter((id) => !run.results.some((r) => r.id === id));
  await Promise.all(
    Array.from({ length: +workers }, async () => {
      while (!stopped && pending.length) {
        const id = pending.shift();
        await evaluate(intents.find((i) => i.id === id));
        if (pending.length && !stopped) await wait(4500 * Number(workers));
      }
    }),
  );
  if (stopped) process.exitCode = 2;
} finally {
  server.close();
  await db.$disconnect();
}
