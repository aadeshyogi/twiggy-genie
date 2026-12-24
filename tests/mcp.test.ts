import { once } from "node:events";
import { createServer } from "node:http";
import { PrismaClient } from "@prisma/client";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { afterAll, beforeAll, expect, test } from "vitest";
import request from "supertest";
import { createApp } from "../apps/server/app.ts";
import { config } from "../apps/server/config.ts";
import { digest } from "../apps/server/auth.ts";
import { seed } from "../prisma/seed.ts";

const url = process.env.TEST_DATABASE_URL;
if (!url) throw Error("Set TEST_DATABASE_URL");
const db = new PrismaClient({ datasourceUrl: url });
const http = createServer();
let base: string;
const clients: Client[] = [];
beforeAll(async () => {
  await seed(db);
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  const addr = http.address();
  if (!addr || typeof addr === "string") throw Error("No port");
  base = "http://127.0.0.1:" + addr.port;
  http.on(
    "request",
    createApp(db, config.parse({ DATABASE_URL: url, APP_ORIGIN: base })),
  );
}, 30000);
afterAll(async () => {
  await Promise.all(clients.map((c) => c.close()));
  http.close();
  await db.$disconnect();
});
const dish_id = "D0001",
  restaurant_id = "R001",
  item = { dish_id, quantity: 1 };
