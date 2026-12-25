import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport as Transport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
// Explicit live smoke. Creates disposable profiles and one simulated, cancelled order.
const base = "https://twiggyserver-production-5116d079.up.railway.app",
  sessions = [];
function check(v, label) {
  console.log(label, v ? "PASS" : "FAIL");
  if (!v) throw Error();
}
async function shop(extra = {}) {
  const r = await fetch(base + "/api/eval/token", {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      diet: "veg",
      city: "Bengaluru",
      allergens: [],
      ...extra,
    }),
  });
  const data = await r.json();
  check(
    r.status === 200 && Object.keys(data).join() === "token" && !!data.token,
    "token",
  );
  const c = new Client({ name: "release", version: "1" });
  const headers = { Authorization: "Bearer " + data.token };
  sessions.push([c, headers]);
  await c.connect(
    new Transport(new URL(base + "/mcp"), { requestInit: { headers } }),
  );
  await c.listTools();
  return async (name, args = {}) =>
    (await c.callTool({ name, arguments: args })).structuredContent;
}
try {
  for (const path of ["/health", "/ready"])
    check((await (await fetch(base + path)).json()).ok, path);
  for (const h of [{}, { Authorization: "Bearer invalid" }])
    check(
      (
        await fetch(base + "/mcp", {
          method: "POST",
          headers: { ...h, "Content-Type": "application/json" },
          body: "{}",
        })
      ).status === 401,
      "unauthorized",
    );
  const a = await shop(),
    b = await shop({ budget: 500, allergens: ["peanut"] }),
    dish_id = "D0001",
    restaurant_id = "R001",
    item = { dish_id, quantity: 1 };
  for (const [id, err] of [
    ["D0301", "restaurant_closed"],
    ["D0002", "diet_conflict"],
    ["D0010", "allergen_conflict"],
    [dish_id, "budget_exceeded"],
  ]) {
    const r = await b("add_to_cart", {
      dish_id: id,
      quantity: id === dish_id ? 2 : 1,
    });
    check(r.error === err, err);
  }
  check(
    (
      await a("search_restaurants", { dish: "Mysore Masala Dosa" })
    ).restaurants.some((x) => x.id === restaurant_id),
    "search",
  );
  check(
    (await a("get_menu", { restaurant_id })).dishes.some(
      (x) => x.id === dish_id,
    ),
    "menu",
  );
  check((await a("add_to_cart", item)).total === 343, "add");
  check((await b("view_cart")).total === 0, "isolation");
  const place = "place_order",
    proof = async () => ({
      confirmation_id: (await a("preview_order")).confirmation_id,
    });
  check((await a(place)).error === "invalid_input", "missing");
  const old = await proof();
  check(
    (await a("set_cart_quantity", { dish_id, quantity: 6 })).total === 2058,
    "quantity",
  );
  check((await a(place, old)).error === "invalid_confirmation", "stale");
  check((await b("add_to_cart", item)).total === 343, "second cart");
  const p = await proof();
  check((await b(place, p)).error === "invalid_confirmation", "foreign");
  const second = await a(place, p);
  check(second.stage === 2 && !second.order_id, "second approval");
  const q = { confirmation_id: second.confirmation_id };
  const o = await a(place, q);
  check(o.status === "PLACED", "place");
  const ref = { order_id: o.order_id };
  check((await a("track_order", ref)).status === "PLACED", "track");
  check((await b("cancel_order", ref)).error === "not_found", "foreign cancel");
  check((await a("cancel_order", ref)).status === "CANCELLED", "cancel");
  await a("add_to_cart", item);
  check((await a(place, q)).error === "invalid_confirmation", "replay");
  check(
    (await a("swap_cart_item", { dish_id, replacement_id: "D0005" })).total ===
      286,
    "swap",
  );
  check(
    (await a("remove_from_cart", { dish_id: "D0005" })).total === 0,
    "remove",
  );
  await a("add_to_cart", item);
  check((await a("clear_cart")).lines.length === 0, "clear");
} catch {
  console.log("stopped");
  process.exitCode = 1;
} finally {
  for (const [c, h] of sessions) {
    await c.close();
    console.log(
      "logout",
      (
        await fetch(base + "/api/logout", {
          method: "POST",
          headers: { ...h, "content-type": "application/json" },
          body: "{}",
        })
      ).status,
    );
  }
}
