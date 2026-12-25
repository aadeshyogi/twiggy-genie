# Phase 8B · 25 December 2026

## Public evidence

Starting HEAD 1da0528dc813015e0247c18d793fdc9844403e49. Pushed the original main branch to [GitHub](https://github.com/aadeshyogi/twiggy-genie). An unauthenticated HTTPS GET returned 200 and the public commits API resolved main to that SHA. The owner approved publishing the existing university email in Git metadata. All original commits share one date. The five-date eligibility concern remains.

Reviewed 207 reachable blobs, commit messages and author/committer metadata. Pattern matches were confined to .env.example, disposable CI configuration and browser test scaffolding. Reviewed 11 tracked screenshots and evaluation artifacts. No apparent live secret found. Scanning cannot exclude every disclosure.

## Hosting decision

Only a zero-charge sleeping demo is authorized. [Railway Free](https://docs.railway.com/pricing/free-plan) lists $5 per billing cycle, 512 MB RAM per service and 0.5 GB volume capacity. The separate $5 trial lasts at most 30 days. Check workspace eligibility, outbound access to Gemini and remaining credit before deployment. Expect cold starts after 5–10 minutes without outbound traffic. The simulator now stops after its last deadline. Connected SSE clients still query every two seconds. Close unused tabs. Open database connections may also delay sleep. At [published rates](https://docs.railway.com/pricing/plans), 0.5 GB aggregate average RAM alone costs $5/month before CPU, disk and egress. Service interruption is possible before 31 January 2027. Hobby starts at $5/month including $5 usage with metered overage.

Only no-card services are permitted. The [Render Free fallback](https://render.com/docs/free) would retain Neon, sleep after 15 minutes and share 750 monthly instance hours. No-card workspaces can be suspended on bandwidth exhaustion. Verify account eligibility, cold-start requests and streaming before relying on it.

## Free resource evidence

- Neon console showed Free at $0, zero projects and zero compute usage before creation. Created twiggy-genie on AWS Singapore with PostgreSQL 17. [Neon Free](https://neon.com/pricing) includes 1 GB and 100 CU-hours per project per month. The console subsequently reported 0.03 CU-hours and 0.03 GB used, leaving approximately 99.97 CU-hours and 0.97 GB before rounding or reporting delays. Migration, seed and persistence tests pending.
- At 0.25 CU for four active hours/day including idle tails, 38 days through January 31 would consume 38 CU-hours. Continuous use in January alone would consume 186 CU-hours. At 0.25 GB for four hours/day, Railway RAM would consume roughly $0.52 in credits over 38 days, excluding CPU and transfer. These are scenarios, not measurements. Check the actual account, trial expiration and network restrictions before connecting.
- AI Studio showed Free tier for both visible keys. Gemini 3.1 Flash Lite showed 15 RPM, 250K TPM and 500 RPD for the selected project. Dashboard peaks included 202 requests/day. Peaks do not establish remaining quota. Recheck the selected production key and [billing tier](https://ai.google.dev/gemini-api/docs/billing) before use. Never enable billing or automatic reloads.
- [Actions 51768784535](https://github.com/aadeshyogi/twiggy-genie/actions/runs/51768784535) passed at 9fcd9c8 including Docker. Local generation, dataset audit, migration, two seeds, lint, typecheck, 96 tests, 64 overlapping adversarial checks and production build passed. Scheduler tests use a fake clock and database doubles. No hosted behavior inferred.

## Deployment and recovery

Use one Docker replica. Verify the database volume, take a backup before upgrades and use the private DATABASE_URL. Run the railway.json pre-deploy migration and seed once per release. Stop on failure. Check /health for process availability and /ready for catalogue connectivity. Test an authenticated tool call and Gemini separately. [Railway HTTP limits](https://docs.railway.com/networking/public-networking/specs-and-limits) cap active requests at 15 minutes and silent requests at five minutes. Verify incremental delivery and reconnect from persisted state.

Watch credit burn, disk, database connections, 429/5xx rates, latency and AI Studio quota daily. Keep provider billing disabled for the demo. Log status and timing only. On failure check quota and readiness, roll back to a schema-compatible image or restore a backup to a separate volume and validate before switching. Recheck an existing disposable profile and order after restart.

## Hosted checks outstanding

No verified app origin or public MCP endpoint. No hosted pass recorded for any item below.

- Incognito HTTPS, signup, login, profile, logout, desktop and mobile, physical speech input and playback.
- Live Gemini edits, streaming traces and cart, restrictions, normal and above INR 2,000 approvals, SSE tracking, cancellation, memory, reload, Hinglish, recommendations and independent group contexts.
- External token contract, Inspector discovery and schemas for eight required and four edit tools, R001/D0001 lifecycle through cancellation, two-user isolation, bad authorization, missing consent, replay and stale previews.
- Ingress forwarding, server-to-public MCP, persistent restart, backups and quota through January 31.

## Hosted CI

[GitHub Actions 51766298846](https://github.com/aadeshyogi/twiggy-genie/actions/runs/51766298846) passed at 1da0528. PostgreSQL 17 migrations, double seed, dataset audit, lint, typecheck, tests, build and Docker build succeeded. No container runtime or hosted database verification implied.
