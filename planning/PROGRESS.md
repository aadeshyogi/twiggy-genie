# Progress

2026-12-25 local. Planning complete. Codex reviewed five screenshots, extracted original ZIP, audited JSON/CSV and intents, chose stack and wrote plan. Human review pending. python planning/audit.py passed IDs, normalized CSV comparisons, relationships and intent structure. Local git initialized. No app, remote, live tests, eval scores or deployment yet. Five-day history gap documented in PLAN.md.

Next P1. P1-P8 pending. Append phase, prior HEAD, changed scope, actual tests/results, evidence, AI assistance, unresolved issues and next gate here.

## 2026-12-25 IST · Phase 1 local gate passed

Prior HEAD 611a7c7. Commits 60da790 (workspace, schema and seed), f233cea (sessions, profiles, limits and integration tests), 703e74a (CI and release configuration). Documentation commit follows. Record its HEAD at the start of Phase 2.

Codex ran the following on Windows using Node 24.24.0 and an isolated loopback PostgreSQL 19 server from @embedded-postgres/windows-x64@19.0.0-beta.20. CI targets PostgreSQL 17. No production data or hosted services were used.

- npm ci and npm run generate passed. npm audit initially flagged Prisma tooling dependencies. Patched overrides for effect and deepmerge-ts brought the audit to zero vulnerabilities. npm warned about deprecated ESLint 9.
- npm run audit:data passed CSV/JSON, ID, relationship and 40 intent checks. 120 restaurants, 111 open, 3000 dishes, eight flagged descriptions. No evaluator score.
- npm run migrate applied both migrations on empty twiggy_test. Repeating found no pending migrations. Prisma migrate diff found no schema difference. npm run seed twice succeeded.
- npm run lint, npm run typecheck, npm test and npm run build passed after clean install. Vitest passed 12/12 in tests/foundation.test.ts including every seeded field, replay preserving user state, snapshot protection, session expiry, CSRF, logout, rate limiting and two-user isolation.
- Local production-mode Node HTTP smoke returned 200 for /, /health, /ready, POST /api/eval/token and bearer GET /api/profile. This was loopback HTTP with an HTTPS origin configured, not a TLS test. Local test servers stopped.
- Evidence and reproduction are in tests/foundation.test.ts, planning/audit.py, README.md and .github/workflows/ci.yml. AI log in docs/AI_USAGE.md. Human review pending.

No Git remote, GitHub CLI, Railway CLI, Docker executable or provider credentials detected in the checked environment. Public repository creation and deployment await authorized access and publication approval. Docker image, hosted Actions, Railway and provider access unverified. Five-day history issue remains. Next gate is Phase 2 commerce and guardrails. No Phase 2 behavior implemented.

## 2026-12-25 IST · Phase 2 local gate passed

Previous HEAD 9112c17, clean main. Implementation 7cca0ac, HTTP tests and smoke 2e9c366. Documentation commit follows. Record that HEAD when starting Phase 3.

- Added shared commerce contracts, server policy, PostgreSQL cart restrictions and confirmation fingerprints, authenticated search/menu/cart/checkout and restart-safe tracking/cancellation. Original dataset and foundation tests unchanged.
- Node 24.24.0, isolated PostgreSQL 19 on loopback. npm run generate passed. npm run migrate applied 20261225002400_checkout on the Phase 1 database. Repeat found no pending migrations. Prisma migrate diff reported no difference. npm run seed twice passed.
- npm run audit:data passed 120 restaurants, 3,000 dishes, eight flagged descriptions and 40 intent structure checks. npm run lint, npm run typecheck, npm test and npm run build passed. Vitest 32/32 across tests/foundation.test.ts (12) and tests/commerce.test.ts (20). Includes actual ₹2,000/₹2,001 carts, concurrent writes and checkout, all eight injections, policy combinations, isolation, replay and clock-driven events.
- node tests/smoke.ts passed against production-mode loopback HTTP. Confirmed health, readiness, shell, bearer profile, cart, preview, rejection after prep, price, allergen and opening changes, placement, server restart, tracking and cancellation. Test catalogue edits restored and local servers stopped. No TLS or hosted verification.
- Codex authored and ran local checks. Human review pending. Next gate M3 authenticated MCP transport and real SDK tests. No agent consent UI, live model, evaluation score or deployment yet. Prior publication, hosting and five-day history risks remain.

## Phase 3
Previous HEAD a4039ab43d542a40deabaea84e4bda5bb0a2f69b, clean main.

2026-12-25 IST · M3 local gate passed. Implementation 7128084, tests and evidence a483eb4. Documentation commit follows. Record final HEAD at Phase 4 start.

