// Install Inspector separately as described in README. Never put credentials on the command line.
import assert from "node:assert/strict";

import { execFile } from "node:child_process";

import { promisify } from "node:util";
const base = "https://twiggyserver-production-5116d079.up.railway.app";
let token = "";
try {
  const response = await fetch(base + "/api/eval/token", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      diet: "veg",
      allergens: ["peanut"],
      budget: 500,
      city: "Bengaluru",
    }),
  });
  assert.equal(response.status, 200);
  token = (await response.json()).token;
  async function inspect(...args: string[]) {
    const script =
      'process.argv.push("--header","Authorization: Bearer "+process.env.SMOKE_TOKEN);delete process.env.SMOKE_TOKEN;await import("./.local/node_modules/@modelcontextprotocol/inspector/clients/launcher/build/index.js")';
    const env = {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      HOME: process.env.HOME,
      TEMP: process.env.TEMP,
    };
    const { stdout } = await promisify(execFile)(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        script,
        "--",
        "inspector",
        "--cli",
        base + "/mcp",
        "--transport",
        "http",
        "--method",
        ...args,
      ],
      { env: { ...env, SMOKE_TOKEN: token }, timeout: 30000 },
    ).catch(() => {
      throw Error("Inspector failed");
    });
    return JSON.parse(stdout);
  }
  const list = await inspect("tools/list");
  const names = list.tools.map((t: { name: string }) => t.name);
  assert.equal(names.length, 12);
  assert(
    list.tools.every(
      (t: { inputSchema: { type: string }; outputSchema: { type: string } }) =>
        t.inputSchema.type === "object" && t.outputSchema.type === "object",
    ),
  );
  const add = await inspect(
    "tools/call",
    "--tool-name",
    "add_to_cart",
    "--tool-arg",
    "dish_id=D0001",
    "--tool-arg",
    "quantity=1",
  );
  const view = await inspect("tools/call", "--tool-name", "view_cart");
  assert.equal(add.structuredContent.total, 343);
  const { restaurant, lines, total } = view.structuredContent;
  assert.equal(restaurant.id, "R001");
  assert.equal(total, 343);
  assert.equal(lines[0].id, "D0001");
  console.log(
    JSON.stringify(
      {
        transport: "Streamable HTTP",
        tools: names,
        add_to_cart: add.structuredContent.total,
        view_cart: { restaurant: restaurant.id, dish: lines[0].id, total },
      },
      null,
      2,
    ),
  );
} finally {
  if (token)
    assert.equal(
      (
        await fetch(base + "/api/logout", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: "Bearer " + token,
          },
          body: "{}",
        })
      ).status,
      204,
    );
}
