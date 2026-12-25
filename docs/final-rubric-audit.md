# Final rubric audit · 26 December 2026 IST

Compared all five original screenshots (overview, contract, core, scoring and submission) with source at `37e9ab6`, the [release checks](release-audit.md), [hosted record](phase8b.md) and saved evaluation. The private originals stay outside Git. The brief sets **100 core points plus up to 30 bonus**. No official scores or bonus weights are available. The 15 hidden MCP tasks are unknown.

**Assessment.** All six mandatory features, all three enhancements and all four bonus paths have implementation evidence. The strongest end-to-end evidence is the external checkout lifecycle. Language interpretation, live provider availability and eligibility carry the most uncertainty. An 85% sample success rate cannot be converted into rubric points.

## Evidence by category

Paths below are relative to [server](../apps/server), [web](../apps/web) and [tests](../tests). Hosted observations come from [Phase 8B](phase8b.md), including owner reports where identified. The 99 passing local tests include the 66 adversarial checks. These counts describe the closure suite.

| Category and maximum | Requirement → implementation | Verification and exposure |
|---|---|---|
| M1 · Auth and data · 10 | [Schema](../prisma/schema.prisma), [seed](../prisma/seed.ts), auth.ts and app.ts implement signup/login, Argon2id, revocation, address, four diets, allergies, default cap, owned carts and orders. Fresh evaluator identity per POST. | foundation.test.ts checks isolation, expiry, CSRF and seed repeatability. Hosted SDK verified exact token shape and cross-user denial. Owner verified login. Edge IP to production counter correlation remains unconfirmed. |
| M2 · Commerce · 15 | commerce.ts, policy.ts, feed.ts and [contracts](../packages/contracts/index.ts) cover cuisine, veg, price, rating, menu, cart edits, open state and ETA. Longest prep plus rounded-up travel at 25 km/h. PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED. | commerce.test.ts, simulator.test.ts and smoke.ts exercise time, cancellation, closed restaurants and restart. Hosted SDK tested closed denial and cancellation. Owner observed delivery. City-centre fallback and fixed speed approximate real travel. Availability uses is_open. |
| M3 · MCP · 20 | [mcp.ts](../apps/server/mcp.ts) and app.ts expose bearer-only Streamable HTTP, typed input/output and structured errors. commerce.ts rejects missing, expired, stale, foreign and consumed proofs. | mcp.test.ts, hosted-inspector.ts and hosted-mcp.mjs. External Inspector discovered 12 schemas and exercised add/view. SDK exercised lifecycle and edits. A valid challenge establishes preview state. External clients control whether they actually ask the human. |
| M4 · Agent · 20 | agent.ts, chat.ts, model.ts and selection.ts implement the same HTTP tools, focused clarification, pronouns, quantity and spice swaps. ui.tsx and main.tsx render cart and preview. A separate approval turn gates placement. | agent.test.ts, model.test.ts, live.ts and browser.ts. Hosted repeat previews and owner checkout. One free-text edit per step. Ambiguity, inferred constraints, latency and quota can change outcomes. |
| M5 · Guardrails · 15 | policy.ts combines stricter diets, unioned allergens and lower caps. commerce.ts revalidates the quote under lock. A fresh stage is required strictly above ₹2,000. Restaurant projections omit untrusted descriptions. | commerce.test.ts, adversarial.test.ts and mcp.test.ts cover eight injected descriptions, boundaries, races and replay. Hosted SDK exercised policy traps and high totals. Owner confirmed ₹2,720 flow. Dataset labels and correct extraction of temporary restrictions still matter. |
| M6 · Evaluations · 10 | [Runner](../eval/run.mjs), [grader](../eval/grade.mjs) and [report](../eval/report.mjs) replay the supplied contract across 40 original intents, above the required 25. [README metrics](../README.md#latest-full-evaluation) include calls, latency and cost. | grading.test.mjs and offline regrade of [saved scores](eval/release8a.scores.json). Live Gemini with local HTTP and database at 04a993a. No hosted aggregate or hidden-test score. Eight attempts lack usage. |
| Engineering · 10 | [Setup](../README.md), [environment](../.env.example), [design](../ARCHITECTURE.md), [AI log](AI_USAGE.md), [CI](../.github/workflows/ci.yml), Dockerfile and railway.json. | PostgreSQL CI, image build and Railway deployment recorded. Hosted persistence survived replacement. CI excludes device and live-provider tests. Single replica, polling costs and free-hosting continuity remain risks. |

## Contract and enhancements

- `POST /api/eval/token` accepts diet (veg, jain, eggetarian, nonveg), allergens, city and budget. HTTP 200 returns only `{"token":"..."}`. Use the same bearer on every `POST /mcp`. [Exact client steps](../README.md#mcp-connection).
- Required names are `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order` and `cancel_order`. Preview returns `confirmation_id`. Placement requires it. Edits add `set_cart_quantity`, `swap_cart_item`, `remove_from_cart` and `clear_cart`.
- **G1** chat.ts and main.tsx stream NDJSON progress and a readable trace. browser.ts covers rendering. Hosted chunks arrived at variable speeds. These are server-authored progress updates.
- **G2** feed.ts and agent.ts rebuild eligible usuals from non-cancelled snapshots. agent.test.ts and hosted repeat previews cover changed preferences. New accounts have no order history.
- **G3** feed.ts and main.tsx push authenticated SSE snapshots. streams.test.ts and browser.ts cover limits and UI behavior. Hosted reconnect recovered the order. Two-second database polling adds load.

## Bonus · up to 30 combined

| Live demonstration | Implementation and evidence | Limit |
|---|---|---|
| Dictate, edit, send and read aloud | voice.tsx, agent.ts, browser.ts mock and owner-confirmed physical speech | Device, permission and provider dependent. Dictation cannot approve. |
| “isko do kar do” | hindi.ts, agent.ts, agent.test.ts, live.ts and hosted Hinglish repeats | Supported phrases and probabilistic parsing have limits. |
| Invite a friend to add a dish | shared.tsx, group.ts, commerce.ts, browser.ts and hosted guest rejection checks plus owner sharing | Transferable link, one restaurant, host checkout only. |
| Expand meal picks | meals.ts, commerce.test.ts and [local browser evidence](phase6.md) | IST time satisfies the time-or-weather option. No separate hosted time-boundary proof. |

## Submission gates

GitHub reports public creation on December 25, after the displayed December 21 midnight cutoff. **Two genuine commit dates, December 25 and 26, fall short of five.** The organizer decides eligibility and any consequence. No missing technical deliverable identified. The owner must assess the personal declaration independently given the AI log. Incognito operation was owner-reported. Continued service through January 31 cannot be promised. See [submission checklist](../SUBMISSION.md) and [demo](demo.md).
