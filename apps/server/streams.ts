import type { Response } from "express";

// Per-process admission control only. Authorization stays in PostgreSQL.
export function streamLimiter(max = 200, perOwner = 5) {
  const counts = new Map<string, number>();
  let active = 0;
  return (owner: string, res: Response) => {
    if (res.destroyed) return false;
    const count = counts.get(owner) ?? 0;
    if (active >= max || count >= perOwner) {
      res.set("Retry-After", "10").sendStatus(429);
      return false;
    }
    counts.set(owner, count + 1);
    active++;
    res.once("close", () => {
      active--;
      const remaining = counts.get(owner)! - 1;
      if (remaining) counts.set(owner, remaining);
      else counts.delete(owner);
    });
    return true;
  };
}
export const admitStream = streamLimiter();
