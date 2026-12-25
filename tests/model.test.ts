import { test, expect, vi, afterEach } from "vitest";
import { gemini } from "../apps/server/model.ts";
import { config } from "../apps/server/config.ts";
import type { Usage } from "@twiggy/contracts";
const c = config.parse({
  DATABASE_URL: "postgresql://localhost/test",
  APP_ORIGIN: "http://localhost",
  GEMINI_API_KEY: "test-only",
});
const model = gemini(c);
const signal = AbortSignal.timeout(10000);
afterEach(() => {
  vi.unstubAllGlobals();
});
test("Gemini wire protocol retains signed parts, scopes tools and records actual attempts", async () => {
  const signed = {
    role: "model",
    parts: [
      {
        thoughtSignature: "opaque",
        functionCall: { name: "find", args: { quantity: 1 } },
      },
    ],
  };
  const mock = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(
      Response.json({
        candidates: [{ content: signed }],
        usageMetadata: {
          promptTokenCount: 72,
          candidatesTokenCount: 9,
          totalTokenCount: 81,
        },
        modelVersion: "returned",
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        candidates: [
          {
            content: {
              parts: [
                {
                  functionCall: { name: "choose", args: { dish_id: "D0001" } },
                },
              ],
            },
          },
        ],
      }),
    );
  vi.stubGlobal("fetch", mock);
  const usage: Usage[] = [];
  const first = await model({}, signal, usage);
  await model({}, signal, usage, { call: first, options: [{ id: "D0001" }] });
  expect(usage.map((x) => x.status)).toEqual([503, 200, 200]);
  expect(usage[1]).toMatchObject({
    version: "returned",
    input: 72,
    output: 9,
    total: 81,
  });
  const [url, request] = mock.mock.calls[2]!;
  expect(url).toMatch(/^https:\/\/generativelanguage.googleapis.com\//);
  expect(request.headers["x-goog-api-key"]).toBe("test-only");
  expect(request.body).not.toMatch(
    /test-only|place_order|confirmation_id|cancel_order/,
  );
  const body = JSON.parse(request.body);
  expect(body.contents[1]).toEqual(signed);
  expect(body.contents[2].parts[0].functionResponse.response.options).toEqual([
    { id: "D0001" },
  ]);
  expect(body.toolConfig.functionCallingConfig.allowedFunctionNames).toEqual([
    "choose",
  ]);
});
test("no retries on quota denial and no raw provider errors", async () => {
  const mock = vi
    .fn()
    .mockResolvedValue(new Response("sensitive", { status: 429 }));
  vi.stubGlobal("fetch", mock);
  await expect(model({}, signal, [])).rejects.toThrow(/^provider$/);
  expect(mock).toHaveBeenCalledTimes(1);
});
test("missing configuration fails closed before network", async () => {
  const mock = vi.fn();
  vi.stubGlobal("fetch", mock);
  await expect(
    gemini({ ...c, GEMINI_API_KEY: undefined })({}, signal, []),
  ).rejects.toThrow("unconfigured");
  expect(mock).not.toHaveBeenCalled();
});
test("rejects multiple simultaneous model actions", async () => {
  const call = { functionCall: { name: "preview", args: {} } };
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        Response.json({ candidates: [{ content: { parts: [call, call] } }] }),
      ),
  );
  await expect(model({}, signal, [])).rejects.toThrow("invalid_call");
});
import { constrain } from "../apps/server/selection.ts";
import { actions } from "../apps/server/model.ts";
test("standalone generic meals drop inferred names only", () => {
  const search = (text: string, fresh = true) =>
    constrain(
      actions.find.parse({ dish: "pizza", cuisine: "Italian", quantity: 1 }),
      text,
      fresh,
    );
  expect(search("veg lunch without soy under 400 within 30 minutes")).toEqual({
    quantity: 1,
    diet: "veg",
    allergens: ["soy"],
    budget: 400,
    max_eta: 30,
  });
  expect(search("pizza for lunch")).toMatchObject({ dish: "pizza" });
  expect(search("veg lunch", false)).toMatchObject({ cuisine: "Italian" });
});
test("transient failures stop after one retry", async () => {
  const mock = vi
    .fn()
    .mockRejectedValue(new DOMException("timeout", "TimeoutError"));
  vi.stubGlobal("fetch", mock);
  await expect(model({}, AbortSignal.timeout(3000), [])).rejects.toThrow(
    "timeout",
  );
  expect(mock).toHaveBeenCalledTimes(2);
});
