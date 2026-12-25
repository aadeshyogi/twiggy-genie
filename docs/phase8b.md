# Phase 8B · 25 December 2026

## Public evidence

Starting HEAD 1da0528dc813015e0247c18d793fdc9844403e49. Pushed the original main branch to [GitHub](https://github.com/aadeshyogi/twiggy-genie). An unauthenticated HTTPS GET returned 200 and the public commits API resolved main to that SHA. The owner approved publishing the existing university email in Git metadata. All original commits share one date. The five-date eligibility concern remains.

Reviewed 207 reachable blobs, commit messages and author/committer metadata. Pattern matches were confined to .env.example, disposable CI configuration and browser test scaffolding. Reviewed 11 tracked screenshots and evaluation artifacts. No apparent live secret found. Scanning cannot exclude every disclosure.

## Hosting decision

Only a zero-charge sleeping demo is authorized. [Railway Free](https://docs.railway.com/pricing/free-plan) lists $5 per billing cycle, 512 MB RAM per service and 0.5 GB volume capacity. The separate $5 trial lasts at most 30 days. Check workspace eligibility, outbound access to Gemini and remaining credit before deployment. Expect cold starts after 5–10 minutes without outbound traffic. The simulator polls PostgreSQL every two seconds and may prevent sleep. At [published rates](https://docs.railway.com/pricing/plans), 0.5 GB aggregate average RAM alone costs $5/month before CPU, disk and egress. Service interruption is possible before 31 January 2027. Hobby starts at $5/month including $5 usage with metered overage.

[Railway PostgreSQL](https://docs.railway.com/databases/postgresql) needs a persistent volume. A single node has no automatic failover. Verify backup entitlement and restore separately. For a paid alternative with managed PostgreSQL, [Render](https://render.com/blog/git-push-into-2027) starts at $7/month for web plus $6/month for the database plus storage. Its [free database expires after 30 days](https://render.com/docs/free). No paid plan approved.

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
