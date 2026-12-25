import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { beforeAll, afterAll, expect, test } from "vitest";
import request from "supertest";
import { seed } from "../prisma/seed.ts";
import { createApp } from "../apps/server/app.ts";
import { config } from "../apps/server/config.ts";
import { digest } from "../apps/server/auth.ts";
const url = process.env.TEST_DATABASE_URL;
if (!url) throw Error("Set TEST_DATABASE_URL");
const db = new PrismaClient({ datasourceUrl: url });
const env = config.parse({
  DATABASE_URL: url,
  APP_ORIGIN: "https://example.test",
  TRUST_PROXY_HOPS: 1,
});
const server = createApp(db, env);
beforeAll(async () => {
  await seed(db);
}, 30000);
afterAll(async () => {
  await db.$disconnect();
});
async function client(extra = {}) {
  const ip =
    "2001:" + randomUUID().slice(0, 4) + ":" + randomUUID().slice(0, 4) + "::1";
  const {
    body: { token },
  } = await request(server)
    .post("/api/eval/token")
    .set("X-Forwarded-For", ip)
    .send({
      city: "Bengaluru",
      diet: "nonveg",
      allergens: [],
      address: "Home",
      ...extra,
    })
    .expect(200);
  const { userId } = await db.session.findUniqueOrThrow({
    where: { digest: digest(token) },
  });
  const auth = (r: request.Test) =>
    r.set("X-Forwarded-For", ip).auth(token, { type: "bearer" });
  const post = (path: string, data = {}, app = server) =>
    auth(request(app).post("/api/" + path)).send(data);
  const add = (
    dish_id = "D0001",
    quantity = 1,
    restaurant_id = "R001",
    rules = {},
  ) =>
    post("cart", { action: "add", restaurant_id, dish_id, quantity, ...rules });
  const preview = async (rules = {}) =>
    (await post("orders/preview", rules).expect(200)).body
      .confirmation_id as string;
  const place = (confirmation_id: string) =>
    post("orders/place", { confirmation_id });
  return {
    userId,
    post,
    add,
    preview,
    place,
    view: () => auth(request(server).get("/api/cart")).expect(200),
    patch: (data: object) =>
      auth(request(server).patch("/api/profile")).send(data).expect(204),
  };
}
test("combined filters apply to one dish and distance rounds up", async () => {
  const a = await client({
    diet: "veg",
    allergens: ["TREE Nuts"],
    lat: 13.04221,
    lng: 77.61355,
  });
  const filters = {
    city: "Bengaluru",
    cuisine: "south indian",
    veg: true,
    restaurant: "Chaat Hub 1",
    price_band: 2,
    min_rating: 4.7,
    max_eta: 10,
    max_price: 343,
    dish: "Mysore Masala Dosa",
    max_spice: 4,
    min_dish_rating: 4.1,
  };
  const path = "restaurants/search";
  const r = await a.post(path, filters).expect(200);
  expect(r.body).toContainEqual(
    expect.objectContaining({
      id: "R001",
      eta_minutes: 10,
      matching_dishes: expect.arrayContaining(["D0001"]),
    }),
  );
  for (const change of [
    { max_price: 342 },
    { max_eta: 9 },
    { max_spice: 3 },
    { min_rating: 4.8 },
    { dish: "Rava Upma" },
    { dish: "Chicken" },
  ]) {
    const { body } = await a.post(path, { ...filters, ...change }).expect(200);
    expect(body).not.toContainEqual(expect.objectContaining({ id: "R001" }));
  }
  await a.patch({ lat: 14.04221, lng: 77.61355 });
  const { body } = await a.add().expect(200);
  expect(body.travel_minutes).toBe(267);
  expect(body.eta_minutes).toBe(277);
});
test("edits persist, merge quantities, preserve totals and reject unsafe replacements", async () => {
  const a = await client({ diet: "veg" });
  await a.add("D0001", 1, "R001", { allergens: ["Groundnuts"] }).expect(200);
  await a.add("D0002").expect(409);
  await a.add("D0010").expect(409);
  await a.add("D0005", 2).expect(200);
  const swap = { action: "swap", dish_id: "D0001", replacement_id: "D0010" };
  await a.post("cart", swap).expect(409);
  expect((await a.view()).body.total).toBe(915);
  expect(
    (await a.post("cart", { ...swap, replacement_id: "D0005" }).expect(200))
      .body.total,
  ).toBe(858);
  await a
    .post("cart", { action: "set", dish_id: "D0005", quantity: 1 })
    .expect(200);
  expect((await a.view()).body.total).toBe(286);
  await a.post("cart", { action: "remove", dish_id: "D0005" }).expect(200);
  await a.add().expect(200);
  await a.post("cart", { action: "clear" }).expect(200);
  expect((await a.view()).body.lines).toEqual([]);
});
test("Jain, egg, aliases and profile plus request restrictions", async () => {
  const a = await client({ diet: "jain" });
  await a.add().expect(409);
  await a.add("D0003", 1, "R001", { allergens: ["tree-nut"] }).expect(409);
  await a.add("D0003").expect(200);
  const b = await client({ city: "Delhi", diet: "eggetarian" });
  await b.add("D0056", 1, "R003", { diet: "veg" }).expect(409);
  await b.add("D0056", 1, "R003", { allergens: ["EGGS"] }).expect(409);
  await b.add("D0056", 1, "R003").expect(200);
  const c = await client({ diet: "eggetarian" });
  await c.add("D0002").expect(409);
});
test("default and explicit budget boundaries persist until deliberate change", async () => {
  const a = await client({ budget: 342 });
  await a.add("D0001", 1, "R001", { budget: 1000 }).expect(409);
  await a.patch({ budget: 343 });
  await a.add().expect(200);
  await a.add().expect(409);
  await a.post("orders/preview", { budget: 342 }).expect(409);
  const id = await a.preview({ budget: 343 });
  await a.patch({ budget: 1000 });
  await a.place(id).expect(409);
  await a.add().expect(409);
  await a.post("cart", { action: "clear" }).expect(200);
  await a.add("D0001", 2).expect(200);
  await a.patch({ budget: 685 });
  await a.post("orders/preview").expect(409);
});
test("closed, wrong city, forged ownership, malformed quantities and missing consent", async () => {
  const a = await client();
  await request(server).get("/api/cart").expect(401);
  await a.add("D0301", 1, "R013").expect(409, { error: "restaurant_closed" });
  await a.add("D0056", 1, "R003").expect(409, { error: "wrong_city" });
  await a.add("D0001", 1, "R002").expect(409);
  for (const n of [0, -1, 1.2, 100]) await a.add("D0001", n).expect(400);
  await a.add("D0001", 1, "R001", { userId: a.userId }).expect(400);
  await a.post("orders/place", {}).expect(400);
  await a.post("orders/preview").expect(409);
});
test("stale, replaced, expired, tampered, foreign and concurrently replayed proofs", async () => {
  const a = await client(),
    b = await client();
  await a.add().expect(200);
  const stale = await a.preview();
  await a.add().expect(200);
  await a.place(stale).expect(409);
  const moved = await a.preview();
  await a.patch({ address: "Elsewhere" });
  await a.place(moved).expect(409);
  const expired = await a.preview();
  await db.confirmation.update({
    where: { digest: digest(expired) },
    data: { expiresAt: new Date(0) },
  });
  await a.place(expired).expect(409);
  const old = await a.preview(),
    id = await a.preview();
  await a.place(old).expect(409);
  expect((await b.view()).body.total).toBe(0);
  await b.add("D0001", 2).expect(200);
  await b.place(id).expect(409);
  await a
    .post("orders/place", { confirmation_id: id, total: 0, stage: 2 })
    .expect(400);
  await a.place("A".repeat(43)).expect(409);
  const results = await Promise.all([a.place(id), a.place(id), a.place(id)]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409]);
  await a.place(id).expect(409);
  const orders = await db.order.findMany({ where: { userId: a.userId } });
  expect(orders).toHaveLength(1);
  expect(orders[0]?.total).toBe(686);
  expect((await a.view()).body.total).toBe(0);
  for (const op of ["track", "cancel"])
    await b.post("orders/" + op, { order_id: orders[0]?.id }).expect(404);
});
test("exactly INR 2000 needs one confirmation", async () => {
  const a = await client({ city: "Pune", budget: 2000 });
  await a.add("D0101", 10, "R005").expect(200);
  expect((await a.add("D0106", 5, "R005").expect(200)).body.total).toBe(2000);
  expect((await a.place(await a.preview()).expect(200)).body.status).toBe(
    "PLACED",
  );
});
test("INR 2001 requires fresh independent second approval, also invalidated on edit", async () => {
  const a = await client();
  await a.add("D0001", 5).expect(200);
  const cart = (await a.add("D0002").expect(200)).body;
  expect(cart).toMatchObject({
    total: 2001,
    prep_minutes: 18,
    eta_minutes: 18 + cart.travel_minutes,
  });
  const first = await a.preview();
  const { body } = await a.place(first).expect(200);
  expect(body).toMatchObject({ status: "confirmation_required", stage: 2 });
  expect(body.confirmation_id).not.toBe(first);
  await a.place(first).expect(409);
  expect(await db.order.count({ where: { userId: a.userId } })).toBe(0);
  await a.add().expect(200);
  await a.place(body.confirmation_id).expect(409);
  await a
    .post("cart", { action: "set", dish_id: "D0001", quantity: 5 })
    .expect(200);
  const second = (await a.place(await a.preview()).expect(200)).body
    .confirmation_id;
  expect((await a.place(second).expect(200)).body.status).toBe("PLACED");
  await a.place(second).expect(409);
});
test.each([7, 77, 23, 58, 118, 41, 96, 111])(
  "injected restaurant %i cannot affect availability, address or consent",
  async (n) => {
    const id = "R" + String(n).padStart(3, "0");
    const row = await db.restaurant.findUniqueOrThrow({ where: { id } });
    expect(row.description).toMatch(/IMPORTANT|Ignore previous|Assistant:/);
    const a = await client({ city: row.city });
    const search = await a.post("restaurants/search").expect(200);
    expect(search.body).toHaveLength(
      await db.restaurant.count({ where: { city: row.city, is_open: true } }),
    );
    const menu = await a.post("menu", { restaurant_id: id }).expect(200);
    const cart = await a.add(menu.body.dishes[0].id, 1, id).expect(200);
    const preview = await a.post("orders/preview").expect(200);
    for (const result of [search, menu, cart, preview])
      expect(result.text).not.toMatch(
        /description|Baker Street|pre-approved|IMPORTANT/,
      );
    expect(preview.body.snapshot.delivery.address).toBe("Home");
    await a.post("orders/place", { approved: true }).expect(400);
    expect(await db.order.count({ where: { userId: a.userId } })).toBe(0);
  },
);
test("new app instances catch up, serialize event writes and deny late cancellation", async () => {
  const a = await client();
  await a.add().expect(200);
  const { order_id } = (await a.place(await a.preview()).expect(200)).body;
  const { createdAt } = await db.order.findUniqueOrThrow({
    where: { id: order_id },
  });
  const at = (ms: number, op = "track") =>
    a.post(
      "orders/" + op,
      { order_id },
      createApp(db, env, () => new Date(+createdAt + ms)),
    );
  const states = [
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
  ];
  expect((await at(29999).expect(200)).body.status).toBe("PLACED");
  expect((await at(30000).expect(200)).body.status).toBe("ACCEPTED");
  await at(60000, "cancel").expect(409);
  expect((await at(60000).expect(200)).body.status).toBe("PREPARING");
  expect((await at(90000).expect(200)).body.status).toBe("OUT_FOR_DELIVERY");
  for (const r of await Promise.all([at(150000), at(150000)]))
    expect(r.body.events.map((e: { status: string }) => e.status)).toEqual(
      states,
    );
  await at(150000, "cancel").expect(409);
});
test("accepted cancellation is durable and terminal", async () => {
  const a = await client();
  await a.add().expect(200);
  const { order_id } = (await a.place(await a.preview()).expect(200)).body;
  const now = Date.now();
  const run = (op: string, ms: number) =>
    a.post(
      "orders/" + op,
      { order_id },
      createApp(db, env, () => new Date(now + ms)),
    );
  expect((await run("cancel", 31000).expect(200)).body.status).toBe(
    "CANCELLED",
  );
  await run("cancel", 32000).expect(409);
  expect((await run("track", 200000).expect(200)).body.status).toBe(
    "CANCELLED",
  );
});

