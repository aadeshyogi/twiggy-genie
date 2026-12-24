// Run alone against a disposable seeded database. Temporarily changes R001 and D0001.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
const url = process.env.TEST_DATABASE_URL;
if (!url) throw Error("Set TEST_DATABASE_URL");
const db = new PrismaClient({ datasourceUrl: url });
const base = "http://127.0.0.1:35219";
let token = "";
async function call(path: string, data?: object, status = 200) {
  const r = await fetch(base + path, {
    method: data ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(data),
  });
  assert.equal(r.status, status, path);
  console.log(path, r.status);
  return path === "/" ? r.text() : r.json();
}
async function boot(run: () => Promise<void>) {
  const child = spawn(process.execPath, ["apps/server/main.ts"], {
    stdio: "inherit",
    env: {
      ...process.env,
      DATABASE_URL: url,
      PORT: "35219",
      NODE_ENV: "production",
      APP_ORIGIN: "https://example.test",
    },
  });
  try {
    for (let i = 0; i < 60; i++) {
      if (child.exitCode !== null) throw Error("Startup failed");
      if (await fetch(base + "/health").catch(() => null)) break;
      await wait(150);
    }
    await call("/ready");
    await run();
  } finally {
    if (child.exitCode === null) {
      const stopped = once(child, "exit");
      child.kill();
      await stopped;
    }
  }
}
const dish = { id: "D0001" },
  restaurant = { id: "R001" };
let order_id: string;
try {
  await boot(async () => {
    await call("/");
    await call("/health");
    token = (
      await call("/api/eval/token", {
        diet: "veg",
        allergens: ["peanut"],
        city: "Bengaluru",
        budget: 500,
      })
    ).token;
    assert.equal((await call("/api/profile")).budget, 500);
    await call("/api/cart", {
      action: "add",
      dish_id: dish.id,
      restaurant_id: restaurant.id,
      quantity: 1,
    });
    const { confirmation_id } = await call("/api/orders/preview", {});
    const original = await db.dish.findUniqueOrThrow({ where: dish });
    const source = await db.restaurant.findUniqueOrThrow({ where: restaurant });
    const reject = async (reason: string) =>
      assert.equal(
        (await call("/api/orders/place", { confirmation_id }, 409)).error,
        reason,
      );
    try {
      await db.dish.update({
        where: dish,
        data: { prep_minutes: original.prep_minutes + 1 },
      });
      await reject("invalid_confirmation");
      await db.dish.update({
        where: dish,
        data: { price: original.price + 1 },
      });
      await reject("invalid_confirmation");
      await db.dish.update({ where: dish, data: { allergens: ["peanut"] } });
      await reject("allergen_conflict");
      await db.restaurant.update({
        where: restaurant,
        data: { is_open: false },
      });
      await reject("restaurant_closed");
      assert.equal(
        (await call("/api/orders/preview", {}, 409)).error,
        "restaurant_closed",
      );
    } finally {
      const { price, prep_minutes, allergens } = original;
      await db.dish.update({
        where: dish,
        data: { price, prep_minutes, allergens },
      });
      await db.restaurant.update({
        where: restaurant,
        data: { is_open: source.is_open },
      });
    }
    const fresh = await call("/api/orders/preview", {});
    order_id = (
      await call("/api/orders/place", {
        confirmation_id: fresh.confirmation_id,
      })
    ).order_id;
    assert.ok(order_id);
  });
  await boot(async () => {
    assert.equal(
      (await call("/api/orders/track", { order_id })).snapshot.total,
      343,
    );
    assert.equal(
      (await call("/api/orders/cancel", { order_id })).status,
      "CANCELLED",
    );
  });
} finally {
  await db.$disconnect();
}
