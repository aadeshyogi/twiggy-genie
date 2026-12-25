import {
  randomUUID,
  randomBytes,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import type { RequestHandler } from "express";
import { turn, type ChatEvent } from "@twiggy/contracts";
import { usual } from "./feed.ts";
import { runAgent } from "./agent.ts";
import type { Model } from "./model.ts";

// A stored challenge is usable only by the issuing session and revision.
function seal(token: string, revision: string, value: string | null) {
  if (!value) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv(
    "aes-256-gcm",
    Buffer.from(token, "base64url"),
    iv,
  );
  cipher.setAAD(Buffer.from(revision));
  return Buffer.concat([
    iv,
    cipher.update(value),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString("base64url");
}
export function open(token: string, revision: string, value: string | null) {
  if (!value) return null;
  try {
    const bytes = Buffer.from(value, "base64url");
    const cipher = createDecipheriv(
      "aes-256-gcm",
      Buffer.from(token, "base64url"),
      bytes.subarray(0, 12),
    );
    cipher.setAAD(Buffer.from(revision));
    cipher.setAuthTag(bytes.subarray(-16));
    return Buffer.concat([
      cipher.update(bytes.subarray(12, -16)),
      cipher.final(),
    ]).toString();
  } catch {
    return null;
  }
}

export function chat(
  db: PrismaClient,
  origin: string,
  model: Model,
): RequestHandler {
  return async (req, res) => {
    const start = Date.now();
    const { message, dictated, conversation, revision } = turn.parse(req.body);
    const userId: string = res.locals.session.userId;
    const token: string = res.locals.token;
    if (message.includes(token))
      return res.status(400).json({ error: "invalid_input" });
    const state = conversation
      ? await db.conversation.findFirst({
          where: { userId, id: conversation, revision },
        })
      : await db.conversation.create({ data: { userId } });
    const conflict = () => res.status(409).json({ error: "stale_or_busy" });
    if (!state) return conflict();
    const id = state.id;
    const lock = randomUUID();
    const claimed = await db.conversation.updateMany({
      where: {
        id,
        userId,
        revision: state.revision,
        OR: [{ busyUntil: null }, { busyUntil: { lt: new Date() } }],
      },
      data: {
        busyUntil: new Date(Date.now() + 60000),
        revision: lock,
        approval: null,
      },
    });
    if (!claimed.count) return conflict();
    const events: ChatEvent[] = [];
    const stream = req.get("accept") === "application/x-ndjson";
    if (stream) res.type("application/x-ndjson").set("X-Accel-Buffering", "no");
    function emit(e: ChatEvent) {
      if (stream) res.write(JSON.stringify(e) + "\n");
      if (e.type !== "delta") events.push(e);
    }
    const result = await runAgent(
      origin,
      token,
      {
        ...state,
        dictated,
        approval: open(token, state.revision, state.approval),
      },
      message,
      model,
      emit,
      async (kind) => usual(db, userId, kind),
    );
    const history = Array.isArray(state.history) ? state.history.slice(-9) : [];
    const next = randomUUID();
    await db.conversation.update({
      where: { id, userId, revision: lock },
      data: {
        busyUntil: null,
        revision: next,
        transcript: JSON.parse(
          JSON.stringify([
            ...(Array.isArray(state.transcript) ? state.transcript : []),
            { message, events },
          ]),
        ),
        history: result.reset
          ? []
          : [...history, { message, response: result.memory }],
        approval: seal(token, next, result.approval),
        orderId: result.orderId,
      },
    });
    emit({
      type: "done",
      conversation: id,
      revision: next,
      ms: Date.now() - start,
      tools: result.tools,
      usage: result.usage,
    });
    if (stream) res.end();
    else res.json({ events });
  };
}
