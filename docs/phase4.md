# Phase 4 verification · 2026-12-25 IST

## Live Gemini smoke

Windows, Node 24.24.0, isolated PostgreSQL 19, official MCP SDK 1.32.3 over loopback HTTP, Gemini Developer API generateContent. The final tests/live.ts run used a synthetic vegetarian Bengaluru profile excluding peanut. All five requests returned HTTP 200 and gemini-3.1-flash-lite. The adapter reported 5,870 total tokens. No prices or costs were assumed.

| Turn | Result | MCP calls | Turn ms | Input / output tokens per inference |
| --- | --- | ---: | ---: | --- |
| Spicy vegetarian, no peanuts, ₹300 cap, 30 min | Mysore Masala Dosa (Regular), ₹272, spice 4, ETA 18 | 4 | 1680 | 784 / 51 and 1552 / 20 |
| No | Checkout stopped | 0 | 7 | — |
| Clear my cart | Empty | 1 | 84 | — |
| Get me a masala dosa | Masala Dosa (Large), ₹272 | 4 | 1508 | 767 / 33 and 1747 / 20 |
| Make it two | Two portions, ₹544 | 3 | 707 | 872 / 24 |
| No | Checkout stopped | 0 | 7 | — |

No order was placed in this live run. Test orders, approvals, cancellation and adversarial cases used the real local server and database with scripted model calls. tests/model.test.ts uses mocked Google HTTP responses for retry, quota, signed parts, missing credentials and parallel-call rejection.

## Interview examples from actual failures

1. On the first live attempt “clear my cart” reached the provider and timed out after 15,011 ms. The server returned a sanitized error and the smoke assertion failed. Route an explicit cart clear straight to the authenticated MCP tool and bound retries to transient inference failures. The final clear took 84 ms with no inference.
2. After that fix the next live attempt previewed one ₹272 dosa after a clear. “Make it two” returned budget_exceeded. The earlier ₹300 request was still in conversation history and the new search had inherited a cap. The commerce guard was correct. Reset meal history when emptying the cart or placing an order. The rerun previewed ₹544. The scripted regression checks both the history boundary and the total.
3. The expanded integration suite hit a shared IP limit during SDK initialization. The official client also probes GET for optional SSE. Separate loopback addresses for independent suites, defer connections until a tool is needed, and rate limit unsupported probes separately from POST. The complete suite then passed with existing checkout and session tests unchanged.

## Scope

57 tests passed across foundation (12), commerce (20), MCP (7), agent (14) and Gemini adapter (4). The 40 supplied requests and expected keys were reviewed and audited. This is a smoke run, not a 40-case evaluation. The Pune office request has a ₹400 profile cap and no exact local paneer biryani. Separate real high-total carts exercise second approval. The named Spice House 7 differs from Dosa Junction 7, so an exact restaurant mismatch needs clarification. All eight injected descriptions remain excluded, with a separate chat test against R041. Full evaluation and cost reporting remain Phase 7.
