import { admitStream } from "./streams.ts";
import type { Express, RequestHandler } from "express";
import type { PrismaClient } from "@prisma/client";
import { parse } from "cookie";
import { z } from "zod";
import { restrictions } from "@twiggy/contracts";
import { digest, issue } from "./auth.ts";
import { commerce } from "./commerce.ts";
import { requireCommerce as check } from "./policy.ts";

export function groups(
  app: Express,
  db: PrismaClient,
  auth: RequestHandler,
  limit: (scope: string, max: number) => RequestHandler,
  secure: boolean,
) {
  const cookie = secure ? "__Host-twiggy-guest" : "twiggy-guest";
  const access = (header: string | undefined) => {
    const [invite, token] = parse(header ?? "")[cookie]?.split(".") ?? [];
    check(invite && token, "group_closed");
    return { invite, key: digest(token) };
  };
  const guest = async (header: string | undefined) => {
    const { invite, key } = access(header);
    const cart = await db.cart.findUnique({
      where: { invite },
      select: { userId: true },
    });
    check(cart, "group_closed");
    return { service: commerce(db, cart.userId), invite, key };
  };
  app.post("/api/group", auth, limit("share", 60), async (req, res) => {
    const { action } = z
      .strictObject({ action: z.enum(["open", "close", "view"]) })
      .parse(req.body);
    res.json(await commerce(db, res.locals.session.userId).group(action));
  });
  app.post("/api/group/join", limit("join", 30), async (req, res) => {
    const { token, name, rules } = z
      .strictObject({
        token: z.string().regex(/^[\w-]{43}$/),
        name: z.string().trim().min(1).max(24),
        rules: restrictions,
      })
      .parse(req.body);
    const invite = digest(token);
    const cart = await db.cart.findUnique({
      where: { invite },
      select: { userId: true },
    });
    check(cart, "group_closed");
    const session = issue(3600);
    const state = await commerce(db, cart.userId).group(
      "view",
      invite,
      session.row.digest,
      { name, rules },
    );
    res
      .cookie(cookie, invite + "." + session.token, {
        httpOnly: true,
        sameSite: "strict",
        secure,
        path: "/",
        maxAge: 3600000,
      })
      .json(state);
  });
  app.post("/api/group/items", limit("items", 120), async (req, res) => {
    const { scope, ...change } = z
      .strictObject({
        scope: z.string(),
        id: z.string().regex(/^D\d{4}$/),
        delta: z.union([z.literal(1), z.literal(-1)]),
      })
      .parse(req.body);
    const { service, invite, key } = await guest(req.headers.cookie);
    check(scope === digest(key).slice(0, 24), "group_closed");
    res.json(await service.group("view", invite, key, undefined, change));
  });
  app.get("/api/group/events", limit("streams", 30), async (req, res) => {
    const { invite, key } = access(req.headers.cookie);
    check(req.query.scope === digest(key).slice(0, 24), "group_closed");
    if (!admitStream(key, res)) return;
    let signature = "",
      last = "",
      beat = 0,
      timer: ReturnType<typeof setTimeout>;
    res
      .set({ "Content-Type": "text/event-stream", "X-Accel-Buffering": "no" })
      .flushHeaders();
    res.on("close", () => clearTimeout(timer));
    async function push() {
      if (res.destroyed) return;
      if (res.writableNeedDrain) return void res.destroy();
      try {
        const cart = await db.cart.findUnique({
          where: { invite },
          select: {
            userId: true,
            version: true,
            until: true,
            members: true,
            user: { select: { profile: { select: { version: true } } } },
          },
        });
        check(cart?.until && cart.until > new Date(), "group_closed");
        const next = digest(JSON.stringify(cart));
        if (signature !== next || beat % 15 === 0) {
          const state = await commerce(db, cart.userId).group(
            "view",
            invite,
            key,
          );
          signature = next;
          const data = JSON.stringify(state);
          if (last !== data) {
            last = data;
            res.write("data: " + data + "\n\n");
          }
        }
        if (++beat % 8 === 0) res.write(": keepalive\n\n");
        if (!res.destroyed) timer = setTimeout(push, 2000);
      } catch (e) {
        if (e instanceof Error && e.message === "group_closed")
          res.write("event: closed\ndata: {}\n\n");
        res.end();
      }
    }
    await push();
  });
}
