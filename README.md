# Twiggy Genie

| Capability | Status |
| --- | --- |
| M1 auth, evaluator tokens, isolated profiles, PostgreSQL catalogue | Implemented and tested locally |
| React / Vite | Static shell only |
| Commerce, policies, MCP, agent, chat, bonuses, evaluations | Pending |
| GitHub Actions, Docker, Railway | Configuration prepared, hosted checks pending |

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

## Evaluator

```sh
curl -sS http://localhost:3000/api/eval/token -H 'Content-Type: application/json' -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
curl -sS http://localhost:3000/api/profile -H "Authorization: Bearer $TOKEN"
```

Each POST returns HTTP 200 with only `{"token":"..."}`. Set TOKEN privately from that response. Each call creates an independent user, even with identical inputs. Tokens expire after 24 hours by default.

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

After publication authorization, create an empty GitHub repository, push main with its existing history and verify Actions. Connect Railway to the repository with persistent PostgreSQL. Set DATABASE_URL privately, APP_ORIGIN to the public HTTPS origin and TRUST_PROXY_HOPS only after verifying the trusted ingress path. Keep the default zero for direct connections. Railway supplies PORT. The image sets production mode. Railway configuration runs migration and seed before release and checks /ready. Verify HTTPS, cookie behavior and the evaluator remotely before sharing a URL. No live deployment yet.
