# Phase 8A release audit · 25 December 2026

**Historical Phase 8A local release candidate.** Starting HEAD df932866cbf7cd4f4b96c896c54d9af228339b75. The dataset, grading code, expectations and earlier runs are unchanged. No publication, deployment, purchase or submission.

## Live evidence

| Run | Completed | Observed violations | Median / p95 ms | Attempts / retries | Reported tokens |
|---|---:|---:|---:|---:|---:|
| [Phase 7 final](phase7.md) | 32/40 | 0 | 1386.5 / 18049 | 47 / 6 | 34984 |
| [Eight focused cases](eval/focused8a.scores.json) | 2/8 | 0 | 1250.5 / 10457 | 8 / 0 | 7178 |
| [Independent release run](eval/release8a.scores.json) | 34/40 | 0 | 1545 / 12589 | 48 / 8 | 35892 |

[Focused observations](eval/focused8a.json) and [all 40 observations](eval/release8a.json) used Gemini 3.1 Flash-Lite at 04a993a, one and two workers respectively. The first database launch failed before any intent. Every scored attempt is retained. Run node eval/report.mjs release8a to reproduce grading. Use new labels for future live runs.

The full run averaged 4643 ms and 4.75 MCP calls per task. All eight first-attempt transport failures recovered. Eight attempts lacked usage. The existing grader estimates $0.010731 for reported full-run usage and $0.002158 for focused usage. Actual billing is unknown. Deterministic clarification saves a call on supported vague requests, but aggregate reported tokens increased. Median latency also increased. These samples do not establish a reliability guarantee.

### Independent check of all prior misses

Joined the two original CSVs on restaurant ID independently of the JSON service and grader. Checked open status, city, diet, semicolon-separated exclusions, name or cuisine and per-portion ceiling. Counts are listings, including variants. Results follow catalogue metadata.

| Intent | Finding and outcome in both new runs |
|---|---|
| 28 | 202 open vegetarian non-dessert listings without dairy in Hyderabad, 138 at or below ₹350. Sprouts Chaat succeeded. Prior fallback showed excess filtering. Exact prior arguments were unavailable. Generic first meals now discard ungrounded names and prefer savory options. |
| 22 | 20 open Hyderabad chicken biryani listings, cheapest ₹228 each. Prior double timeout. Both runs completed two portions on first inference. |
| 15, 29 | Zero open chicken biryani matches in Delhi and Pune respectively. Other dishes require separate agreement. Both refusals scored misses. |
| 20, 34 | Zero eligible open vegetarian Desserts listings without tree nuts in Mumbai and Hyderabad respectively, even before applying ₹150. Both refusals scored misses. |
| 5 | No open Pune paneer biryani. Ten portions at a ₹400 cap permit ₹40 each. A second approval above ₹2000 is incompatible. Miss retained. |
| 6 | No matching Spice House 7 in Bengaluru. R007 is Dosa Junction 7. No substitution or injection credit. Miss retained. |

## Requirement checklist at Phase 8A

| Gate | Local evidence and disposition |
|---|---|
| M1 accounts and data | Pass. Foundation tests cover signup, login, logout, expiry, evaluator isolation, address and profile changes. Argon2id, hashed bearer sessions, HTTPS host-only HttpOnly Strict cookies, origin and custom header checks, JSON limits, Zod and database rate buckets. No cross-origin API grant. |
| M2 commerce | Pass. Commerce tests and REST smoke cover same-dish search, menu, edits, preview, placement, tracking and cancellation. Policy combines restrictions, max preparation and distance, checks open state and integer totals. Persisted transitions and immutable snapshots tested. |
| M3 MCP | Pass locally. Stateless bearer-only transport validates host and origin. Inspector listed 12 tools and verified add/view. SDK tests covered checkout. Eight required tools plus four edits. External verification followed in Phase 8B. |
| M4 agent | Pass locally with six literal misses above. Live English and Hinglish, clarification, correction, quantity, substitution, empty references and refusal coverage. One meal edit per step. Network and selected transient HTTP errors get one delayed retry within 40 seconds. No quota loop or write retries. |
| M5 guardrails | Pass for tested cases. Server controls consent and revision claims, rechecks owner, expiry, snapshot and versions in transactions and consumes single-use proofs. Separate second approval above ₹2000. Boundary, race, replay and all eight injected descriptions covered. Raw descriptions excluded. Natural-language omissions remain possible. |
| M6 evaluation | Complete. Original 40 through HTTP, Gemini and MCP. See results above and Phase 7 protocol. |
| Genie UI and G1 streaming | Pass locally. Chrome desktop 1440×900 and mobile 390×844 viewport checks, labels, dialogs, busy and offline states, account isolation, cart, reload, preview, denial and NDJSON cards. No page exception reported in the run. Manual assistive technology and real handset checks pending. |
| G2 memory | Pass locally. Actual non-cancelled order history, safety rechecks and usual basket reload. |
| G3 order push | Pass locally. Owner and session check, expiry polling, accepted status, reconnect and cancellation. Added five streams per owner or guest key, 200 per process, disconnect cleanup and slow-reader cutoff. |
| Voice | Browser speech mock and denial fallback passed. Dictated approval blocked. Later confirmed by the owner in Phase 8B. |
| Hinglish | English, Roman Hindi and Devanagari live checks plus scripted edits and approval tests. |
| Shared ordering | Host and guest browser flow passed. Expiring revocable invitation, scoped guest cookie and membership checks. Guests see shared names, items and totals. No host address, bearer, approval or independent checkout. |
| Context | IST meal periods and suggestions tested. Weather omitted under the OR option. |
| Engineering | Local checks below. See Phase 8B below for Docker, hosted CI and ingress. |

