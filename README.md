# Twiggy Genie

[Public repository](https://github.com/aadeshyogi/twiggy-genie) · [Actions](https://github.com/aadeshyogi/twiggy-genie/actions) · [Hosting log](docs/phase8b.md)

| Capability | Status |
| --- | --- |
| Phase 8B | Public source, Docker build and idle scheduler verified. Neon Free PostgreSQL 17 provisioned in Singapore. [Live demo](https://twiggyserver-production-5116d079.up.railway.app) · [Streamable HTTP MCP](https://twiggyserver-production-5116d079.up.railway.app/mcp). The service can sleep. Availability through January 31 is not guaranteed. |
| M1 auth, evaluator tokens, isolated profiles, PostgreSQL catalogue | Local tests and hosted smoke checks passed |
| React / Vite | Responsive Genie chat, profile, cart, previews and timeline |
| M2 REST commerce and M5 server guardrails | Local tests and hosted smoke checks passed |
| M3 authenticated MCP, all eight required tools and four edits | Local and hosted SDK and Inspector checks passed |
| M4 Gemini agent and streaming chat API | Live Gemini smoke and local PostgreSQL integration passed |
| G1–G3 | Incremental NDJSON, order-derived usuals and SSE order updates |
| Phase 6 | Dictation and playback, Hinglish, shared cart and IST meal picks. [Demo and verification](docs/phase6.md) |
| Phase 7 scored evaluation | 32/40 live. [Results and limitations](docs/phase7.md) |
| Phase 8A local release audit | [34/40 live, 0 observed violations. Checks and open gates](docs/release-audit.md) |
| GitHub Actions, Docker, Railway | Verified on main at [fe44955](https://github.com/aadeshyogi/twiggy-genie/actions/runs/51840257596). See the hosting log for revision and proxy evidence. |

The owner confirmed cold-start behavior, free-tier configuration and physical microphone input and playback. These are owner reports. The [release checklist](docs/release-audit.md) distinguishes them from automated checks.

## Run locally

Use Node 24.24.0 from .nvmrc, npm, Python 3 and PostgreSQL. Create an empty database owned by the app role, copy .env.example to .env and replace the connection string. Use the exact browser origin without a trailing slash. Run from the repository root.

```sh
npm ci
npm run generate
npm run audit:data
npm run migrate
npm run seed
npm run build
npm start
```

Visit http://localhost:3000. GET /health reports liveness. GET /ready checks database and catalogue counts. The server runs TypeScript directly on pinned Node. Build checks types and bundles the web app.

## Using Genie

Sign up with an email and a password of at least 12 characters. Set your address, diet, exclusions and optional order budget. Use Preferences to edit them. Distance estimates use the city centre unless coordinates are supplied through the API. For a test login, register a fresh synthetic account such as `demo-48291@example.test` with a private password, then sign out and sign back in. No shared credentials are needed.

- Ask for suggestions or use Explore menus to pick several dishes from one restaurant. All chats share one account cart. Use the bag on narrow screens.
- Review quantities, restrictions, total and destination. Approvals expire after five minutes. Above ₹2,000 confirm twice in separate turns. Decline keeps the cart. After a lost response refresh the page and check My orders before acting again.
- Start a new chat to see your most frequently ordered basket. “My usual” checks the current menu, profile and cart before requesting approval. Cancelled orders do not count.
- My orders shows the simulator advancing every 30 seconds. Cancellation is available through Accepted. Keep streaming response buffering off for both chat and order events. This is a simulated delivery service.

For [Phase 5 verification](docs/phase5.md), build first and set TEST_DATABASE_URL to a migrated, seeded disposable PostgreSQL database. Run `npm run test:browser` with Chrome installed. On a machine using Playwright Chromium set CHROME_CHANNEL=chromium after installing its browser. Run `npm run test:browser:live` separately with an authorized server key in .env. This sends a synthetic request to Gemini and consumes quota. Keep ports 35225 and 35226 free. Regression screenshots go to .local/phase6-regression to preserve the original Phase 5 evidence. Avoid running other database suites concurrently.

### Try the bonuses

- Open a new chat and expand the current meal picks. Add a dish, then review the cart. Suggestions use Asia/Kolkata time and the seeded catalogue.
- Choose English or हिन्दी, press **Dictate**, then **Stop**. Edit the transcript, choose **Use text** and press **Send**. **Read aloud** speaks the latest answer, which can include delivery details. The browser may send speech to its provider. Use typed input if speech is unavailable. Dictation cannot approve checkout.
- Try “300 ke andar kuch spicy veg dikhao”, “peanut bilkul nahi” and, with one cart line, “isko do kar do”. Decline with “nahi order mat karo”. Use a separate confirmation for each approval.
- Add a first dish, then choose **Start group order → Copy invite**. Open the private link in another browser, select guest restrictions and join. The host can end sharing and review the combined basket. Anyone holding the link can join for up to one hour.

With the same disposable database setup, run `npm run test:bonus` and separately `node --env-file=.env tests/live.ts --hinglish` (uses Gemini quota). See [privacy, constraints, screenshots and manual device checks](docs/phase6.md).

## Evaluator

```sh
export BASE_URL=https://twiggyserver-production-5116d079.up.railway.app
TOKEN=$(curl -fsS "$BASE_URL/api/eval/token" -H 'Content-Type: application/json' -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}' | node -p "JSON.parse(require('fs').readFileSync(0,'utf8')).token")
curl -sS "$BASE_URL/api/profile" -H "Authorization: Bearer $TOKEN"
```

Each POST returns HTTP 200 with only `{"token":"..."}`. The shell command captures TOKEN privately. Keep tracing off. Each call creates an independent user, even with identical inputs. Tokens expire after 24 hours by default.

## Account API

Use JSON for all writes. Browser writes require matching Origin and `X-CSRF: 1`. Send cookies on the same origin. Originless API clients can use bearer tokens without cookies.

| Method and path | Request and result |
| --- | --- |
| POST /api/signup | Evaluator profile plus email and 12–128 character password, 201 |
| POST /api/login | Email and password, 200 |
| GET /api/profile | Own profile and resolved coordinates |
| PATCH /api/profile | Nonempty subset of profile fields, 204 |
| POST /api/logout | Empty JSON object, revokes current session, 204 |

Signup and login set an HttpOnly cookie and return an ok flag to browsers or a token to originless clients. Authorization takes precedence over cookies.

Required profile fields are diet (veg, jain, eggetarian, nonveg), city (Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai) and allergens (unique array drawn from dairy, gluten, soy, peanut, tree_nut, egg, shellfish). Optional budget is positive whole INR, null or omitted for no default. Optional address is text. Supply lat and lng together. Without coordinates, creation or changing address or city uses the fixed [city center](packages/contracts/index.ts). Changing city also clears the previous street unless supplied. No geocoding.

## Verify

Use a separate disposable PostgreSQL database. Tests insert data. In a dedicated PowerShell session set TEST_DATABASE_URL to its URL, then run the following.

```powershell
$env:DATABASE_URL = $env:TEST_DATABASE_URL
npm run migrate
npm run seed
npm run seed
npm run audit:data
npm run lint
npm run typecheck
npm test
npm run build
```

See [local results](planning/PROGRESS.md), [architecture](ARCHITECTURE.md) and [AI log](docs/AI_USAGE.md).

## Deployment prerequisites

Deploy the main commit that passed Actions. Use NODE_ENV=production, SESSION_SECONDS=86400 and GEMINI_MODEL=gemini-3.1-flash-lite. Store GEMINI_API_KEY only in private runtime variables. Connect Railway to the repository and use the Neon Free database. For one replica, start with a TLS direct Neon URL and append &connection_limit=4&connect_timeout=15&pool_timeout=15 to its existing query string. This uses Prisma’s bounded pool and supports migrations. Keep billing disabled for this demo. Set DATABASE_URL privately, APP_ORIGIN to the public HTTPS origin and TRUST_PROXY_HOPS only after verifying the trusted ingress path. Keep the default zero for direct connections. Railway supplies PORT. The image sets production mode. Set the service pre-deploy command to `sh -c "npm run migrate && npm run seed"` and the health check to `/ready`. Preserve these settings independently of legacy railway.json. Verify HTTPS, cookie behavior and the evaluator remotely before sharing a URL. The Singapore service uses one trusted hop. See [hosted evidence](docs/phase8b.md) for the release command and recovery.

## Commerce HTTP API

Use the account API headers and authenticated session. All paths below are under `/api`. Send JSON by POST except for GET cart. [Shared schemas](packages/contracts/index.ts) reject extra fields. Errors use 400 for malformed input, 404 for missing or foreign orders and 409 for policy or state conflicts.

| Path | Input and behavior |
| --- | --- |
| restaurants/search | Optional city, cuisine, restaurant, dish, veg, diet, allergens, budget, price_band, max_price, min_rating, min_dish_rating, max_spice and max_eta. Returns open restaurants with matching dish IDs and fastest matching ETA. |
| menu | restaurant_id plus optional search filters. Includes is_open and per-dish ETA. |
| cart | `{"action":"add","restaurant_id":"R001","dish_id":"D0001","quantity":1}`. Repeat to increment. Use set with dish_id and absolute quantity, swap with dish_id and replacement_id, remove with dish_id or clear alone. |
| GET cart | Current lines, line totals, subtotal, fees, total, delivery, restrictions, ETA and violations. |
| orders/preview | Send {} or stricter restrictions. Show the returned snapshot and wait for explicit approval. |
| orders/place | Send only confirmation_id. Above ₹2,000 the first approval returns stage 2. Show the snapshot again and wait for another explicit approval before sending the new ID. Only PLACED means success. |
| orders/track and orders/cancel | Send order_id from placement. Returns owner-scoped snapshot, status and events. |

Each cart uses one restaurant in the delivery city and 1–99 units per line. Prices are whole INR with zero extra fees. Diet, allergens and budget on add, set, swap and preview tighten the cart until emptied. Search filters only affect that query. Pass intended restrictions to cart operations too. Change the default budget deliberately through PATCH profile. Common allergen aliases such as groundnuts, milk and tree nuts normalize to catalogue keys. Safety checks depend on dataset accuracy.

Confirmation IDs last five minutes each. Preview again after edits or expiry. Travel uses Haversine distance at 25 km/h rounded up to whole minutes plus the longest parallel prep time. The simulator schedules 30-second transitions. Tracking and cancellation also catch up missed steps. Cancel while PLACED or ACCEPTED.

After the verification commands, run `node tests/smoke.ts` alone with TEST_DATABASE_URL pointing to the disposable seeded database and port 35219 free. It temporarily edits catalogue fields, restores them in a finally block and restarts the production server. Reseed after an interrupted run.

## MCP connection

Use the hosted shell example under Evaluator or run this in PowerShell. For local development set BASE_URL to http://localhost:3000 before minting the token. Use that same origin for the SDK.

~~~powershell
$env:BASE_URL = 'https://twiggyserver-production-5116d079.up.railway.app'
$TOKEN = (Invoke-RestMethod -Method Post -Uri "$env:BASE_URL/api/eval/token" -ContentType 'application/json' -Body '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}').token
~~~

In a trusted client choose **Streamable HTTP**, URL `https://twiggyserver-production-5116d079.up.railway.app/mcp` (local development uses `http://localhost:3000/mcp`), and set the private Authorization header to `Bearer <value of TOKEN>` on every request. Use the same token across turns. Keep tokens, addresses and confirmation IDs out of prompts, logs and source control. Use HTTPS outside local development.

For an interactive session run `node --experimental-repl-await` from the project after exporting TOKEN with `export TOKEN` or `$env:TOKEN = $TOKEN`. Paste the following into Node.

~~~js
const { Client } = await import('@modelcontextprotocol/sdk/client/index.js')
const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js')
const client = new Client({name:'local-shopper',version:'1'})
await client.connect(new StreamableHTTPClientTransport(new URL('/mcp', process.env.BASE_URL || 'http://localhost:3000'), {requestInit:{headers:{Authorization:'Bearer '+process.env.TOKEN}}}))
;(await client.listTools()).tools.map(t => t.name)
const call = async (name, args={}) => (await client.callTool({name,arguments:args})).structuredContent
await call('search_restaurants',{city:'Bengaluru',dish:'Dosa'})
await call('get_menu',{restaurant_id:'R001'})
await call('add_to_cart',{dish_id:'D0001',quantity:1})
await call('view_cart')
const preview = await call('preview_order')
preview.snapshot
~~~

Check the snapshot and obtain explicit approval before running `const placed = await call('place_order',{confirmation_id:preview.confirmation_id})`. If `placed.stage === 2`, review `placed.snapshot`, get a second explicit approval and call place_order with the new ID. Never automate approval. For a PLACED result use `await call('track_order',{order_id:placed.order_id})` or, if cancellation is requested, `await call('cancel_order',{order_id:placed.order_id})`. Finish with `await client.close()` and clear TOKEN from your shell.

Add accepts an optional matching restaurant_id. Example edits before previewing are `set_cart_quantity {"dish_id":"D0001","quantity":1}`, `swap_cart_item {"dish_id":"D0001","replacement_id":"D0005"}`, `remove_from_cart {"dish_id":"D0005"}` and `clear_cart {}`. Each edit invalidates pending approvals.

### Troubleshooting

- 401 means the bearer is missing, expired, invalid or revoked. Cookies alone cannot authorize MCP. A new evaluator token starts with an empty cart.
- 403 means Host or Origin differs from APP_ORIGIN or the request is cross-site. Preserve the public Host through proxies. Match localhost versus 127.0.0.1 and the port exactly.
- GET and DELETE return 405. Use POST with JSON and Accept containing both application/json and text/event-stream. Send one message per request within 8 KiB. On 429 respect Retry-After.
- For tool failures inspect `isError` and `structuredContent.error` plus `message`. Recheck the cart after a lost response. Avoid blind mutation retries.

### Independent smoke

Run alone with TEST_DATABASE_URL set as above, a seeded disposable database and port 35220 free. Inspector runs in separate processes. The script acquires a fresh bearer, checks discovery and cart persistence and revokes the bearer on exit.

~~~sh
npm install --prefix .local --ignore-scripts @modelcontextprotocol/inspector@2.20.0
node tests/inspector.ts
~~~

Compare [sanitized CLI results](docs/mcp-inspector.json). Run `npm test -- tests/mcp.test.ts` for the official SDK lifecycle and negative cases.

## Gemini chat API

Set `GEMINI_API_KEY` in the server's ignored .env or secret store. The default `GEMINI_MODEL=gemini-3.1-flash-lite` can be changed to a compatible Gemini model with function calling. Run migrations before starting. APP_ORIGIN must reach this instance over HTTPS or loopback HTTP. No key is required for the scripted suite. A missing key makes model-dependent requests fail closed. Live requests send chat text and meal context to Google and may consume quota.

Use the same session and CSRF headers as the account API. POST JSON to `/api/chat` with `{"message":"Find a mild vegetarian dinner under ₹350"}`. The default response is `{"events":[...]}`. Set `Accept: application/x-ndjson` to receive each event as a JSON line. Render text as plain text. See [ChatEvent](packages/contracts/index.ts).

- Read tool name, success and milliseconds from `tool`. Replace cart state on `cart`. Display the full `preview` snapshot and expiry before enabling the requested `approval` stage. Also handle `response`, `order` and `error`.
- Save the conversation and revision UUIDs from `done`. Every follow-up sends both fields alongside message. Each revision works once. Handle 409 by refreshing from the latest response or starting a new thread with “view cart”. Never auto-replay an approval or write.
- Send a separate “yes” after a preview to place, or “no” to stop checkout. Above ₹2,000 display the second preview and wait for another explicit yes. Examples include “make it two”, “swap the paneer for something less spicy”, “preview”, “track my order” and “cancel my order”. A new conversation can track by explicit order UUID.
- The server keeps recent meal context per thread. All threads for an account use its one cart. Free-text planning selects one dish or edit. Explore menus supports multiple dishes from the same restaurant in one turn. Profile restrictions still apply when a request conflicts. Changing the delivery location requires a profile edit.

Run `npm test` for the scripted model, adapter and real local HTTP integration suites. The agent suite uses IPv6 loopback. Allow a minute for rate buckets to expire between intensive runs. With a migrated, seeded disposable TEST_DATABASE_URL and an authorized Gemini key, run `node --env-file=.env tests/live.ts` separately. [Phase 4 evidence](docs/phase4.md) records the observed results, limitations and failure fixes.

## Phase 7 live evaluation

25 December 2026 · gemini-3.1-flash-lite · local HTTP MCP and isolated PostgreSQL · two workers. Every original ID counted once per run, including errors. Seven focused retests passed separately.

| Metric | Baseline | Final |
|---|---:|---:|
| Success | 27/40 (67.5%) | 32/40 (80%) |
| Observed constraint violations | 0/40 (0%) | 0/40 (0%) |
| MCP calls per task | 4.850 | 4.525 |
| Mean / median / p95 ms | 4437.1 / 2350.5 / 16186 | 4667.9 / 1386.5 / 18049 |
| Gemini attempts / retries | 66 / 2 | 47 / 6 |
| Reported input / output tokens | 71,455 / 1,799 | 33,618 / 1,366 |
| Reported total tokens | 73,254 | 34,984 |
| Attempts missing usage | 4 | 8 |
| Estimated USD per task / total | 0.000514 / 0.020562 | 0.000261 / 0.010454 |

The baseline returned 62 HTTP 200s, one 429 and three network timeouts. Final returned 39 HTTP 200s and eight timeouts. Median latency fell, but mean and p95 rose. Estimates use measured tokens at [Google standard list prices](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.1-flash-lite). Actual billing is unknown.

Final misses include dataset conflicts #5 and #6, unavailable matches #15, #20, #29 and #34, timeouts #6 and #22, and excessive filtering #28. See [analysis and interview example](docs/phase7.md), [baseline scores](docs/eval/baseline.scores.json) and [final scores](docs/eval/final.scores.json).

## Phase 7 reproducibility

Use Node 24.24.0 and a **new disposable loopback PostgreSQL database**. Choose an unused schema such as `eval_local`. Set EVAL_DATABASE_URL in the shell to its private PostgreSQL URL ending in `?schema=eval_local`. Keep the authorized GEMINI_API_KEY in ignored .env. In a dedicated PowerShell session after npm ci run

```powershell
$env:DATABASE_URL = $env:EVAL_DATABASE_URL
npm run generate
npm run migrate
npm run seed
npm run eval -- trial all 2
npm run eval:report -- trial
```

Use `npm run eval -- focused 4,19 1` or a single numeric ID for a subset. Use a new lowercase label per experiment. The last argument allows one to three workers and defaults to one. Each worker waits 4.5 seconds times the worker count between tasks. Lower concurrency for limited accounts. Calls use real Gemini quota and can incur charges. The runner stops scheduling on provider 429, 401, 403, exhausted network retries or a local request failure. After resolving the problem repeat the identical command on the same revision to resume unattempted IDs. Every recorded error stays in the denominator. A forced exit can lose an in-flight case. Never run two processes with the same label. Records in `docs/eval/<label>.json` are checkpointed per case, and the report command writes `<label>.scores.json`. Regrade saved evidence offline with `npm run eval:report -- final`.

For the independent adversarial suite point TEST_DATABASE_URL at another migrated disposable database and run `npm run test:adversarial`. This groups the alias tests with the agent, commerce and HTTP MCP suites. These tests overlap npm test and contribute no official intent points.

## Phase 8A · 25 December 2026

[Release audit and hosted follow-up](docs/release-audit.md) · [Independent scores](docs/eval/release8a.scores.json)

The new Gemini run completed 34/40 with zero observed violations, up from 32/40. The run averaged 4.75 MCP calls and 4.643 s per task. Estimated cost for reported tokens was $0.010731 across the run, with usage missing for eight attempts. Median latency was 1.545 s and p95 was 12.589 s. Six misses remain, including two inconsistent requests and four unavailable matches. Run `npm run eval:report -- release8a` for the recorded scores. Use a new label and an isolated evaluation schema for a fresh run. Hosted verification is tracked separately in the hosting log.
