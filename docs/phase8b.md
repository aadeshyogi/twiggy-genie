# Phase 8B · 25 December 2026

## Public evidence

Starting HEAD 1da0528dc813015e0247c18d793fdc9844403e49. Pushed the original main branch to [GitHub](https://github.com/aadeshyogi/twiggy-genie). An unauthenticated HTTPS GET returned 200 and the public commits API resolved main to that SHA. The owner approved publishing the existing university email in Git metadata. All original commits share one date. The five-date eligibility concern remains.

Reviewed 207 reachable blobs, commit messages and author/committer metadata. Pattern matches were confined to .env.example, disposable CI configuration and browser test scaffolding. Reviewed 11 tracked screenshots and evaluation artifacts. No apparent live secret found. Scanning cannot exclude every disclosure.

## Hosting decision

Only a zero-charge sleeping demo is authorized. [Railway Free](https://docs.railway.com/pricing/free-plan) lists $5 per billing cycle, 512 MB RAM per service and 0.5 GB volume capacity. The separate $5 trial lasts at most 30 days. Check workspace eligibility, outbound access to Gemini and remaining credit before deployment. Expect cold starts after 5–10 minutes without outbound traffic. The simulator now stops after its last deadline. Connected SSE clients still query every two seconds. Close unused tabs. Open database connections may also delay sleep. At [published rates](https://docs.railway.com/pricing/plans), 0.5 GB aggregate average RAM alone costs $5/month before CPU, disk and egress. Service interruption is possible before 31 January 2027. Hobby starts at $5/month including $5 usage with metered overage.

Only no-card services are permitted. The [Render Free fallback](https://render.com/docs/free) would retain Neon, sleep after 15 minutes and share 750 monthly instance hours. No-card workspaces can be suspended on bandwidth exhaustion. Verify account eligibility, cold-start requests and streaming before relying on it.

## Free resource evidence

- Neon console showed Free at $0, zero projects and zero compute usage before creation. Created twiggy-genie on AWS Singapore with PostgreSQL 17. [Neon Free](https://neon.com/pricing) includes 1 GB and 100 CU-hours per project per month. The console subsequently reported 0.03 CU-hours and 0.03 GB used, leaving approximately 99.97 CU-hours and 0.97 GB before rounding or reporting delays. Migration and seed subsequently passed.
- At 0.25 CU for four active hours/day including idle tails, 38 days through January 31 would consume 38 CU-hours. Continuous use in January alone would consume 186 CU-hours. At 0.25 GB for four hours/day, Railway RAM would consume roughly $0.52 in credits over 38 days, excluding CPU and transfer. These are scenarios, not measurements. Check the actual account, trial expiration and network restrictions before connecting.
- AI Studio showed Free tier for both visible keys. Gemini 3.1 Flash Lite showed 15 RPM, 250K TPM and 500 RPD for the selected project. Dashboard peaks included 202 requests/day. Peaks do not establish remaining quota. Recheck the selected production key and [billing tier](https://ai.google.dev/gemini-api/docs/billing) before use. Never enable billing or automatic reloads.
- [Actions 51768784535](https://github.com/aadeshyogi/twiggy-genie/actions/runs/51768784535) passed at 9fcd9c8 including Docker. Local generation, dataset audit, migration, two seeds, lint, typecheck, 96 tests, 64 overlapping adversarial checks and production build passed. Scheduler tests use a fake clock and database doubles. No hosted behavior inferred.

## Deployment and recovery

Use one Docker replica. Verify the database volume, take a backup before upgrades and use the private DATABASE_URL. Configure the pre-deploy step explicitly in Railway as `sh -c "npm run migrate && npm run seed"`. The checked-in railway.json mirrors these steps for legacy readers. The dashboard warned that new services cannot opt into legacy configuration. Check both commands in deploy logs. Stop on failure. Check /health for process availability and /ready for catalogue connectivity. Test an authenticated tool call and Gemini separately. [Railway HTTP limits](https://docs.railway.com/networking/public-networking/specs-and-limits) cap active requests at 15 minutes and silent requests at five minutes. Verify incremental delivery and reconnect from persisted state.

Watch credit burn, disk, database connections, 429/5xx rates, latency and AI Studio quota daily. Keep provider billing disabled for the demo. Log status and timing only. On failure check quota and readiness, roll back to a schema-compatible image or restore a backup to a separate volume and validate before switching. Recheck an existing disposable profile and order after restart.

## Singapore production evidence · 26 December 2026

[App](https://twiggyserver-production-5116d079.up.railway.app) · [Readiness](https://twiggyserver-production-5116d079.up.railway.app/ready) · [Authenticated Streamable HTTP](https://twiggyserver-production-5116d079.up.railway.app/mcp)

- [Actions 51820242940](https://github.com/aadeshyogi/twiggy-genie/actions/runs/51820242940) passed. Railway reported SUCCESS for 1396d33c4cca6e5409da08caad1c13857c09a06f. Runtime configuration reported production, one proxy hop and gemini-3.1-flash-lite.
- Owner evidence includes incognito sign-in, readiness, cart, budget denial, allergy exclusion, Hinglish, group sharing, cancellation, timeline through delivery and ₹2,720 double approval. Owner confirmed authenticated refresh and both repeat previews on 1396d33. Earlier automated browser coverage included delayed session recovery, mobile viewport, reconnect and mocked speech. Physical speech remains unverified.
- Run `node tests/hosted-inspector.ts` with the local Inspector dependency and `node tests/hosted-mcp.mjs` only for authorized live smoke checks. They create disposable data. Inspector discovered 12 object input/output schemas and added and viewed D0001 at R001 for ₹343. SDK verified the exact token response, auth rejection, search, menu, cart edits, closed restaurant, diet, allergy, budget, missing and stale approval, isolation, high-value consent, placement, tracking, cancellation and replay rejection.
- Direct HTTPS tests denied guest placement (401), guest budget and gluten conflicts (409). Two independent batches each placed three normal and two double-approved simulated orders. Reopening authenticated SSE returned the same order. Six English, Hinglish and Hindi requests selected D0001 for frequency or D0003 for recency and required fresh consent. The recommendation response arrived in nine chunks from 272 to 1106 ms. This samples one network path.
- Neon owner password replaced and Railway updated. Database access and deployment recovered. Owner confirmed replacement Gemini key, live use and revocation. No independent revocation audit. Earlier Free-tier peaks were from a different project. Review production quota and unusual activity privately.
- Owner reported 30 trial days and $4.99 credit remaining. CLI metered approximately $0.0057. Neon reported 1795 compute seconds and 10.33 MB transfer. Seconds alone cannot establish remaining CU-hours. Trial started December 25, so plan for interruption around January 24 or earlier at credit exhaustion. Select Free under Plans and redeploy when trial services stop. Verify readiness, token access and saved history. Never enable paid billing. No uptime commitment through January 31.
- Eligible-basket follow-up passed dataset audit, migrations, double seed, lint, types, 98 Vitest cases, 66 overlapping adversarial cases, build, REST and local Inspector. The browser was reserved for the owner. Controlled redeploy, sustained cold wake, actual project quotas and forwarded client IP attribution require separate evidence.

## Hosted CI

[GitHub Actions 51766298846](https://github.com/aadeshyogi/twiggy-genie/actions/runs/51766298846) passed at 1da0528. PostgreSQL 17 migrations, double seed, dataset audit, lint, typecheck, tests, build and Docker build succeeded. No container runtime or hosted database verification implied.
