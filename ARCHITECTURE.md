# Architecture through Phase 3

```text
Browser (same origin) ── cookie ─┐
                                ├─ Express ─ Zod contracts ─ Prisma ─ PostgreSQL
Evaluator ───────────── bearer ──┘     └─ Vite static output
Original JSON ── ID validation ── transactional catalogue upsert ──────┘
```

One Node 24 process serves the React shell and JSON endpoints. PostgreSQL owns durable state. REST and MCP handlers call typed commerce services. Model calls remain pending.

## Ownership and consistency

- Each registration creates a user, profile, current address, cart and session in one nested write. Evaluator users lack login credentials. Unique normalized emails identify password accounts.
- Only the authenticated session supplies the owner ID. Strict schemas reject extra fields. Profile and address writes share a transaction, locking profile first and incrementing both versions. This conservative policy allows later checkout to reject any intervening edit.
- Restaurant and dish IDs are source keys. A single transaction upserts both tables, preserving references. Authoritative seeding overwrites catalogue edits and never truncates user tables. Descriptions remain untrusted data.
- Cart lines are unique by owner and dish. Confirmation rows bind a digest to owner, versions, stage, total, expiration and consumption time. Order rows reference owner and restaurant. A PostgreSQL trigger protects snapshot, ownership, total and creation fields from updates. Status events are unique per order and status. The commerce service enforces checkout policy and writes lifecycle events.

## Trust boundaries

Argon2id v1 uses a fresh 16-byte salt, 19 MiB, two passes, one lane and 32 bytes of output. Login derives a dummy hash for unknown emails. A 32-byte random session token is stored as a SHA-256 digest. Server checks expiry per request. Logout deletes the digest. HTTPS uses Secure, HttpOnly, SameSite Strict and the __Host- prefix. Production rejects HTTP configuration. A custom header and exact origin protect browser writes, with no cross-origin permissions. JSON bodies are limited to 8 KiB. Errors omit submitted values and database details.

Atomic PostgreSQL counters use hashed IP keys with IPv6 subnet grouping. Per minute limits are 240 overall API requests, 90 evaluator calls and 12 combined signups and logins. Shared counters cost an extra database write but survive restarts. Proxy configuration determines client identity. Expired counters are opportunistically collected. Expired sessions and evaluator accounts remain stored until a retention policy is implemented. Keep database access private and keep tokens out of logs.

## Commerce transactions

Express validates JSON in packages/contracts and binds commerce(db, userId) to the authenticated principal. MCP derives input schemas from the REST contracts. Restaurant output uses an allowlist excluding descriptions. JSON escapes HTML metacharacters. Treat all returned strings as data and use text rendering in future clients.

Search and menu apply every dish predicate to the same candidate. The policy module intersects diets by strictness, unions canonical allergen exclusions and takes the lower cap. Cart restrictions persist as JSONB. Profile restrictions are reapplied live. A quote checks every resulting item, restaurant, city and total before writing. Removal and clearing remain available to repair invalid carts. ETA uses a 6,371 km Earth radius and the travel and prep rules in README.

Commerce transactions lock the profile row first, matching profile updates. Shared catalogue table locks let shoppers run concurrently while excluding imports during validation. This favors consistency over import throughput. Edits and previews advance cart version and remove unused challenges. Checkout recomputes the snapshot under lock and compares its SHA-256 fingerprint, total, owner and all three versions. Only digests of random 32-byte challenges are stored. Consuming stage one above ₹2,000 only issues a fresh stage two. Final consumption, immutable order, first event and cart reset commit together. A caller still controls whether it submits a challenge. Future agent code must gate both submissions on separate user turns.

Tracking and cancellation lock the owned order and reconstruct elapsed 30-second steps from createdAt through ACCEPTED, PREPARING, OUT_FOR_DELIVERY and DELIVERED. Missed events use their scheduled timestamps. Late cancellation commits catch-up before returning conflict. CANCELLED and DELIVERED are terminal. This lazy simulation survives restarts. It needs polling for future live updates and runs independently of the estimated food delivery time.

## MCP trust boundary

MCP client → POST /mcp → exact Host and optional Origin checks → PostgreSQL IP limit (240/minute) → bearer session → bounded JSON → request-local SDK Server → commerce(db, userId) → PostgreSQL.

The [official TypeScript SDK v1 server guide](https://github.com/modelcontextprotocol/typescript-sdk/blob/v1.x/docs/server.md) and [transport specification](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) informed the implementation. Version 1.32.3 uses StreamableHTTPServerTransport in JSON response mode. Each request gets a new server and transport, closed with the response. No session ID, server-initiated stream or resumable connection is needed. Each request pays setup and session lookup costs. Static tool definitions contain no principal. The existing session digest identifies the shopper even across independent clients. MCP never falls back to cookies.

Zod generates discovery schemas. The adapter validates arguments and serialized results, including ISO dates, before returning structuredContent and readable text. Output schemas allow structured errors because the SDK client validates them too. Unexpected failures return generic guidance. Tool arguments cannot specify ownership. Add infers the restaurant from the locked quote and checks any supplied ID. REST still requires that ID. Catalogue descriptions stay outside the shared projection. Clients must treat all returned text as data and keep credentials and approvals private. A transport failure can occur after commit, so inspect state before retrying writes.
