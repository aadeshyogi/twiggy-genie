# Phase 1 architecture

```text
Browser (same origin) ── cookie ─┐
                                ├─ Express ─ Zod contracts ─ Prisma ─ PostgreSQL
Evaluator ───────────── bearer ──┘     └─ Vite static output
Original JSON ── ID validation ── transactional catalogue upsert ──────┘
```

One Node 24 process serves the React shell and JSON endpoints. PostgreSQL owns durable state. There are no commerce routes, model calls or MCP tools yet.

## Ownership and consistency

- Each registration creates a user, profile, current address, cart and session in one nested write. Evaluator users lack login credentials. Unique normalized emails identify password accounts.
- Only the authenticated session supplies the owner ID. Strict schemas reject extra fields. Profile and address writes share a transaction, locking profile first and incrementing both versions. This conservative policy allows later checkout to reject any intervening edit.
- Restaurant and dish IDs are source keys. A single transaction upserts both tables, preserving references. Authoritative seeding overwrites catalogue edits and never truncates user tables. Descriptions remain untrusted data.
- Cart lines are unique by owner and dish. Confirmation rows bind a digest to owner, versions, stage, total, expiration and consumption time. Order rows reference owner and restaurant. A PostgreSQL trigger protects snapshot, ownership, total and creation fields from updates. Status events are unique per order and status. These are storage constraints only. Phase 2 must implement checkout, policy checks and transitions.

## Trust boundaries

Argon2id v1 uses a fresh 16-byte salt, 19 MiB, two passes, one lane and 32 bytes of output. Login derives a dummy hash for unknown emails. A 32-byte random session token is stored as a SHA-256 digest. Server checks expiry per request. Logout deletes the digest. HTTPS uses Secure, HttpOnly, SameSite Strict and the __Host- prefix. Production rejects HTTP configuration. A custom header and exact origin protect browser writes, with no cross-origin permissions. JSON bodies are limited to 8 KiB. Errors omit submitted values and database details.

Atomic PostgreSQL counters use hashed IP keys with IPv6 subnet grouping. Per minute limits are 240 overall API requests, 90 evaluator calls and 12 combined signups and logins. Shared counters cost an extra database write but survive restarts. Proxy configuration determines client identity. Expired counters are opportunistically collected. Expired sessions and evaluator accounts remain stored until a retention policy is implemented. Keep database access private and keep tokens out of logs.
