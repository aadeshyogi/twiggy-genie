import { admitStream } from "./streams.ts";
import type { PrismaClient } from "@prisma/client";
import type { Express, RequestHandler } from "express";
import type { ChatCart } from "@twiggy/contracts";
import { commerce } from "./commerce.ts";
import { digest as fingerprint } from "./auth.ts";
import { open } from "./chat.ts";

// Most frequent exact basket, newest wins ties.
export async function usual(db: PrismaClient, userId: string) {
  const rows = await db.order.findMany({
    where: { userId, status: { not: "CANCELLED" } },
    orderBy: { createdAt: "desc" },
    select: { snapshot: true },
  });
  const counts = new Map<string, { cart: ChatCart; count: number }>();
  for (const row of rows) {
    const cart = row.snapshot as unknown as ChatCart;
    const key = JSON.stringify(cart.lines.map((l) => [l.id, l.quantity]));
    const entry = counts.get(key) ?? { cart, count: 0 };
    entry.count++;
    counts.set(key, entry);
  }
  return (
    [...counts.values()].sort((a, b) => b.count - a.count)[0]?.cart ?? null
  );
}

export function simulator(db: PrismaClient) {
  let running = false;
  async function tick() {
    if (running) return;
    running = true;
    try {
      const rows = await db.order.findMany({
        where: {
          status: { notIn: ["DELIVERED", "CANCELLED"] },
          createdAt: { lte: new Date(Date.now() - 30000) },
        },
        select: { id: true, userId: true },
      });
      for (const r of rows)
        await commerce(db, r.userId).track({ order_id: r.id });
    } catch {
      console.error("Order update delayed");
    } finally {
      running = false;
    }
  }
  void tick();
  const timer = setInterval(tick, 2000);
  return () => clearInterval(timer);
}

export function feed(app: Express, db: PrismaClient, auth: RequestHandler) {
  app.get("/api/conversations", auth, async (_, res) => {
    const userId: string = res.locals.session.userId;
    const rows = await db.conversation.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
    });
    const proofs = await db.confirmation.findMany({
      where: { userId, usedAt: null },
      select: { digest: true },
    });
    const active = new Set(proofs.map((p) => p.digest));
    res.json({
      userId,
      cartVersion: (await db.cart.findUniqueOrThrow({ where: { userId } }))
        .version,
      usual: await usual(db, userId),
      threads: rows.map((t) => ({
        id: t.id,
        revision: t.revision,
        turns: t.transcript,
        busy: !!t.busyUntil && t.busyUntil > new Date(),
        pending: active.has(
          fingerprint(open(res.locals.token, t.revision, t.approval) ?? ""),
        ),
      })),
    });
  });
  app.get("/api/orders/events", auth, async (req, res) => {
    const { userId, digest } = res.locals.session;
    if (req.query.owner !== userId) return res.sendStatus(403);
    res
      .set({ "Content-Type": "text/event-stream", "X-Accel-Buffering": "no" })
      .flushHeaders();
    if (!admitStream(userId, res)) return;
    let last = "",
      basket = "",
      beat = 0,
      timer: ReturnType<typeof setTimeout>;
    res.on("close", () => clearTimeout(timer));
    async function push() {
      if (res.destroyed) return;
      if (res.writableNeedDrain) return void res.destroy();
      try {
        if (
          !(await db.session.findFirst({
            where: { digest, expiresAt: { gt: new Date() } },
          }))
        ) {
          res.end("event: expired\ndata: {}\n\n");
          return;
        }
        const cart = await db.cart.findUniqueOrThrow({
          where: { userId },
          select: { version: true, invite: true, members: true, until: true },
        });
        const signature = fingerprint(
          JSON.stringify([cart, !!cart.until && cart.until > new Date()]),
        );
        if (signature !== basket) {
          basket = signature;
          res.write("event: basket\ndata: " + cart.version + "\n\n");
        }
        const orders = await db.order.findMany({
          where: { userId },
          orderBy: { createdAt: "desc" },
          omit: { userId: true },
          include: { events: { orderBy: { at: "asc" } } },
        });
        const data = JSON.stringify(orders);
        if (last !== data) {
          last = data;
          res.write("data: " + data + "\n\n");
        } else if (++beat % 8 === 0) res.write(": keepalive\n\n");
        if (!res.destroyed) timer = setTimeout(push, 2000);
      } catch {
        res.end();
      }
    }
    await push();
  });
}