- Authenticated stateless Streamable HTTP at /mcp using official SDK 1.32.3. Eight required tools and four cart edits. Shared sessions, schemas, PostgreSQL commerce checks and checkout. No database changes.
- Windows Node 24.24.0 and isolated loopback PostgreSQL 19. npm run audit:data passed for 120 restaurants, 3,000 dishes, eight flagged descriptions and 40 intent structures. npm run generate, migrate (three migrations present, none pending), seed twice, lint, typecheck, npm test and npm run build passed.
- Vitest 39/39 across foundation (12), commerce (20) and MCP (7). Real SDK initialization, discovery, schemas, all tools, edits, ownership, invalid/revoked/expired credentials, limits, injections, policy traps, stale and expired challenges, second approval, replay and concurrent placement. Fixed a structured tool error rejected by SDK validation after discovery.
- node tests/smoke.ts passed production-mode REST restart and catalogue checks. node tests/inspector.ts passed independent Inspector CLI 2.20.0 discovery and separate add and view connections. Sanitized output in docs/mcp-inspector.json. Reproduction in README. Local processes stopped.
- Codex authored and verified changes locally. Human review pending. No authorized hosted target or remote. Hosted HTTPS, ingress, CI and Docker remain unverified. Prior publication and timing risks remain. Ready for Phase 4 agent work with separate consent turns. No AI agent or live model evaluation in this phase.

## 2026-12-25 IST · Phase 4 local gate passed

Previous HEAD d53d685c3ffb7713eb710a8aa12180f6558db2b7. The existing blank GEMINI_API_KEY entry in .env.example was retained. Implementation e86bafc, transport hardening and tests 5bf54c1. Record the following documentation commit as the starting HEAD for Phase 5.

- Codex reviewed the prior phases and all 40 intents. Added server-only Gemini function calling, authenticated SDK HTTP tools, thread storage, revision-bound encrypted approvals, NDJSON and JSON events, measured usage and timing. No frontend changes. Human review pending.
- Windows Node 24.24.0 and loopback PostgreSQL 19. npm run generate, audit:data, migrate, seed twice, lint, typecheck, test and build passed. Four migrations applied, none pending on repeat. Prisma diff clean. Dataset audit covered 120 restaurants, 3,000 dishes, eight flagged descriptions and 40 intent structures.
- Vitest 57/57, including the previous 39 unchanged, 14 real agent-to-MCP HTTP integration tests with a scripted model and four mocked adapter tests. node tests/smoke.ts passed REST checkout, restart, tracking and cancellation. node tests/inspector.ts passed 12-tool discovery, add and view.
- node --env-file=.env tests/live.ts passed six turns, five real Gemini calls and 12 MCP calls. See docs/phase4.md for failures, fixes and measured usage. No live placement, full evaluation score, cost estimate or hosted validation. Local test servers stopped.
- Ready for Phase 5 chat UI and order updates. One meal item or edit per turn, shared user cart, model interpretation and provider quota remain constraints. Hosting, publication, CI, Docker and history timing risks from earlier phases remain open.

## Phase 5 · 2026-12-25 IST

Previous HEAD 22e1de0a45fbe435196705eb5a0ec2fb7a887210. Backend 56e8f42 and React UI plus Playwright 931974d. Record the following documentation commit as the next starting HEAD.

- Delivered onboarding, preferences, responsive chat, persistent recovery, live cart, multi-selection, staged checkout, order history and cancellation. G1 streams public server-authored results, G2 uses real order snapshots and MCP, G3 pushes authenticated simulator snapshots.
- npm run generate, audit:data, migrate, seed, lint, typecheck, build and npm test passed. 59/59 Vitest and two Playwright scenarios passed. REST, Inspector, live Gemini CLI and live browser checks passed. See [commands, limits and screenshots](../docs/phase5.md).
- Ready for Phase 6. No Phase 6 bonuses implemented. Free-text planning selects one dish per step. Hosting, physical devices, scale and publication remain outstanding. Human review pending.

## Phase 6 · 2026-12-25 IST

- Previous HEAD `5885e64`. Added English/Hindi speech controls, Hinglish planning and consent enforcement, shared carts with guest-only SSE and IST meal picks. Time of day satisfies the context option without weather.
- PostgreSQL migration and repeat, two seeds, generation, dataset audit, lint, type checking, build, 74/74 Vitest tests, three Chrome Playwright flows, REST restart smoke, Inspector and live Gemini English and Hinglish passed locally. [Evidence, commands, failure fixes and limitations](../docs/phase6.md).
- Speech was mocked. Physical microphone, audible playback, real phones, hosted proxy behavior, scale and human review remain unverified. Ready for Phase 7 evaluation. No score calculated.

## 2026-12-25 IST · Phase 7 local evaluation

Previous HEAD 1d199e211b60822bee52c5286eff6d7d041380d4. Git initially reported docs/phase6.md modified with an LF conversion warning, despite no textual diff. HEAD, index, raw and filtered working file all matched blob fb1cfb97beab016fefc5652a042e81895b12ae59. Refresh alone did not clear the entry. Re-indexing the identical file did, with no staged changes and no file rewrite.

