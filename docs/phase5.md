# Phase 5 verification · 25 December 2026 IST

Local Windows, Node 24.24.0, isolated PostgreSQL 19, production Vite assets served by Express, Playwright with installed Chrome. Synthetic users and addresses. All orders use the local simulator.

## Browser evidence

| View | What was checked |
| --- | --- |
| [Desktop](phase5/desktop.png) | 1440 × 900, preferences saved, empty cart and prompts |
| [Preview](phase5/preview.png) | Two different dishes added together, ₹686, expiry and decline |
| [Timeline](phase5/timeline.png) | ₹3,430 after two approvals, Accepted pushed after 30 seconds |
| [Mobile](phase5/mobile.png) | 390 × 844, new chat after account switch and sign-in |
| [Cart sheet](phase5/mobile-cart.png) | Quantity controls, destination, ETA and total |
| [Live suggestions](phase5/gemini.png) | Real Gemini planning and catalogue cards |

Two Playwright scenarios passed. The provider-free run used real HTTP, MCP and PostgreSQL. It also checked cart edits, removal, clearing, a refresh between approvals, usual basket recall, offline and online transitions, cancellation, second-account isolation, session revocation and a browser clock jump for expiry. The second run sent “Suggest three vegetarian dosas under ₹400” to gemini-3.1-flash-lite. One inference returned HTTP 200 and four authenticated tools ran. Assertions checked NDJSON deltas including prices and structured choices. No live provider order placement or real delivery.

The first live attempt hit a busy local port. The next returned no exact choices. Separate test ports, plural normalization and handling suggestion counts separately from portions resolved the failures. Screenshot review led to a shorter mobile input hint and dish names in menu-generated chat turns.

## Cumulative checks

- npm run generate, audit:data, migrate and seed passed. All five migrations applied to a fresh database. Repeat migration found none pending. Reseeded 120 restaurants and 3,000 dishes. The audit covered eight flagged descriptions and 40 intent structures.
- npm run lint, typecheck and build passed. Vite reported dependency directive and annotation warnings. npm test passed 59/59 across five files, including 16 agent tests. Scripted model and mocked provider tests remain separate from live verification. Rapid reruns exhausted a minute bucket. The agent suite now isolates its disposable IPv6 test buckets.
- node tests/smoke.ts passed REST checkout, restart, tracking and cancellation. node tests/inspector.ts discovered 12 tools and matched the ₹343 cart on add and view.
- node --env-file=.env tests/live.ts passed the prior six-turn smoke. Five successful Gemini calls and one transient timeout followed by a successful inference retry. No mutation replay.

Free-text model planning still handles one distinct dish at a time. Use Explore menus or an existing usual for a multi-line basket. Browser tests used viewport emulation. Hosted proxy behavior, physical devices, long-history load and the full evaluation remain unverified.
