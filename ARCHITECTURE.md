# Twiggy Genie architecture

```mermaid
flowchart LR
  UI["React browser"] -->|cookie + CSRF on writes| API["Express REST"]
  UI -->|chat POST| Chat["Genie agent"]
  Chat -->|NDJSON| UI
  Chat <-->|restricted actions| Model["Gemini"]
  Chat -->|SDK bearer POST| MCP["Streamable HTTP /mcp"]
  Client["External client"] -->|fresh profile| Token["POST /api/eval/token"]
  Token --> DB[(PostgreSQL)]
  Client -->|bearer| MCP
  MCP --> Service["Commerce + policy"]
  API --> Service
  Guest["Guest browser"] -->|scoped cookie| Group["Group routes"]
  Group --> Service
  Service -->|Prisma| DB
  Chat -->|thread and memory| DB
  Seed["JSON seed"] --> DB
  Timer["Simulator"] --> DB
  DB --> Feed["Authenticated feeds"]
  Feed -->|SSE| UI
  Feed -->|limited SSE| Guest
```

## Data model

[Prisma schema](prisma/schema.prisma) · A User has one Profile, Address and Cart and can have many Sessions, Conversations, Confirmations and Orders. CartLine joins Cart to Dish by owner and dish ID. Restaurant owns many dishes. Cart stores temporary restrictions and a bounded guest ledger. Order preserves the purchased snapshot and has many OrderEvents. RateBucket tracks expiring counters independently of conversation state.

## Confirmation sequence

```mermaid
sequenceDiagram
    actor Shopper
    participant Genie
    participant MCP
    participant DB as PostgreSQL
    Genie->>MCP: preview_order
    MCP->>DB: Lock, quote and store stage 1 digest
    MCP-->>Genie: Snapshot, expiry and private ID
    Genie-->>Shopper: Show quote and ask for approval
    Shopper->>Genie: Separate yes
    Genie->>MCP: place_order with stage 1 ID
    MCP->>DB: Lock, re-quote and consume matching proof
    opt Total above INR 2000
        MCP->>DB: Issue stage 2 in same transaction
        MCP-->>Genie: Fresh ID and snapshot
        Genie-->>Shopper: Ask again
        Shopper->>Genie: Second yes
        Genie->>MCP: place_order with stage 2 ID
        MCP->>DB: Lock, re-quote and consume matching proof
    end
    MCP->>DB: Commit final consumption, order, event and cart reset together
    MCP-->>Genie: PLACED and order ID
    Genie-->>Shopper: Show order and follow status
```

This is the success path. A stale or expired proof requires a new preview. A declined turn ends pending chat approval. Each placement request has its own transaction. No database lock is held while waiting for the shopper.

One Node 24 process serves the React shell and JSON endpoints. PostgreSQL owns durable state. REST and MCP handlers call typed commerce services. Chat uses a server-side Gemini adapter and calls commerce only through authenticated HTTP MCP.

## Ownership and consistency

- Each registration creates a user, profile, current address, cart and session in one nested write. Evaluator users lack login credentials. Unique normalized emails identify password accounts.
- Only the authenticated session supplies the owner ID. Strict schemas reject extra fields. Profile and address writes share a transaction, locking profile first and incrementing both versions. This conservative policy allows later checkout to reject any intervening edit.
- Restaurant and dish IDs are source keys. A single transaction upserts both tables, preserving references. Authoritative seeding overwrites catalogue edits and never truncates user tables. Descriptions remain untrusted data.
- Cart lines are unique by owner and dish. Confirmation rows bind a digest to owner, versions, stage, total, expiration and consumption time. Order rows reference owner and restaurant. A PostgreSQL trigger protects snapshot, ownership, total and creation fields from updates. Status events are unique per order and status. The commerce service enforces checkout policy and writes lifecycle events.

## Trust boundaries