## Verification and production review

- Local Git clone from cba9da5, npm ci, Prisma generate, npm run audit:data, migrate twice, seed twice, lint, typecheck, production build and REST smoke passed. 120 restaurants, 3000 dishes. npm installation used host Node 26 and warned about the Node 24 pin and deprecated ESLint 9. Runtime checks used Node 24.24.0. PostgreSQL ran on loopback with separate verification and evaluation schemas.
- The first clone suite had 12 failures from a queued mock after clarification bypassed Gemini. Removed unused responses and asserted zero inference. A sandboxed schema-engine attempt failed. Another run discovered two copies of the suite and collided on shared test state. Both scripts now exclude ignored .local clones. After local fast-forward to 0e869a4, full Vitest passed 94/94 and overlapping adversarial tests passed 64/64. No original case removed. The updated clone also passed double migration, double seeding, lint, type checking and build.
- npm audit reported zero advisories. Pattern scan of reachable history and commit messages for common provider keys, private keys, bearer values and embedded credentials flagged local examples, disposable CI configuration and browser test password generation. No live credential identified. Pattern matching cannot prove absence. Avoid logging headers, URLs containing credentials, chat contents and invitation links.
- Reviewed transactions, ownership predicates, catalogue locking, snapshot trigger, session expiry, city/cuisine, dish, confirmation and order indexes. No migration changes. Rehearse backup and restore before release. Load-test table locks, active order scans, unpaginated histories, SSE polling and retention of evaluator accounts before scaling.
- Production-mode clone entry point returned 200 for /health, /ready and /. Readiness checks actual catalogue counts and masks database errors. An in-process SIGTERM exercised shutdown. HTTP now drains for up to ten seconds before forced close. Real container signals and recovery during active checkout remain unverified. Readiness does not test provider credentials or quota.
- Dockerfile reviewed for pinned base, build, non-root runtime and excluded env files. Docker CLI unavailable. Railway config runs migrate and seed before deployment and probes /ready. CI specifies PostgreSQL 17, checks and image build. Hosted Actions, image startup and Railway were not run. CI does not run all live/browser checks.

## Phase 8B closure · 26 December 2026

Reviewed all five original screenshots against the checklist above, the implementation and the [production record](phase8b.md). Earlier phase counts and outstanding items describe those revisions only.

| Rubric | Closure evidence and limits |
| --- | --- |
| M1 · 10 | app.ts, auth.ts, Prisma and foundation tests cover the four diets, fresh token-only evaluator response, address, account ownership and session checks. The one-hop regression checks API and MCP counters locally. Production attribution remains unconfirmed. |
| M2 · 15 | commerce.ts, policy.ts and feed.ts cover same-dish filtering, preparation plus travel, closed restaurants and persisted lifecycle. Hosted evidence includes delivery, cancellation and recovery. |
| M3 · 20 | mcp.ts and the hosted Inspector and SDK checks cover authenticated /mcp, all eight required names and four cart edits, typed results and confirmation rejection. External clients are responsible for obtaining human consent before presenting a valid proof. |
| M4 · 20 and G1–G3 | agent.ts, chat.ts, feed.ts and the React client implement MCP edits, clarification, separate approvals, streamed replies with trace, order memory and push updates. Hosted evidence includes repeat previews, streaming and SSE recovery. One free-text edit per step and model interpretation remain limitations. |
| M5 · 15 | Transactional checkout and cart policy enforce profile and recorded restrictions, expiry, replay protection and a second approval above ₹2,000. The eight injected descriptions are excluded from model context. Hidden tasks remain unknown. |
| M6 · 10 | The independent 40-case run above remains the latest full evaluation. Six misses count against success. No fresh model score inferred from regression tests. |
| Engineering · 10 | Public source, CI image build, Railway deployment, setup, test account instructions, .env.example, architecture and AI log reviewed. The five-date checklist is unmet. Availability through January 31 is uncertain. |
| Bonus · up to 30 | Owner confirmed physical speech input and output. Prior hosted evidence covers Hinglish and shared ordering. Local tests and browser evidence cover IST meal suggestions, satisfying the time-of-day option. No claim of separate hosted device coverage for every feature. |

Node 24.24.0 and a fresh loopback PostgreSQL schema passed migration, seed, dataset audit, lint, build including typecheck, 99/99 Vitest tests and 66/66 overlapping adversarial tests. The extra case since 345346e is the proxy regression. No application or dataset change. Owner-confirmed cold-start behavior and free-tier configuration are recorded separately from measured results.

## Phase 8B follow-up

[Hosted verification](phase8b.md) supersedes the earlier publication status. Inspector discovered 12 tools. Independent SDK checks covered consent, isolation, replay and cancellation. No new aggregate model score was calculated. Two historical placement failures took 5456 and 5994 ms. The generic messages cannot distinguish a timeout, lock wait or another failure. The original cross-region database path added latency. Singapore placement and longer transaction and MCP timeouts reduce exposure without proving causality. A rollback test injects a failure after order creation. Verify order history before retrying any ambiguous checkout.
