import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";

const requests = new AsyncLocalStorage<{ id: string; start: number }>();
export const trace: RequestHandler = (_req, res, next) => {
  const id = randomUUID();
  res.set("X-Request-Id", id);
  requests.run({ id, start: Date.now() }, next);
};
export function report(operation: string, error: unknown, start?: number) {
  const ctx = requests.getStore();
  const code =
    error && typeof error === "object" && "code" in error
      ? error.code
      : undefined;
  const categories = new Map<unknown, string>([
    ["P2028", "transaction"],
    ["P2024", "pool_wait"],
    ["P2034", "write_conflict"],
    ["P1001", "database_unreachable"],
    ["P1002", "database_timeout"],
    ["P1017", "connection_closed"],
    [-32001, "tool_timeout"],
    ["ETIMEDOUT", "timeout"],
  ]);
  console.error(
    JSON.stringify({
      requestId: ctx?.id ?? randomUUID(),
      operation,
      elapsedMs: Math.max(0, Date.now() - (start ?? ctx?.start ?? Date.now())),
      category:
        categories.get(code) ??
        (error instanceof Error && error.name === "TimeoutError"
          ? "timeout"
          : "unexpected"),
    }),
  );
}