Argon2id v1 uses a fresh 16-byte salt, 19 MiB, two passes, one lane and 32 bytes of output. Login derives a dummy hash for unknown emails. A 32-byte random session token is stored as a SHA-256 digest. Server checks expiry per request. Logout deletes the digest. HTTPS uses Secure, HttpOnly, SameSite Strict and the __Host- prefix. Production rejects HTTP configuration. A custom header and exact origin protect browser writes, with no cross-origin permissions. JSON bodies are limited to 8 KiB. Errors omit submitted values and database details.

Atomic PostgreSQL counters use hashed IP keys with IPv6 subnet grouping. Per minute limits are 240 overall API requests, 90 evaluator calls and 12 combined signups and logins. Shared counters cost an extra database write but survive restarts. Direct deployments use zero trusted hops. With one trusted hop, Express takes the nearest forwarded address when present. This assumes the ingress sets or appends the actual client address and all paths traverse that ingress. Shared NAT or server egress can combine clients in one bucket. These counters never determine account ownership. See [proxy evidence](docs/phase8b.md). Expired counters are opportunistically collected. Expired sessions and evaluator accounts remain stored until a retention policy is implemented. Keep database access private and keep tokens out of logs.

## Commerce transactions

Express validates JSON in packages/contracts and binds commerce(db, userId) to the authenticated principal. MCP derives input schemas from the REST contracts. Restaurant output uses an allowlist excluding descriptions. JSON escapes HTML metacharacters. Treat all returned strings as data and use text rendering in future clients.

Search and menu apply every dish predicate to the same candidate. The policy module intersects diets by strictness, unions canonical allergen exclusions and takes the lower cap. Cart restrictions persist as JSONB. Profile restrictions are reapplied live. A quote checks every resulting item, restaurant, city and total before writing. Removal and clearing remain available to repair invalid carts. ETA uses a 6,371 km Earth radius and the travel and prep rules in README.

Commerce transactions lock the profile row first, matching profile updates. Shared catalogue table locks let shoppers run concurrently while excluding imports during validation. This favors consistency over import throughput. Edits and previews advance cart version and remove unused challenges. Checkout recomputes the snapshot under lock and compares its SHA-256 fingerprint, total, owner and all three versions. The commerce confirmation table stores only challenge digests. Consuming stage one above ₹2,000 only issues a fresh stage two. Final consumption, immutable order, first event and cart reset commit together. A caller still controls whether it submits a challenge. The chat agent gates both submissions on separate user turns.

Tracking and cancellation lock the owned order and reconstruct elapsed 30-second steps from createdAt through ACCEPTED, PREPARING, OUT_FOR_DELIVERY and DELIVERED. Missed events use their scheduled timestamps. Late cancellation commits catch-up before returning conflict. CANCELLED and DELIVERED are terminal. This catch-up logic survives restarts. The simulator clock is independent of estimated delivery time.

## MCP trust boundary

MCP client → POST /mcp → exact Host and optional Origin checks → PostgreSQL IP limit (240/minute) → bearer session → bounded JSON → request-local SDK Server → commerce(db, userId) → PostgreSQL.