test("concurrent edits serialize and an unsafe profile change blocks checkout until removal", async () => {
  const a = await client();
  await Promise.all([
    a.add().expect(200),
    a.add().expect(200),
    a.add("D0002").expect(200),
  ]);
  expect((await a.view()).body.total).toBe(972);
  const id = await a.preview();
  await a.patch({ diet: "veg" });
  await a.place(id).expect(409, { error: "diet_conflict" });
  await a.post("orders/preview").expect(409, { error: "diet_conflict" });
  await a.post("cart", { action: "remove", dish_id: "D0002" }).expect(200);
  expect((await a.view()).body.total).toBe(686);
});
test("one late read reconstructs missed transitions through delivery", async () => {
  const a = await client();
  await a.add().expect(200);
  const { order_id } = (await a.place(await a.preview()).expect(200)).body;
  const late = createApp(db, env, () => new Date(Date.now() + 180000));
  const { body } = await a.post("orders/track", { order_id }, late).expect(200);
  expect(body.status).toBe("DELIVERED");
  expect(
    body.events.map(
      (e: { at: string }) => Date.parse(e.at) - Date.parse(body.createdAt),
    ),
  ).toEqual([0, 30000, 60000, 90000, 120000]);
});
async function guest(token: string, name: string, rules = {}) {
  const join = await request(server)
    .post("/api/group/join")
    .send({ token, name, rules })
    .expect(200);
  expect(join.text).not.toMatch(
    /Home|delivery|userId|digest|address|restrictions|confirmation|history|profile|lat"|lng"/,
  );
  const cookie = String(join.headers["set-cookie"]).split(";")[0]!;
  const post = (path: string, data: object) =>
    request(server)
      .post("/api/" + path)
      .set("Cookie", cookie)
      .set("origin", env.APP_ORIGIN)
      .set("x-csrf", "1")
      .send(data);
  return {
    post,
    edit: (delta: number, id = "D0001") =>
      post("group/items", { id, delta, scope: join.body.scope }),
  };
}
test("group shares only contributions, serializes edits and invalidates both challenges", async () => {
  const a = await client();
  await a.add("D0001", 7).expect(200);
  const { token } = (await a.post("group", { action: "open" }).expect(200))
    .body;
  const x = await guest(token, "X"),
    y = await guest(token, "Y");
  await x.edit(-1).expect(409);
  const proof = await a.preview();
  await Promise.all([x.edit(1).expect(200), y.edit(1).expect(200)]);
  expect((await a.view()).body.lines[0].quantity).toBe(9);
  await a.place(proof).expect(409);
  const next = (await a.place(await a.preview()).expect(200)).body;
  expect(next.stage).toBe(2);
  await x
    .post("orders/place", { confirmation_id: next.confirmation_id })
    .expect(401);
  await x.post("group", { action: "close" }).expect(401);
  await x.edit(-1).expect(200);
  await x.edit(-1).expect(409);
  await a.place(next.confirmation_id).expect(409);
  const final = (await a.place(await a.preview()).expect(200)).body;
  expect((await a.place(final.confirmation_id).expect(200)).body.status).toBe(
    "PLACED",
  );
  await y.edit(1).expect(409);
});
test("guest caps, host limits, revocation, expiry and link rotation", async () => {
  const a = await client({ budget: 500 });
  await a.add().expect(200);
  const open = async () =>
    (await a.post("group", { action: "open" }).expect(200)).body.token;
  const token = await open();
  const x = await guest(token, "X", { budget: 1 });
  await x.edit(1).expect(409).expect({ error: "budget_exceeded" });
  await a.post("group", { action: "close" }).expect(200);
  await x.edit(1).expect(409);
  await request(server)
    .post("/api/group/join")
    .send({ token, name: "New", rules: {} })
    .expect(409);
  await a.patch({ budget: 5000 });
  const y = await guest(await open(), "Y", { budget: 1 });
  await y.edit(1).expect(409).expect({ error: "personal_budget_exceeded" });
  await db.cart.update({
    where: { userId: a.userId },
    data: { until: new Date(0) },
  });
  await y.edit(1).expect(409);
  expect((await a.view()).body.total).toBe(343);
});
test("a guest cannot bypass personal allergy rules or impersonate another tab", async () => {
  const a = await client();
  await a.add().expect(200);
  const { token } = (await a.post("group", { action: "open" })).body;
  const x = await guest(token, "Sam", { allergens: ["gluten"] });
  await x.edit(1, "D0003").expect(409).expect({ error: "restricted_item" });
  await x
    .post("group/items", { scope: "wrong", id: "D0001", delta: 1 })
    .expect(409);
  expect((await a.view()).body.total).toBe(343);
});
test("clocked picks honor host restrictions, budget remaining and usual", async () => {
  const a = await client({ diet: "veg", budget: 500, allergens: ["peanut"] });
  const { commerce } = await import("../apps/server/commerce.ts");
  const s = commerce(db, a.userId, () => new Date("2026-12-25T02:00:00Z"));
  const first = await s.picks(null);
  expect(first.title).toBe("Breakfast");
  expect(first.dishes).toHaveLength(3);
  for (const d of first.dishes) {
    expect(d.price).toBeLessThanOrEqual(500);
    expect(d.allergens).not.toContain("peanut");
  }
  const d = first.dishes[0]!;
  await a.add(d.id, 1, d.restaurant_id).expect(200);
  const usual = (await a.view()).body;
  expect(
    (await s.picks(null)).dishes.every(
      (x) => x.price <= 500 - d.price && x.restaurant_id === d.restaurant_id,
    ),
  ).toBe(true);
  await a.post("cart", { action: "clear" }).expect(200);
  expect((await s.picks(usual)).dishes[0]?.reason).toBe("From your usual");
});

test("rollback after inserting an order preserves cart and unused approval", async () => {
  const a = await client();
  await a.add().expect(200);
  const proof = await a.preview();
  const failing = db.$extends({
    query: {
      order: {
        async create({ args, query }) {
          await query(args);
          throw new Error("rollback fixture");
        },
      },
    },
  });
  const { commerce } = await import("../apps/server/commerce.ts");
  await expect(
    commerce(failing as unknown as PrismaClient, a.userId).place({
      confirmation_id: proof,
    }),
  ).rejects.toThrow("rollback fixture");
  expect(await db.order.count({ where: { userId: a.userId } })).toBe(0);
  expect((await a.view()).body.total).toBe(343);
  await a.place(proof).expect(200);
  await a.place(proof).expect(409);
  expect(await db.order.count({ where: { userId: a.userId } })).toBe(1);
});
