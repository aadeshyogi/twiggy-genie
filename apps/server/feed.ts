import { combine, conflict } from "./policy.ts";
import { admitStream } from "./streams.ts";
import type { PrismaClient } from "@prisma/client";
import type { Express, RequestHandler } from "express";
import { restrictions, type ChatCart } from "@twiggy/contracts";
import { commerce, lifecycleWake, nextTransition } from "./commerce.ts";
import { digest as fingerprint } from "./auth.ts";
import { open } from "./chat.ts";

// Most frequent exact basket, newest wins ties.
export async function usual(
  db: PrismaClient,
  userId: string,
  kind?: "usual" | "latest",
) {
  const rows = await db.order.findMany({
    where: { userId, status: { not: "CANCELLED" } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { snapshot: true },
  });
  const counts = new Map<string, { cart: ChatCart; count: number }>();
  for (const row of rows) {
    const cart = row.snapshot as unknown as ChatCart;
    const key = JSON.stringify(
      cart.lines.map((l) => [l.id, l.quantity]).sort(),
    );
    const entry = counts.get(key) ?? { cart, count: 0 };
    entry.count++;
    counts.set(key, entry);
  }
  const ranked = [...counts.values()];
  if (kind !== "latest") ranked.sort((a, b) => b.count - a.count);
  if (!ranked.length) return null;
  const where = { userId };
  const ids = [
    ...new Set(ranked.flatMap(({ cart }) => cart.lines.map((l) => l.id))),
  ];
  const [profile, address, current, menu] = await Promise.all([
    db.profile.findUniqueOrThrow({ where }),
    db.address.findUniqueOrThrow({ where }),
    db.cart.findUniqueOrThrow({ where, select: { restrictions: true } }),
    db.dish.findMany({
      where: { id: { in: ids } },
      include: { restaurant: true },
    }),
  ]);
  const rules = combine(profile, restrictions.parse(current.restrictions));
  const dishes = new Map(menu.map((d) => [d.id, d]));
  for (const { cart } of ranked) {
    let total = 0;
    if (
      cart.lines.length &&
      cart.lines.every((l) => {
        const d = dishes.get(l.id);
        if (
          !d ||
          d.restaurant.id !== cart.restaurant?.id ||
          !d.restaurant.is_open ||
          d.restaurant.city !== address.city ||
          conflict(d, rules)
        )
          return false;
        total += l.quantity * d.price;
        return total <= (rules.budget ?? Infinity);
      })
    )
      return cart;
  }
  // An explicit repeat still goes through MCP for the precise refusal.
  return kind ? ranked[0]!.cart : null;
}

export function simulator(db: PrismaClient) {
  let timer: NodeJS.Timeout | undefined;
  let running = false,
    dirty = false,
    stopped = false;
  let retry = 2000;
  function wake() {
    if (stopped) return;
    clearTimeout(timer);
    if (running) dirty = true;
    else void tick();
  }
  async function tick() {
    running = true;
    dirty = false;
    let next = Infinity;
    try {
      const rows = await db.order.findMany({
        where: { status: { notIn: ["DELIVERED", "CANCELLED"] } },
        select: { id: true, userId: true, status: true, createdAt: true },
      });
      for (const row of rows) {
        if (stopped) return;
        let due = nextTransition(row);
        if (due <= Date.now()) {
          const current = await commerce(db, row.userId).track({
            order_id: row.id,
          });
          due = nextTransition(current);
        }
        next = Math.min(next, due);
      }
      retry = 2000;
    } catch {
      console.error("Order update delayed");
      next = Date.now() + retry;
      retry = Math.min(60000, retry * 2);
    } finally {
      running = false;
      // A commit during the scan may be absent from its snapshot.
      if (!stopped && (dirty || Number.isFinite(next))) {
        const delay = dirty ? 0 : Math.max(0, next - Date.now());
        timer = setTimeout(wake, Math.min(delay, 2147483647));
        timer.unref();
      }
    }
  }
  lifecycleWake.set(db, wake);
  wake();
  return () => {
    stopped = true;
    lifecycleWake.delete(db);
    clearTimeout(timer);
  };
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