The [official TypeScript SDK v1 server guide](https://github.com/modelcontextprotocol/typescript-sdk/blob/v1.x/docs/server.md) and [transport specification](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) informed the implementation. Version 1.32.3 uses StreamableHTTPServerTransport in JSON response mode. Each request gets a new server and transport, closed with the response. No session ID, server-initiated stream or resumable connection is needed. Each request pays setup and session lookup costs. Static tool definitions contain no principal. The existing session digest identifies the shopper even across independent clients. MCP never falls back to cookies.

Zod generates discovery schemas. The adapter validates arguments and serialized results, including ISO dates, before returning structuredContent and readable text. Output schemas allow structured errors because the SDK client validates them too. Unexpected failures return generic guidance. Tool arguments cannot specify ownership. Add infers the restaurant from the locked quote and checks any supplied ID. REST still requires that ID. Catalogue descriptions stay outside the shared projection. Clients must treat all returned text as data and keep credentials and approvals private. A transport failure can occur after commit, so inspect state before retrying writes.

## M4 chat and approval boundary

Authenticated POST /api/chat → conversation claim → Gemini function selection → server policy and official SDK Client → authenticated Streamable HTTP /mcp → existing commerce transactions. The chat repository stores thread state and reads order history for personalization. The model adapter has no database or MCP credentials. A chat turn forwards the already authenticated cookie or bearer as Authorization only to the configured exact /mcp URL. Redirects are rejected and HTTP is limited to loopback. The application origin must be reachable from the server. The optional SDK GET probe and POST requests have separate IP buckets of 240 per minute. Shared server egress can still limit throughput.

Conversation belongs to one user. Its rotating revision doubles as an optimistic concurrency check. One conditional update claims a reply, consumes the previous pending approval and installs a private lock revision. A second update publishes a fresh random revision after processing. A conflicting client gets 409. Unknown users and stale revisions are indistinguishable. The last ten user turns and compact response summaries persist in PostgreSQL. Clearing the last item or placing resets meal history. Threads share their owner's existing single commerce cart. A new preview in another thread invalidates earlier challenges. After an interrupted response recover the latest revision from GET /api/conversations and inspect the cart and orders before proceeding. A database failure after an MCP write cannot roll back that write.

Gemini receives messages, compact history, city, effective restrictions and cart items. It sees up to eight ranked options on the second call. Addresses, coordinates, catalogue descriptions, challenge IDs and credentials are excluded from generated context. Users should keep private information out of free text, which is sent to Google and stored locally. The adapter uses [Gemini function calling](https://ai.google.dev/gemini-api/docs/function-calling) and [generateContent](https://ai.google.dev/api/generate-content). It retains signed model parts for the function response and forces one allowed call per step. Planner arguments are Zod validated. A detailed search returns compatible dish data in one MCP response. The server calculates remaining spend per portion, filters by restaurant, checks minimum spice and scores by rating, speed or price with a light-meal heuristic. Gemini may choose only an ID in the shortlist. No match can produce a labelled alternative without adding it. Free-form interpretation is probabilistic. Profile and cart diet, allergens and budget remain enforced by commerce.

Only a standalone explicit approval on the next revision can invoke place_order. The Gemini function set has no order placement or cancellation action. The pending MCP challenge is stored encrypted with AES-256-GCM using the random session secret and the revision as associated data. A different session must preview again. Any intervening reply discards that approval. Commerce verifies its five-minute single-use binding under lock, including profile, address, totals and cart fingerprint. Above ₹2,000 stage one returns a new challenge and a new revision. Tracking and explicit cancellation resolve an order ID from the user or the thread's most recent placement.

The turn allows seven MCP calls and two model steps with at most one retry per step for network errors, interrupted response reads or HTTP 408, 500 and 502–504. A 350 ms pause respects the parent abort signal. Quota denials are surfaced without retry. Timeouts are 40 seconds for the agent, 11 seconds for the first attempt, 23.5 seconds for its retry and 6 seconds for MCP connection setup. Each SDK tool call has 15 seconds and its underlying HTTP request has a 16-second cap, subject to the overall deadline. Commerce writes are never automatically retried. The done event carries observed attempt counts via the usage array, returned model version, HTTP status, elapsed milliseconds and token fields when supplied. Missing counters remain unknown. The offline report applies standard text pricing to measured usage including cached and thinking tokens. No cost is inferred from elapsed time.

## Phase 5 browser and live orders

React loads GET /api/conversations, /api/profile and /api/cart through the same-origin cookie session. X-Owner guards against switching accounts under an open tab. BroadcastChannel signals sign-in changes. Session storage holds only the selected thread ID per user. Writes still need Origin and X-CSRF. The server scopes every read by session and verifies the approval belongs to the current session and an unused challenge. The checkout service remains authoritative for expiry, revision and all other checks.

Conversation.transcript stores completed messages and public events separately from resettable model context. The browser reads NDJSON through a TextDecoderStream. Transient delta events carry server-authored text as MCP and model steps complete, including checked menu results. Gemini returns structured actions. The server keeps tool arguments, credentials and model internals out of the trace. The final response or structured choices and preview replace the in-progress text. Refresh recovers committed turns and checks busy threads without resubmitting requests. A disconnect between a commerce write and transcript commit may leave an incomplete chat. Inspect the cart and orders.

The most frequent non-cancelled order basket by dish ID and quantity is derived from immutable snapshots, with newest first on ties. Familiar dishes and cuisines influence compatible suggestions unless a sort was requested. A usual requires an empty cart. The agent sends IDs and quantities through authenticated add_to_cart. Its optional additional array lets the menu picker and usuals use one locked quote and atomic write for up to 25 distinct dishes. Current availability, restaurant, delivery city, restrictions and prices apply. Approval is always separate.

The production entry point schedules the next active order deadline using the existing row-locked progression and unique order/status key. It catches up missed 30-second transitions from the stored creation time after restart. Authenticated GET /api/orders/events?owner=<userId> rechecks session validity every two seconds. Each connection starts with the complete ordered snapshot and sends changes and heartbeats. React replaces snapshots by order ID, so reconnects do not append duplicate timeline entries. This approach trades database reads for straightforward recovery across instances. Large histories will need pagination, incremental transcript storage and a shared change feed.

## Phase 6 boundaries

- Dictation runs only after a foreground click. React holds the transcript locally until the user moves it into the composer and sends. Chat marks these turns with `dictated`. The agent rejects approval from a marked turn. This metadata is a UI safeguard. Authorization still depends on authenticated, revision-bound, single-use challenges. Gemini cannot select placement. Hindi and English approvals use anchored allowlists. A new turn clears the stored approval before interpretation. A refusal, ambiguous answer or failed request therefore needs a fresh preview.
- The planner receives the original language. Normalization extracts common Hindi amount, spice and exclusion patterns independently. An explicit allergy can tighten the current basket through the optional `view_cart.tighten` input even before the first line. That operation revises the cart and invalidates approvals. Ordinary view calls remain read-only. Emptying the basket resets temporary restrictions. Permanent allergies belong in the profile.
- The host starts one group on a populated single-restaurant cart. A random 256-bit invitation travels in a URL fragment, then a same-origin JSON join request. Only its digest is indexed. Guests get an independent HttpOnly SameSite Strict cookie, Secure over HTTPS. A non-authorizing tag derived from the guest digest binds the tab to that cookie. Guest cookies cannot authenticate host REST, chat or MCP. Origin, CSRF, input and PostgreSQL IP limits apply. The invitation is transferable. Forward it only to trusted participants.
- Cart.members is a bounded JSON ledger (24 guests, one restaurant) containing guest credential digests, display names, private restrictions and per-dish counts. Host portions are the aggregate minus those counts. The profile row lock serializes join, edit, revocation, preview and placement. A guest action changes one unit of their own allocation. Rejection rolls back both ledger and cart. Shared commerce enforces restaurant, host rules and aggregate budget. Guest checks include personal diet, allergens and subtotal. Active guest rules are checked again at checkout. Hosts can end sharing to regain full line control. Ending access keeps the aggregate basket and removes guest allocations. Expiry blocks further access even if an idle cart still retains its ledger until cleaned on host access, mutation or replacement.
- The existing authenticated order stream emits basket version signals. Guest EventSource uses a separate projection of names, portions, subtotals, restaurant, menu and expiry. Every two seconds it checks the persisted group, refreshing on change and periodically for catalogue updates. Reconnects load current state. No host location, raw profile, order IDs, history, approval or login token is returned. Menu filtering and rejected edits can indirectly reveal limits. Checkout and clearing end sharing atomically.
- GET /api/picks uses the injected clock, Asia/Kolkata and the same browse and quote policy as checkout. A deterministic ranking combines meal-name matches, the usual basket and cuisine, rating, price and ETA. Availability follows the dataset is_open flag. The service includes remaining budget and current restaurant constraints. Selection uses ordinary cart validation and requires review. No external weather dependency.

## Evaluation boundary

The local evaluator binds an ephemeral IPv4 loopback port and supplies a separate Prisma datasource restricted to a loopback URL with an eval-prefixed schema. Each original profile goes through POST /api/eval/token. A new bearer scopes chat, which uses the production Gemini adapter and authenticated MCP transport. The observer resolves that session by digest and reads only its cart lines, challenges and orders after each turn. It never provides this data to the model. Checkpoints retain catalogue IDs and synthetic text, omitting session values, conversation IDs, order IDs, challenge digests and addresses. One process owns a label. Atomic replacement prevents a partially serialized checkpoint from becoming the next resume input.

The offline grader recomputes availability, dietary rules, price, quantity, location and ETA from the supplied JSON and city centres. It compares preview, approval sequence and persisted state. Timing spans token issuance through the last database read and excludes worker cooldown. The production planner keeps subjective reranking and substitutions on the Gemini path. For structured searches it uses the highest ranked eligible result directly. Vague requests can require clarification even when the planner proposed a search. Explicitly requested excluded ingredients block automatic substitution. The evaluator observes this behavior without granting any special production privileges.

## Phase 8A recovery and resource limits

An unqualified food request can trigger a clarification before Gemini. On a first turn with an empty cart, the server discards inferred dish and cuisine filters only for a constrained vocabulary of generic meals, exclusions and limits. Named and contextual searches retain their filters. Default lunch and dinner ranking favors savory food. When an exact search fails, broad suggestions keep safety filters and require a new user choice. Identical empty searches are skipped. Retries surround provider reads only. A lost mutation response still requires a state check.

Owner and guest SSE share a process limit of 200 connections and five per account or guest key. Close releases the slot. Slow consumers with undrained output disconnect on the next poll. Each replica has its own limits. Database session and invitation checks remain authoritative. Shutdown stops scheduling and accepting requests, allows ten seconds for HTTP drain, then closes remaining sockets. An in-flight model turn can outlast that window. Inspect the cart or orders before resending after an interruption.

## Phase 8B ingress

The single image serves the built UI, REST, Gemini chat and MCP. The server creates its chat MCP client against APP_ORIGIN. DNS, TLS and routing from inside the container must therefore reach the same public /mcp host without a hosting login. Preserve Authorization, Host and streaming responses. Set APP_ORIGIN without a trailing slash. Verify the trusted proxy chain before enabling forwarded address handling. Keep PostgreSQL outside the replaceable container. See [operations and open gates](docs/phase8b.md).

## Idle lifecycle scheduling

At 9fcd9c8 the simulator scans unfinished rows once on startup and wakes after successful placement or cancellation commits on the same Prisma client. One unreferenced timer targets the nearest 30-second stage boundary. Commits during a scan trigger a fresh scan. Transient failures back off to one minute. Tracking locks each order and derives all missed events from its original creation time. No simulator timer remains after the final terminal state. Run one replica. Out-of-process writes do not notify this scheduler.

Connected SSE clients still check session validity and refresh cart and order state every two seconds. Reconnect reads persisted history. Long histories increase per-stream memory and database cost. Keep a small shared Prisma pool and close unused streams. Use /ready at deployment and /health for process diagnostics. Do not schedule synthetic traffic to prevent sleep.

## Production session and order recovery

The React shell waits for session initialization before rendering sign-in. Transport errors offer retry. A rejected session returns to sign-in. The service runs one Docker replica in Singapore alongside a separate Neon project. Runtime Prisma defaults on Neon are four connections, 15 seconds to connect and 15 seconds for a pool slot. Explicit URL settings take precedence.

For explicit repeat requests, rank non-cancelled baskets by frequency with recency breaking ties, or by recency alone for last-order requests. Compare complete baskets with current menu availability, prices, city and restrictions. The authenticated MCP cart operation checks the chosen lines again atomically. A fresh preview must be approved, including the second gate above ₹2,000. No prior approval is inherited.

The commerce write transaction waits up to three seconds for acquisition and allows ten seconds for execution. Model and HTTP calls stay outside it. Failed mutations are never automatically replayed. Correlate failures with the server-generated request ID, operation, elapsed milliseconds and category. Do not log request bodies, raw exception details or authorization headers.
