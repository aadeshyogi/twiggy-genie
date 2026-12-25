import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import request from "supertest";
import { test, expect, beforeAll, afterAll } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createApp } from "../apps/server/app.ts";
import { config } from "../apps/server/config.ts";
import { digest } from "../apps/server/auth.ts";
import { seed } from "../prisma/seed.ts";
const url = process.env.TEST_DATABASE_URL;
if (!url)
  throw Error("Set TEST_DATABASE_URL to a disposable migrated database");
const db = new PrismaClient({ datasourceUrl: url });
const origin = "https://example.test";
const env = config.parse({
  DATABASE_URL: url,
  APP_ORIGIN: origin,
  NODE_ENV: "production",
});
const api = request
  .agent(createApp(db, { ...env, TRUST_PROXY_HOPS: 1 }))
  .set(
    "X-Forwarded-For",
    "2001:" + randomUUID().slice(0, 4) + ":" + randomUUID().slice(0, 4) + "::1",
  );
const input = {
  diet: "veg",
  allergens: ["peanut"],
  city: "Bengaluru",
  budget: 500,
};
const tokenPath = "/api/eval/token",
  path = "/api/profile";
const mint = async () =>
  (await api.post(tokenPath).send(input).expect(200)).body.token as string;
const session = (token: string) =>
  db.session.findUniqueOrThrow({ where: { digest: digest(token) } });
