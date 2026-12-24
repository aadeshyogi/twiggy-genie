// Install Inspector separately as described in README. Never put credentials on the command line.
import assert from "node:assert/strict";
import { once } from "node:events";
import { spawn, execFile } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import { promisify } from "node:util";
const url = process.env.TEST_DATABASE_URL;
if (!url) throw Error("Set TEST_DATABASE_URL");
const base = "http://127.0.0.1:35220";
const child = spawn(process.execPath, ["apps/server/main.ts"], {
  stdio: "inherit",
  env: {
    ...process.env,
    NODE_ENV: "test",
    DATABASE_URL: url,
    APP_ORIGIN: base,
    PORT: "35220",
  },
});
let token = "";
try {
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) throw Error("Startup failed");
    if (
      await fetch(base + "/ready")
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await wait(150);
  }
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
    const env = { ...process.env };
    delete env.TEST_DATABASE_URL;
    delete env.DATABASE_URL;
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
    ).catch((e) => {
      throw Error(
        "Inspector failed " +
          e.code +
          " " +
          String(e.stderr).replaceAll(token, "[redacted]").slice(0, 300),
      );
    });
    return JSON.parse(stdout);
  }
  const list = await inspect("tools/list");
  const names = list.tools.map((t: { name: string }) => t.name);
  assert.equal(names.length, 12);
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
  try {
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
  } finally {
    if (child.exitCode === null) {
      const done = once(child, "exit");
      child.kill();
      await done;
    }
  }
}