6dfcfd7 added the runner. 3664ecb preserved the baseline and offline grader. 67fad95 addressed vague searches, lossy allergy requests and unnecessary model reranking. Both runs scored all 40 unmodified IDs through fresh evaluator sessions. Baseline 27/40, targeted 7/7 separately, final 32/40, zero observed violations in both full runs. Timeouts and HTTP 429 remain in evidence. The final grader also checks displayed choices, approval proofs and quotes. Regrading did not change baseline scores. See [report](../docs/phase7.md) and [reproduction](../README.md#phase-7-reproducibility).

Passed npm run audit:data, generate, migrate twice, seed twice, lint, typecheck, build, npm test (91/91), npm run test:adversarial (64/64 overlapping), REST smoke, MCP Inspector (12 tools), Playwright standard, bonus and live, and English and Hinglish Gemini smoke. Two local PostgreSQL clusters were stopped after verification. No publishing or submission. Phase 8 may begin after review. Carry forward #28 excess filtering, Gemini latency and quota, four missing catalogue matches, two inconsistent intents and the previously recorded timing risks. Actual billing is unknown. Human review pending.

## Phase 8A · 25 December 2026 IST

Previous HEAD df932866cbf7cd4f4b96c896c54d9af228339b75. 04a993a improved generic search and Gemini recovery, cba9da5 bounded SSE and HTTP drain, 0e869a4 isolated nested suites and corrected unused model fixtures. [Release checklist, initial failures and follow-up](../docs/release-audit.md).

Passed npm ci, generate, audit:data, migrate twice, seed twice, lint, typecheck, npm test (94/94), test:adversarial (64/64 overlapping), build, REST smoke, Inspector, test:browser, test:bonus, test:browser:live, English and Hinglish Gemini smoke and local production probes. npm audit returned zero advisories. Both loopback clusters stopped. Focused8a completed 2/8 and release8a 34/40 with zero observed violations. Prior reports and grading unchanged. No hosted work. Next gate is authorized Phase 8B, including Docker, CI, HTTPS, real devices, provider capacity and eligibility review. Human review pending.

## Phase 8B · 25 December 2026 · incomplete

Previous HEAD 1da0528dc813015e0247c18d793fdc9844403e49. Reviewed history and screenshots, created public aadeshyogi/twiggy-genie and ran git push -u origin main. Anonymous GitHub GET and main SHA verified. Actions 51766298846 passed including npm test and docker build. Documentation only. [Evidence and recovery](../docs/phase8b.md). Next verify free workspace access and quota, deploy only without charges, then run public smoke and external Inspector. No submission. Human review and five-date eligibility unresolved.

### Phase 8B continued from 8ccd7d9

Pushed 9fcd9c8. Actions 51768784535 passed. Local npm run generate, audit:data, migrate, seed twice, lint, typecheck, npm test (96 passed), test:adversarial (64 overlapping) and build passed. [Free account and quota evidence](../docs/phase8b.md). Neon Free project created. Next verify Railway eligibility, connect private variables, run migrations and seed, check hosted UI, external MCP, persistence and cold starts. Incomplete.

## Phase 8B hosted follow-up

Continued from 4e6e780. Published 1396d33 with refresh initialization, multilingual reorder support, sanitized diagnostics and independent hosted MCP tests. Follow-up checks cover eligible historical baskets after preference changes. See [evidence and unresolved gates](../docs/phase8b.md). Phase 8B remains open. No competition submission or authorship declaration.

## Phase 8B closure · 26 December 2026

Starting HEAD fe44955 matched public main, CI and Railway. Added c9d5299 for one-hop attribution and separate API and MCP counters. Node 24.24.0, fresh local PostgreSQL schema, migration, seed, audit:data, lint, build including typecheck, 99/99 tests and 66/66 overlapping adversarial cases passed. Updated hosted SDK instructions, scheduling, timeout and [release evidence](../docs/release-audit.md). Prior live result remains 34/40 with zero observed violations. Owner confirmed cold-start behavior, free-tier configuration and physical voice input and output. Production counter correlation blocked by database DNS. Five-date requirement unmet and January 31 availability uncertain. Ready for Phase 8C review with those caveats. Phase 8C has not started.

## Phase 8C · 26 December 2026 IST

From 37e9ab6, 9e54864 added the [rubric audit](../docs/final-rubric-audit.md), [demo](../docs/demo.md), [submission materials](../SUBMISSION.md) and revised README and architecture. Documentation only. Private preparation stays in ignored local storage.

- npm run audit:data passed. Ran node ../../eval/report.mjs release8a on an isolated copy. Parsed scores matched the original including 34/40 and zero observed violations. No paid calls or fresh live evaluation. The 99/99 and overlapping 66/66 results are Phase 8B evidence.
- Checked relative links and anchors, required paths, Railway host consistency, staged whitespace and three lines (355 characters with LF). Pre-commit scan across 255 historical blobs flagged only the environment template, disposable CI configuration and generated browser test password. No apparent credential found. Pattern matching is limited.
- Public GitHub metadata confirmed December 25 creation. Five dates unmet, production proxy correlation unresolved, six misses retained and service through January 31 uncertain. Owner handles eligibility, review, declaration and locked submission. Check [Actions](https://github.com/aadeshyogi/twiggy-genie/actions) for the pushed revision.