beforeAll(async () => {
  await seed(db);
});
afterAll(async () => {
  await db.$disconnect();
});
test("health, readiness and production origin validation", async () => {
  await api.get("/health").expect(200);
  await api.get("/ready").expect(200);
  expect(
    config.safeParse({ ...env, APP_ORIGIN: "http://example.test" }).success,
  ).toBe(false);
});
test("one trusted hop counts the nearest forwarded address independently per scope", async () => {
  const app = createApp(db, { ...env, TRUST_PROXY_HOPS: 1 });
  const hits = async (scope: string, ip: string) =>
    (
      await db.rateBucket.findUnique({
        where: { key: digest(scope + ":" + ip) },
      })
    )?.hits ?? 0;
  const client = "192.0.2.41";
  const other = "192.0.2.42";
  await db.rateBucket.deleteMany({
    where: {
      key: {
        in: [
          digest("api:" + client),
          digest("api:" + other),
          digest("mcp:" + client),
        ],
      },
    },
  });
  await request(app)
    .get(path)
    .set("X-Forwarded-For", other + ", " + client)
    .expect(401);
  await request(app)
    .post("/mcp")
    .set("Host", "example.test")
    .set("X-Forwarded-For", client)
    .expect(401);
  expect(await hits("api", client)).toBe(1);
  expect(await hits("api", other)).toBe(0);
  expect(await hits("mcp", client)).toBe(1);
});
test("full JSON fidelity and non-destructive replay", async () => {
  const token = await mint();
  const { userId } = await session(token);
  await db.cartLine.create({ data: { userId, dishId: "D0001", quantity: 2 } });
  await seed(db);
  for (const [file, actual] of [
    ["restaurants", await db.restaurant.findMany({ orderBy: { id: "asc" } })],
    ["dishes", await db.dish.findMany({ orderBy: { id: "asc" } })],
  ] as const) {
    expect(actual).toEqual(
      JSON.parse(readFileSync("twiggy_genie_v1/" + file + ".json", "utf8")),
    );
  }
  expect((await session(token)).userId).toBe(userId);
  expect(await db.cartLine.count({ where: { userId, quantity: 2 } })).toBe(1);
});
test("same profile creates independent accounts and owner-only updates", async () => {
  const [a, b] = await Promise.all([mint(), mint()]);
  expect((await session(a)).userId).not.toBe((await session(b)).userId);
  await api
    .patch(path)
    .auth(a, { type: "bearer" })
    .send({ userId: (await session(b)).userId, budget: 1 })
    .expect(400);
  await api
    .patch(path)
    .auth(a, { type: "bearer" })
    .send({
      address: "12 Main",
      lat: 19,
      lng: 72,
      city: "Mumbai",
      budget: 100,
      diet: "jain",
      allergens: [],
    })
    .expect(204);
  expect((await api.get(path).auth(a, { type: "bearer" })).body).toMatchObject({
    address: "12 Main",
    lat: 19,
    lng: 72,
    city: "Mumbai",
    budget: 100,
    diet: "jain",
    allergens: [],
  });
  expect((await api.get(path).auth(b, { type: "bearer" })).body).toEqual({
    ...input,
    address: null,
    lat: 12.9716,
    lng: 77.5946,
  });
  await api
    .patch(path)
    .auth(a, { type: "bearer" })
    .send({ city: "Delhi", budget: null })
    .expect(204);
  expect((await api.get(path).auth(a, { type: "bearer" })).body).toMatchObject({
    lat: 28.6139,
    address: null,
    budget: null,
  });
});
test.each(["veg", "jain", "nonveg", "eggetarian"])(
  "exact evaluator response for %s",
  async (diet) => {
    const result = await api
      .post(tokenPath)
      .send({ ...input, diet, budget: undefined })
      .expect(200);
    expect(result.body).toEqual({
      token: expect.stringMatching(/^[\w-]{43}$/),
    });
    expect(result.headers["set-cookie"]).toBeUndefined();
    expect(
      (await api.get(path).auth(result.body.token, { type: "bearer" })).body,
    ).toMatchObject({ diet, budget: null });
  },
);
test("invalid, expired and revoked bearer", async () => {
  await api.get(path).expect(401);
  await api.get(path).auth("a".repeat(43), { type: "bearer" }).expect(401);
  const a = await mint(),
    b = await mint();
  await db.session.update({
    where: { digest: digest(a) },
    data: { expiresAt: new Date(0) },
  });
  await api.get(path).auth(a, { type: "bearer" }).expect(401);
  await api
    .post("/api/logout")
    .auth(b, { type: "bearer" })
    .send({})
    .expect(204);
  await api.get(path).auth(b, { type: "bearer" }).expect(401);
});
test("signup, password verification, secure browser cookie, CSRF and logout", async () => {
  const account = {
    email: randomUUID() + "@example.test",
    password: randomUUID(),
  };
  const signup = { ...input, ...account };
  await api
    .post("/api/signup")
    .send({ ...signup, password: "short" })
    .expect(400);
  const result = await api.post("/api/signup").send(signup).expect(201);
  const user = await db.user.findUniqueOrThrow({
    where: { email: account.email },
  });
  expect(user.passwordHash).toMatch(/^argon2id-v1\$/);
  expect((await session(result.body.token)).digest).not.toBe(result.body.token);
  await api.post("/api/signup").send(signup).expect(409);
  for (const invalid of [
    { ...account, password: randomUUID() },
    { ...account, email: "missing@example.test" },
  ]) {
    await api
      .post("/api/login")
      .send(invalid)
      .expect(401, { error: "invalid_credentials" });
  }
  const browser = { Origin: origin, "X-CSRF": "1" };
  const login = await api
    .post("/api/login")
    .set(browser)
    .send({ ...account, email: account.email.toUpperCase() })
    .expect(200, { ok: true });
  const cookie = String(login.headers["set-cookie"]);
  expect(cookie).toMatch(/__Host-twiggy=.*HttpOnly.*Secure.*SameSite=Strict/);
  const Cookie = cookie.split(";")[0]!;
  await api.get(path).set({ Cookie }).expect(200);
  await api
    .get(path)
    .set({ Cookie, Authorization: "Bearer bogus" })
    .expect(401);
  await api.patch(path).set({ Cookie, Origin: origin }).send(input).expect(403);
  await api
    .patch(path)
    .set({ Cookie, ...browser, Origin: "https://evil.test" })
    .send(input)
    .expect(403);
  await api
    .patch(path)
    .set({ Cookie, ...browser })
    .send(input)
    .expect(204);
  await api
    .post("/api/logout")
    .set({ Cookie, ...browser })
    .send({})
    .expect(204);
  await api.get(path).set({ Cookie }).expect(401);
  await api.get(path).auth(result.body.token, { type: "bearer" }).expect(200);
});
test("validation and redacted errors", async () => {
  for (const v of [
    { city: "unknown" },
    { lat: 90 },
    { lat: 91, lng: 0 },
    { budget: -1 },
    { diet: "fish" },
    { allergens: ["unknown"] },
  ]) {
    await api
      .post(tokenPath)
      .send({ ...input, ...v })
      .expect(400, { error: "invalid_input" });
  }
  await api
    .post(tokenPath)
    .type("json")
    .send("{secret")
    .expect(400, { error: "invalid_input" });
  await api.post(tokenPath).send("x").expect(415);
  await api
    .post(tokenPath)
    .send({ x: "x".repeat(9000) })
    .expect(413);
});
test("limits credential attempts", async () => {
  const isolated = request
    .agent(createApp(db, { ...env, TRUST_PROXY_HOPS: 1 }))
    .set(
      "X-Forwarded-For",
      "2001:" +
        randomUUID().slice(0, 4) +
        ":" +
        randomUUID().slice(0, 4) +
        "::1",
    );
  for (let i = 0; i < 12; i++)
    await isolated.post("/api/login").send({}).expect(400);
  await isolated.post("/api/login").send({}).expect(429);
});

test("DB rejects negative quantities and snapshot replacement", async () => {
  const { userId } = await session(await mint());
  await expect(
    db.cartLine.create({ data: { userId, dishId: "D0001", quantity: -1 } }),
  ).rejects.toThrow();
  const order = await db.order.create({
    data: {
      userId,
      restaurantId: "R001",
      total: 343,
      snapshot: { dish: "D0001" },
    },
  });
  await expect(
    db.order.update({
      where: { id: order.id },
      data: { snapshot: { dish: "D0002" } },
    }),
  ).rejects.toThrow(/immutable order/);
  expect(
    (await db.order.findUniqueOrThrow({ where: { id: order.id } })).snapshot,
  ).toEqual({ dish: "D0001" });
});
