import { EventEmitter } from "node:events";
import type { Response } from "express";
import { expect, test, vi } from "vitest";
import { streamLimiter } from "../apps/server/streams.ts";

test("stream limits apply across sessions and release slots on disconnect", () => {
  const admit = streamLimiter(2, 1);
  const response = () =>
    Object.assign(new EventEmitter(), {
      set: vi.fn().mockReturnThis(),
      sendStatus: vi.fn(),
    }) as unknown as Response;
  const first = response(),
    extra = response();
  expect(admit("a", first)).toBe(true);
  expect(admit("a", extra)).toBe(false);
  expect(extra.sendStatus).toHaveBeenCalledWith(429);
  expect(admit("b", response())).toBe(true);
  expect(admit("c", response())).toBe(false);
  first.emit("close");
  first.emit("close");
  expect(admit("a", response())).toBe(true);
  expect(admit("c", response())).toBe(false);
});
