import { once } from "node:events";
import { createServer } from "node:http";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { config } from "../apps/server/config.ts";
import { createApp } from "../apps/server/app.ts";
import type { ChatEvent } from "@twiggy/contracts";
const url = process.env.TEST_DATABASE_URL;
assert(
  url && process.env.GEMINI_API_KEY,
  "Set TEST_DATABASE_URL and GEMINI_API_KEY",
);
const db = new PrismaClient({ datasourceUrl: url });
const server = createServer();
server.listen(0, "127.0.0.1");
await once(server, "listening");
try {
  const address = server.address();
  assert(address && typeof address !== "string");
  const base = "http://127.0.0.1:" + address.port;
  server.on(
    "request",
    createApp(
      db,
      config.parse({
        ...process.env,
        NODE_ENV: "test",
        DATABASE_URL: url,
        APP_ORIGIN: base,
      }),
    ),
  );
  async function request(path: string, body: object, token?: string) {
    const r = await fetch(base + "/api/" + path, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: JSON.stringify(body),
    });
    assert.equal(r.status, 200);
    return r.json();
  }
  const { token } = await request("eval/token", {
    city: "Bengaluru",
    diet: "veg",
    allergens: ["peanut"],
  });
  let ref = {};
  async function send(message: string) {
    const { events }: { events: ChatEvent[] } = await request(
      "chat",
      { message, ...ref },
      token,
    );
    const done = events.at(-1);
    assert(done?.type === "done");
    ref = { conversation: done.conversation, revision: done.revision };
    console.log(
      events.filter((e) => e.type === "response" || e.type === "error"),
      done.tools,
      done.ms,
      done.usage,
    );
    assert(!events.some((e) => e.type === "error"));
    if (message.includes("dikhao") || message.includes("दिखाओ")) {
      const choices = events.find((e) => e.type === "choices");
      assert(
        choices?.dishes.length && done.usage.some((u) => u.status === 200),
      );
      assert(
        choices.dishes.every(
          (d) =>
            d.price <= 300 &&
            d.spice_level >= 4 &&
            !d.allergens.includes("peanut"),
        ),
      );
    }
    return events.find((e) => e.type === "preview")?.cart;
  }
  if (process.argv.includes("--hinglish")) {
    await send("300 ke andar kuch spicy veg dikhao");
    await send("३०० के अंदर कुछ तीखा वेज दिखाओ");
  } else {
    const first = await send(
      "Order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian",
    );
    assert(
      first &&
        first.total <= 300 &&
        first.eta_minutes <= 30 &&
        first.lines[0]!.spice_level >= 4 &&
        !first.lines[0]!.allergens.includes("peanut"),
    );
    await send("no");
    await send("clear my cart");
    const next = await send("Get me a masala dosa");
    assert(next?.lines[0]?.name.includes("Dosa"));
    assert.equal((await send("make it two"))?.lines[0]?.quantity, 2);
    await send("no");
  }
} finally {
  server.close();
  await db.$disconnect();
}
