import { expect, test, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { simulator } from "../apps/server/feed.ts";
import { lifecycleWake } from "../apps/server/commerce.ts";

test("idle simulator sleeps, advances at deadlines and recovers missed events once", async () => {
  vi.useFakeTimers();
  const createdAt = new Date();
  const row = { id: "one", userId: "owner", status: "PLACED", createdAt };
  const events: number[] = [];
  let active = false;
  const scan = vi.fn(async () => (active ? [{ ...row }] : []));
  const tx = {
    $queryRaw: async () => [],
    order: {
      findMany: scan,
      findFirst: async () => row,
      update: async ({ data }: { data: { status: string } }) =>
        Object.assign(row, data),
      findUniqueOrThrow: async () => row,
    },
    orderEvent: {
      create: async ({ data }: { data: { at: Date } }) =>
        events.push(+data.at - +createdAt),
    },
  };
  const db = {
    ...tx,
    $transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
  } as unknown as PrismaClient;
  let stop = simulator(db);
  try {
    await vi.advanceTimersByTimeAsync(3600000);
    expect(scan).toHaveBeenCalledTimes(1);
    createdAt.setTime(Date.now());
    active = true;
    lifecycleWake.get(db)!();
    await vi.advanceTimersByTimeAsync(29999);
    expect(events).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(events).toEqual([30000]);
    stop();
    await vi.advanceTimersByTimeAsync(125000);
    stop = simulator(db);
    await vi.advanceTimersByTimeAsync(0);
    expect(events).toEqual([30000, 60000, 90000, 120000]);
    expect(row.status).toBe("DELIVERED");
    const calls = scan.mock.calls.length;
    await vi.advanceTimersByTimeAsync(3600000);
    expect(scan).toHaveBeenCalledTimes(calls);
  } finally {
    stop();
    vi.useRealTimers();
  }
});

test("a cancellation during startup scan invalidates its pending deadline", async () => {
  vi.useFakeTimers();
  const scan = vi
    .fn()
    .mockResolvedValueOnce([{ createdAt: new Date(), status: "PLACED" }])
    .mockResolvedValue([]);
  const db = { order: { findMany: scan } } as unknown as PrismaClient;
  const stop = simulator(db);
  try {
    lifecycleWake.get(db)!();
    await vi.advanceTimersByTimeAsync(600000);
    expect(scan).toHaveBeenCalledTimes(2);
  } finally {
    stop();
    vi.useRealTimers();
  }
});
