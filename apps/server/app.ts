import { trace, report } from "./diagnostics.ts";
import { groups } from "./group.ts";
import { usual } from "./feed.ts";
import { feed } from "./feed.ts";
import { chat } from "./chat.ts";
import { gemini } from "./model.ts";
import express, {
  type ErrorRequestHandler,
  type RequestHandler,
} from "express";
import helmet from "helmet";
import { ipKeyGenerator } from "express-rate-limit";
import { parse } from "cookie";
import { Prisma, type PrismaClient } from "@prisma/client";
import { ZodError } from "zod";
import { fileURLToPath } from "node:url";
import { credentials, profile, signup, edit } from "@twiggy/contracts";
import { digest, hash, verify, issue, location, register } from "./auth.ts";
import type { Config } from "./config.ts";

import { commerce } from "./commerce.ts";
import { mcp } from "./mcp.ts";
import { CommerceError } from "./policy.ts";
import {
  search,
  menu,
  cartEdit,
  placement,
  orderRef,
  restrictions,
} from "@twiggy/contracts";
export function createApp(
  db: PrismaClient,
  c: Config,
  clock?: () => Date,
  model = gemini(c),
) {
  const app = express();
  app.use(trace);
  const secure = c.APP_ORIGIN.startsWith("https://");
  const name = secure ? "__Host-twiggy" : "twiggy";
  const options = {
    secure,
    httpOnly: true,
    sameSite: "strict" as const,
    path: "/",
  };
  const limit =
    (scope: string, max: number): RequestHandler =>
    async (req, res, next) => {
      const key = digest(scope + ":" + ipKeyGenerator(req.ip ?? "unknown"));
      const [bucket] = await db.$queryRaw<{ hits: number }[]>`
      INSERT INTO "RateBucket" (key,hits,expires)
      VALUES (${key},1,timezone('UTC',now()) + interval '60 seconds')
      ON CONFLICT (key) DO UPDATE SET
        hits=CASE WHEN "RateBucket".expires<=timezone('UTC',now()) THEN 1 ELSE "RateBucket".hits+1 END,
        expires=CASE WHEN "RateBucket".expires<=timezone('UTC',now()) THEN excluded.expires ELSE "RateBucket".expires END
      RETURNING hits`;
      if (!bucket || bucket.hits > max)
        return res
          .set("Retry-After", "60")
          .status(429)
          .json({ error: "rate_limited" });
      if (Math.random() < 0.01)
        await db.rateBucket.deleteMany({
          where: { expires: { lt: new Date() } },
        });
      next();
    };
  app.set("trust proxy", c.TRUST_PROXY_HOPS);
  app.disable("x-powered-by");
  app.use(
    helmet({
      strictTransportSecurity: secure ? undefined : false,
      contentSecurityPolicy: secure
        ? undefined
        : { directives: { "upgrade-insecure-requests": null } },
    }),
  );
  app.get("/health", (_, res) => res.json({ ok: true }));
  app.get("/ready", async (_, res) => {
    try {
      const counts = await db.$queryRaw<
        { ok: boolean }[]
      >`SELECT (SELECT count(*) FROM "Restaurant")>=120 AND (SELECT count(*) FROM "Dish")>=3000 AS ok`;
      if (counts[0]?.ok) return res.json({ ok: true });
    } catch {
      /* never expose database errors */
    }
    res.status(503).json({ ok: false });
  });
  app.use(
    "/api",
    (req, res, next) => {
      res.set("Cache-Control", "no-store");
      const origin = req.get("origin");
      if (
        (origin !== undefined && origin !== c.APP_ORIGIN) ||
        req.get("sec-fetch-site") === "cross-site"
      )
        return res.status(403).json({ error: "origin" });
      if (req.method !== "GET" && req.method !== "HEAD") {
        // Browser writes require an exact origin and a non-simple header. No CORS.
        if (
          (origin !== undefined || req.headers.cookie) &&
          (origin !== c.APP_ORIGIN || req.get("x-csrf") !== "1")
        )
          return res.status(403).json({ error: "csrf" });
        if (!req.is("application/json"))
          return res.status(415).json({ error: "json_required" });
      }
      next();
    },
    limit("api", 240),
    express.json({ limit: "8kb", inflate: false }),
  );
  app.post("/api/eval/token", limit("eval", 90), async (req, res) => {
    const token = await register(
      db,
      profile.parse(req.body),
      c.SESSION_SECONDS,
    );
    res.status(200).json({ token });
  });
  const authLimit = limit("auth", 12);
  app.post("/api/signup", authLimit, async (req, res) => {
    const input = signup.parse(req.body);
    const token = await register(db, input, c.SESSION_SECONDS, {
      email: input.email,
      passwordHash: await hash(input.password),
    });
    res
      .cookie(name, token, { ...options, maxAge: c.SESSION_SECONDS * 1000 })
      .status(201)
      .json(req.get("origin") ? { ok: true } : { token });
  });
  app.post("/api/login", authLimit, async (req, res) => {
    const { email, password } = credentials.parse(req.body);
    const user = await db.user.findUnique({ where: { email } });
    if (!(await verify(password, user?.passwordHash)) || !user)
      return res.status(401).json({ error: "invalid_credentials" });
    const { token, row } = issue(c.SESSION_SECONDS);
    await db.session.create({ data: { userId: user.id, ...row } });
    res
      .cookie(name, token, { ...options, maxAge: c.SESSION_SECONDS * 1000 })
      .json(req.get("origin") ? { ok: true } : { token });
  });
  const authenticate =
    (bearerOnly: boolean): RequestHandler =>
    async (req, res, next) => {
      const auth = req.get("authorization");
      const token =
        !bearerOnly && auth === undefined
          ? parse(req.headers.cookie ?? "")[name]
          : /^Bearer ([\w-]{43})$/i.exec(auth ?? "")?.[1];
      const session =
        token && /^[\w-]{43}$/.test(token)
          ? await db.session.findFirst({
              where: { digest: digest(token), expiresAt: { gt: new Date() } },
            })
          : null;
      if (!session) {
        if (bearerOnly) res.set("WWW-Authenticate", "Bearer");
        return res.status(401).json({ error: "unauthorized" });
      }
      if (req.get("x-owner") && req.get("x-owner") !== session.userId)
        return res.status(401).json({ error: "unauthorized" });
      res.locals.session = session;
      res.locals.token = token;
      next();
    };
  const authenticated = authenticate(false);
  feed(app, db, authenticated);
  groups(app, db, authenticated, limit, secure);
  app.get("/api/picks", authenticated, limit("picks", 100), async (_, res) => {
    const id = res.locals.session.userId;
    res.json(await commerce(db, id, clock).picks(await usual(db, id)));
  });
  app.all(
    "/mcp",
    (req, res, next) => {
      res.set("Cache-Control", "no-store");
      const origin = req.get("origin");
      if (
        req.get("host")?.toLowerCase() !== new URL(c.APP_ORIGIN).host ||
        (origin !== undefined && origin !== c.APP_ORIGIN) ||
        req.get("sec-fetch-site") === "cross-site"
      )
        return res.sendStatus(403);
      next();
    },
    // SDK discovery probes the optional SSE channel after initialization.
    // Bound unsupported methods separately from JSON-RPC traffic.
    (req, res, next) =>
      limit(req.method === "POST" ? "mcp" : "mcp-probe", 240)(req, res, next),
    authenticate(true),
    express.json({ limit: "8kb", inflate: false }),
    mcp((id) => commerce(db, id, clock)),
  );
  app.post(
    "/api/chat",
    authenticated,
    limit("chat", 60),
    chat(db, c.APP_ORIGIN, model),
  );
  app.post("/api/logout", authenticated, async (req, res) => {
    const { digest } = res.locals.session;
    await db.session.deleteMany({ where: { digest } });
    if (!req.get("authorization")) res.clearCookie(name, options);
    res.sendStatus(204);
  });
  app
    .route("/api/profile")
    .all(authenticated)
    .get(async (_, res) => {
      const userId: string = res.locals.session.userId;
      const record = await db.user.findUniqueOrThrow({
        where: { id: userId },
        select: {
          profile: { select: { diet: true, allergens: true, budget: true } },
          address: {
            select: { city: true, address: true, lat: true, lng: true },
          },
        },
      });
      res.json({ ...record.profile, ...record.address });
    })
    .patch(async (req, res) => {
      const userId: string = res.locals.session.userId;
      const input = edit.parse(req.body);
      await db.$transaction(async (tx) => {
        const { diet, allergens, budget } = input;
        // Serialize concurrent profile/address edits in consistent row order.
        await tx.profile.update({
          where: { userId },
          data: { diet, allergens, budget, version: { increment: 1 } },
        });
        await tx.confirmation.deleteMany({ where: { userId, usedAt: null } });
        const current = await tx.address.findUniqueOrThrow({
          where: { userId },
        });
        const changed = input.city !== undefined && input.city !== current.city;
        const reset = changed || input.address !== undefined;
        const address = location({
          city: input.city ?? profile.shape.city.parse(current.city),
          address:
            input.address === undefined
              ? changed
                ? null
                : current.address
              : input.address,
          lat: input.lat ?? (reset ? undefined : current.lat),
          lng: input.lng ?? (reset ? undefined : current.lng),
        });
        await tx.address.update({
          where: { userId },
          data: { ...address, version: { increment: 1 } },
        });
      });
      res.sendStatus(204);
    });
  app.set("json escape", true);
  type Service = ReturnType<typeof commerce>;
  const route =
    (fn: (s: Service, body: unknown) => Promise<unknown>): RequestHandler =>
    async (req, res) => {
      res.json(
        await fn(commerce(db, res.locals.session.userId, clock), req.body),
      );
    };
  app.post(
    "/api/restaurants/search",
    authenticated,
    route((s, b) => s.search(search.parse(b))),
  );
  app.post(
    "/api/menu",
    authenticated,
    route((s, b) => s.menu(menu.parse(b))),
  );
  app.get(
    "/api/cart",
    authenticated,
    route((s) => s.view()),
  );
  app.post(
    "/api/cart",
    authenticated,
    route((s, b) => s.edit(cartEdit.parse(b))),
  );
  app.post(
    "/api/orders/preview",
    authenticated,
    route((s, b) => s.preview(restrictions.parse(b))),
  );
  app.post(
    "/api/orders/place",
    authenticated,
    route((s, b) => s.place(placement.parse(b))),
  );
  app.post(
    "/api/orders/track",
    authenticated,
    route((s, b) => s.track(orderRef.parse(b))),
  );
  app.post(
    "/api/orders/cancel",
    authenticated,
    route((s, b) => s.cancel(orderRef.parse(b))),
  );
  app.use(
    express.static(fileURLToPath(new URL("../web/dist", import.meta.url))),
  );
  app.use((_, res) => res.status(404).json({ error: "not_found" }));
  const errors: ErrorRequestHandler = (err, _req, res, _next) => {
    void _next; // Express identifies error handlers by their four arguments.
    if (res.headersSent) {
      report("stream", err);
      res.end();
      return;
    }
    if (err instanceof CommerceError)
      return res
        .status(err.message === "not_found" ? 404 : 409)
        .json({ error: err.message });
    if (err instanceof ZodError || err.status === 400)
      return res.status(400).json({ error: "invalid_input" });
    if (err.status === 413 || err.status === 415)
      return res.status(err.status).json({ error: "invalid_body" });
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    )
      return res.status(409).json({ error: "conflict" });
    report(
      typeof _req.route?.path === "string" ? _req.route.path : "http",
      err,
    );
    res.status(500).json({ error: "internal_error" });
  };
  app.use(errors);
  return app;
}