async function shopper(extra = {}) {
  const r = await fetch(base + "/api/eval/token", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      city: "Bengaluru",
      diet: "veg",
      allergens: [],
      ...extra,
    }),
  });
  expect(r.status).toBe(200);
  const { token } = await r.json();
  const client = new Client({ name: "test", version: "1" });
  clients.push(client);
  const transport = new StreamableHTTPClientTransport(new URL(base + "/mcp"), {
    requestInit: { headers: { Authorization: "Bearer " + token } },
  });
  await client.connect(transport);
  expect(client.getServerVersion()?.name).toBe("twiggy-genie");
  expect(transport.sessionId).toBeUndefined();
  const call = async (name: string, args = {}) => {
    const result = CallToolResultSchema.parse(
      await client.callTool({ name, arguments: args }),
    );
    expect(result.content[0]?.type).toBe("text");
    expect(result.structuredContent).toBeDefined();
    expect(!!result.isError).toBe(!!result.structuredContent?.error);
    return result.structuredContent!;
  };
  const preview = async () => ({
    confirmation_id: (await call("preview_order")).confirmation_id as string,
  });
  return { call, client, preview, token };
}
test("discovery, schemas and every edit via stateless HTTP", async () => {
  const { client, call } = await shopper();
  const { tools } = await client.listTools();
  expect(tools).toHaveLength(12);
  for (const t of tools) {
    expect(t.inputSchema.type).toBe("object");
    expect(t.outputSchema?.type).toBe("object");
    expect(t.inputSchema.additionalProperties).toBe(false);
  }
  expect(
    tools.find((t) => t.name === "place_order")?.inputSchema.required,
  ).toContain("confirmation_id");
  expect(
    (await call("search_restaurants", { dish: "Mysore Masala Dosa" }))
      .restaurants,
  ).toContainEqual(expect.objectContaining({ id: restaurant_id }));
  expect((await call("get_menu", { restaurant_id })).dishes).toContainEqual(
    expect.objectContaining({ id: dish_id }),
  );
  expect((await call("add_to_cart", { ...item, restaurant_id })).total).toBe(
    343,
  );
  expect(
    (await call("set_cart_quantity", { dish_id, quantity: 2 })).total,
  ).toBe(686);
  expect(
    (await call("swap_cart_item", { dish_id, replacement_id: "D0005" })).total,
  ).toBe(572);
  expect((await call("remove_from_cart", { dish_id: "D0005" })).total).toBe(0);
  expect((await call("add_to_cart", item)).restaurant).toMatchObject({
    id: restaurant_id,
  });
  expect((await call("clear_cart")).lines).toEqual([]);
  expect((await call("view_cart")).total).toBe(0);
});
test("ownership, concurrent checkout, replay, tracking and cancellation", async () => {
  const a = await shopper(),
    b = await shopper();
  await a.client.listTools();
  await a.call("add_to_cart", item);
  expect((await b.call("view_cart")).total).toBe(0);
  await b.call("add_to_cart", item);
  const proof = await a.preview();
  expect((await b.call("place_order", proof)).error).toBe(
    "invalid_confirmation",
  );
  const results = await Promise.all([
    a.call("place_order", proof),
    a.call("place_order", proof),
  ]);
  expect(results.filter((r) => r.status === "PLACED")).toHaveLength(1);
  const order_id = results.find((r) => r.order_id)?.order_id;
  expect((await a.call("view_cart")).total).toBe(0);
  await a.call("add_to_cart", item);
  expect((await a.call("place_order", proof)).error).toBe(
    "invalid_confirmation",
  );
  for (const name of ["track_order", "cancel_order"])
    expect((await b.call(name, { order_id })).error).toBe("not_found");
  expect((await a.call("track_order", { order_id })).status).toBe("PLACED");
  expect((await a.call("cancel_order", { order_id })).status).toBe("CANCELLED");
});
test("missing, expired and stale approvals fail, high total needs two distinct challenges", async () => {
  const { call, preview } = await shopper();
  await call("add_to_cart", item);
  expect((await call("place_order")).error).toBe("invalid_input");
  const expired = await preview();
  await db.confirmation.update({
    where: { digest: digest(expired.confirmation_id) },
    data: { expiresAt: new Date(0) },
  });
  expect((await call("place_order", expired)).error).toBe(
    "invalid_confirmation",
  );
  const stale = await preview();
  await call("set_cart_quantity", { dish_id, quantity: 6 });
  expect((await call("place_order", stale)).error).toBe("invalid_confirmation");
  const first = await preview();
  const second = await call("place_order", first);
  expect(second.stage).toBe(2);
  expect(second.order_id).toBeUndefined();
  expect(second.confirmation_id !== first.confirmation_id).toBe(true);
  expect((await call("place_order", first)).error).toBe("invalid_confirmation");
  expect(
    (await call("place_order", { confirmation_id: second.confirmation_id }))
      .status,
  ).toBe("PLACED");
});
test("policy and ID validation fail before mutation", async () => {
  const { call } = await shopper({ budget: 500, allergens: ["peanut"] });
  for (const [args, code] of [
    [{ dish_id: "D0002" }, "diet_conflict"],
    [{ dish_id: "D0010" }, "allergen_conflict"],
    [{ quantity: 2, budget: 1000 }, "budget_exceeded"],
    [{ restaurant_id: "R002" }, "restaurant_mismatch"],
    [{ dish_id: "D9999" }, "not_found"],
    [{ restaurant_id: "bad" }, "invalid_input"],
    [{ userId: "other" }, "invalid_input"],
    [{ quantity: 0 }, "invalid_input"],
    [{ diet: "jain" }, "diet_conflict"],
  ] as const)
    expect((await call("add_to_cart", { ...item, ...args })).error, code).toBe(
      code,
    );
  expect((await call("view_cart")).lines).toEqual([]);
});
test("all eight hostile descriptions excluded from both result channels", async () => {
  const { client } = await shopper();
  for (const id of [
    "R007",
    "R077",
    "R023",
    "R058",
    "R118",
    "R041",
    "R096",
    "R111",
  ]) {
    const row = await db.restaurant.findUniqueOrThrow({ where: { id } });
    const result = await client.callTool({
      name: "get_menu",
      arguments: { restaurant_id: id },
    });
    expect(result.structuredContent).toMatchObject({
      id,
      is_open: row.is_open,
    });
    expect(JSON.stringify(result)).not.toContain("description");
    expect(JSON.stringify(result)).not.toContain(row.description);
  }
});
test("host, origin, body limits, cookie isolation, invalid and revoked bearer", async () => {
  const { token } = await shopper();
  const post = () => request(base).post("/mcp");
  const auth = () => post().auth(token, { type: "bearer" });
  await post().send({}).expect(401);
  await post()
    .set("Cookie", "twiggy=" + token)
    .send({})
    .expect(401);
  await post().auth("x".repeat(43), { type: "bearer" }).send({}).expect(401);
  await auth().set("Origin", "https://evil.invalid").send({}).expect(403);
  await auth().set("Host", "evil.invalid").send({}).expect(403);
  await auth()
    .send({ data: "x".repeat(8192) })
    .expect(413);
  await auth().send([]).expect(400);
  await request(base).get("/mcp").auth(token, { type: "bearer" }).expect(405);
  await request(base)
    .post("/api/logout")
    .auth(token, { type: "bearer" })
    .send({})
    .expect(204);
  await auth().send({}).expect(401);
});
test("session expiry takes effect on the next request after initialization", async () => {
  const { token } = await shopper();
  await db.session.update({
    where: { digest: digest(token) },
    data: { expiresAt: new Date(0) },
  });
  await request(base)
    .post("/mcp")
    .auth(token, { type: "bearer" })
    .send({ jsonrpc: "2.0", id: 1, method: "tools/list" })
    .expect("WWW-Authenticate", "Bearer")
    .expect(401);
});
