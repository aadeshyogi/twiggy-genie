# Phase 8B · 25 December 2026

## Public evidence

Starting HEAD 1da0528dc813015e0247c18d793fdc9844403e49. Pushed the original main branch to [GitHub](https://github.com/aadeshyogi/twiggy-genie). An unauthenticated HTTPS GET returned 200 and the public commits API resolved main to that SHA. The owner approved publishing the existing university email in Git metadata. At initial publication all commits shared one date. The five-date eligibility concern remains.

Reviewed 207 reachable blobs, commit messages and author/committer metadata. Pattern matches were confined to .env.example, disposable CI configuration and browser test scaffolding. Reviewed 11 tracked screenshots and evaluation artifacts. No apparent live secret found. Scanning cannot exclude every disclosure.

## Closure review · 26 December 2026

At review, local main, public GitHub HEAD, [successful Actions run](https://github.com/aadeshyogi/twiggy-genie/actions/runs/51840257596) and Railway production metadata agreed on fe4495502ae2e217f0d8ae43b018bddc00ea6f8a. Only documentation changed since the hosted lifecycle tests at 345346e. GitHub reports public creation December 25. History spans December 25 and 26, short of the five dates in the submission checklist. Preserve the genuine history.

The owner confirmed inactivity and cold-start functionality, satisfactory free-tier configuration, and physical microphone input and voice playback. These are owner reports without independent measurements. The demo may sleep or become unavailable before January 31. No paid fallback or artificial traffic is authorized.

### Proxy attribution

Railway reported one trusted hop, the public HTTPS app origin below, production mode and gemini-3.1-flash-lite. A single anonymous GET /api/profile returned 401 and the Railway HTTP record was found by request ID. Local DNS could not resolve the production database host for a read-only comparison. The actual edge address to RateBucket mapping remains unverified. No production load or forwarded-header tests were run.

The local PostgreSQL regression in tests/foundation.test.ts checks that only the nearest forwarded address counts with one trusted hop and that API and MCP counters are separate. This demonstrates application behavior given a particular forwarded chain. It cannot establish how every ingress path populates that chain. Keep zero hops for direct connections. Reassess trust if routing changes.

### Deployment and recovery

Railway reported a single replica on aadeshyogi/twiggy-genie main, pre-deploy `sh -c "npm run migrate && npm run seed"` and health check `/ready`, consistent with the Docker release and railway.json. The CLI warned about legacy config support ending January 1, 2027. Preserve these service settings independently of the legacy file for future deployments. The database is external Neon PostgreSQL 17 in Singapore. Keep its TLS URL private. Back up before schema changes. Roll back only to a compatible image or restore into a separate database before switching. Use /health for process diagnostics and /ready for catalogue connectivity. Neither checks model availability.

### Earlier local and CI baseline

[Actions 51768784535](https://github.com/aadeshyogi/twiggy-genie/actions/runs/51768784535) passed at 9fcd9c8 including Docker. That revision had 96 local tests and 64 overlapping adversarial checks. See [the closure audit](release-audit.md) for current counts.

## Singapore production evidence · 26 December 2026

[App](https://twiggyserver-production-5116d079.up.railway.app) · [Readiness](https://twiggyserver-production-5116d079.up.railway.app/ready) · [Authenticated Streamable HTTP](https://twiggyserver-production-5116d079.up.railway.app/mcp)

- [Actions 51820242940](https://github.com/aadeshyogi/twiggy-genie/actions/runs/51820242940) passed. Railway reported SUCCESS for 1396d33c4cca6e5409da08caad1c13857c09a06f. Runtime configuration reported production, one proxy hop and gemini-3.1-flash-lite.
- Owner evidence includes incognito sign-in, readiness, cart, budget denial, allergy exclusion, Hinglish, group sharing, cancellation, timeline through delivery and ₹2,720 double approval. Owner confirmed authenticated refresh and both repeat previews on 1396d33. Earlier automated browser coverage included delayed session recovery, mobile viewport, reconnect and mocked speech. Physical speech was subsequently confirmed by the owner.
- Run `node tests/hosted-inspector.ts` with the local Inspector dependency and `node tests/hosted-mcp.mjs` only for authorized live smoke checks. They create disposable data. Inspector discovered 12 object input/output schemas and added and viewed D0001 at R001 for ₹343. SDK verified the exact token response, auth rejection, search, menu, cart edits, closed restaurant, diet, allergy, budget, missing and stale approval, isolation, high-value consent, placement, tracking, cancellation and replay rejection.
- Direct HTTPS tests denied guest placement (401), guest budget and gluten conflicts (409). Two independent batches each placed three normal and two double-approved simulated orders. Reopening authenticated SSE returned the same order. Six English, Hinglish and Hindi requests selected D0001 for frequency or D0003 for recency and required fresh consent. The recommendation response arrived in nine chunks from 272 to 1106 ms. This samples one network path.
- Neon owner password replaced and Railway updated. Database access and deployment recovered. Owner confirmed replacement Gemini key, live use and revocation. No independent revocation audit. Earlier Free-tier peaks were from a different project.
- Eligible-basket follow-up passed dataset audit, migrations, double seed, lint, types, 98 Vitest cases, 66 overlapping adversarial cases, build, REST and local Inspector. The browser was reserved for the owner. [Actions 51839772946](https://github.com/aadeshyogi/twiggy-genie/actions/runs/51839772946) passed and Railway reported SUCCESS at 345346ef724df0e65c1e9432336cf05293fa8f63. The original evaluator session could still read the same profile, conversation history and order after replacement of the previous container. The SDK lifecycle and Inspector checks passed again. Six repeat previews, disconnected and reopened SSE and a seventh preview after adding a gluten exclusion passed. The latest eligible selection changed from D0003 to D0001. Recommendation output arrived in nine chunks over 12.31 seconds.
- A sample of 300 Railway HTTP records showed no 5xx or 429, two 401s and a 499. Aggregate counts cannot rule out unauthorized activity. A controlled anonymous profile request returned 401. Local DNS resolution prevented independent comparison of the edge address to the hashed rate bucket. Check the one-hop assumption again if ingress changes.

## Hosted CI

[GitHub Actions 51766298846](https://github.com/aadeshyogi/twiggy-genie/actions/runs/51766298846) passed at 1da0528. PostgreSQL 17 migrations, double seed, dataset audit, lint, typecheck, tests, build and Docker build succeeded. No container runtime or hosted database verification implied.
