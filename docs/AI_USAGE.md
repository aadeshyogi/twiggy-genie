# AI usage

2026-12-25 IST · OpenAI Codex

- Planning involved screenshot review, dataset audit, stack selection and phase planning.
- Phase 1 involved workspace and database design, Express authentication, profile handling, seed implementation, tests, dependency fixes, deployment configuration and documentation. Codex ran local PowerShell, Git, npm, Python, Prisma and real PostgreSQL checks. See planning/PROGRESS.md for results.
- Human review is pending. No hosted verification, authorship attestation or submission has been performed.

2026-12-25 IST · Phase 2 · OpenAI Codex

- Inspected Git history, Phase 1 code, SQL, tests and catalogue. Implemented shared validation, commerce and policy services, REST, migration, integration tests and production smoke script. Updated architecture and handoff.
- Used local PowerShell, Node, npm, Python, Prisma, PostgreSQL and Git. Results are in planning/PROGRESS.md. Injection tests exercise the API boundary without an LLM. Human review remains pending.

2026-12-25 IST · Phase 3 · OpenAI Codex

- Reviewed prior work and official MCP transport and TypeScript SDK documentation. Implemented the MCP adapter, tests, Inspector harness, sanitized results and documentation. Used local PowerShell, Node, npm, Python, Prisma, PostgreSQL, Inspector CLI and Git.
- The SDK client exposed an error-schema mismatch during testing. Updated the published union and reran local verification. Human review pending. No model integration, hosted verification or evaluator scoring.

2026-12-25 IST · Phase 4 · OpenAI Codex and Google Gemini

- Codex reviewed the plan, prior source, contracts, all 40 intents and [Google function calling](https://ai.google.dev/gemini-api/docs/function-calling), [models](https://ai.google.dev/gemini-api/docs/models) and [usage metadata](https://ai.google.dev/api/generate-content). Codex implemented the server integration, migration, tests, smoke harness and documentation using PowerShell, Git, Node, Prisma, PostgreSQL and Inspector. Human review pending.
- Gemini 3.1 Flash-Lite interpreted synthetic test messages and selected from MCP results in live smoke runs. No Gemini credential or shopper token is included in evidence. Vitest substitutes scripted calls and mocked provider responses. See [sanitized failures and observed live usage](phase4.md).

2026-12-25 IST · Phase 5 · OpenAI Codex and Google Gemini

Codex inspected the existing contracts, implemented the UI, transcript storage, order memory, incremental responses, simulator and SSE, and ran tests using local PostgreSQL, Chrome, Playwright and Inspector. Gemini 3.1 Flash-Lite handled synthetic live browser and command-line requests. The other browser flow ran without a provider key. [Evidence and limitations](phase5.md) include the inference timeout and fixes. Human review pending.

2026-12-25 IST · Phase 6 · OpenAI Codex and Google Gemini

Codex inspected the existing architecture, implemented voice, Hinglish, group ordering and meal suggestions, authored tests and docs, reviewed Chrome screenshots and exercised local Node, PostgreSQL, Prisma, Playwright and MCP Inspector. Gemini 3.1 Flash-Lite handled synthetic English and mixed-language smoke requests. Browser speech was simulated. No device audio verification or scored evaluation. Human review pending. See [Phase 6 evidence](phase6.md).

2026-12-25 IST · Phase 7 · OpenAI Codex and Google Gemini

Codex inspected the supplied dataset and previous work, authored the local evaluator, independent grading, targeted agent changes, tests and reporting, and ran PostgreSQL, REST, MCP Inspector, Chrome and Gemini checks. Gemini 3.1 Flash-Lite processed synthetic conversations. Codex checked Google's official standard API prices and estimated cost from returned metadata. Actual billing was unavailable. Targeted retests and scripted regressions are separate from scored runs. See [Phase 7 evidence](phase7.md). Human review pending. No publication or submission.

2026-12-25 IST · Phase 8A · Codex and Google Gemini

Codex reviewed the existing design, CSV eligibility, release configuration and security boundaries, implemented search, retry, stream and shutdown changes, corrected test fixtures and ran local verification. Gemini 3.1 Flash-Lite handled synthetic focused, full and smoke requests. No OpenAI API integration or fallback. [Verification, limitations and measured outcomes](release-audit.md). Human review pending. No publication, deployment or submission.

## Phase 8B

Codex reviewed privacy and hosting terms, published the original Git history with owner approval, checked anonymous access and inspected Actions. Codex drafted the deployment notes and evaluator example changes. Human review of these changes is pending. No competition declaration made.

## Phase 8B free deployment follow-up

Codex implemented and tested lifecycle scheduling, checked official provider limits, inspected Free tier indicators and provisioned Neon Free PostgreSQL 17 in Singapore. Human review pending. No production AI inference or paid upgrade in this follow-up.

## Phase 8B production follow-up

Codex assisted with session initialization, multilingual basket recall, transaction diagnostics, release tests, CLI deployment checks and evidence summaries. The owner handled private Gemini key replacement and browser confirmation. The application uses Gemini. Explicit reorder paths use deterministic intent matching and authenticated commerce tools. No historical evaluation artifacts were overwritten.

## Phase 8B closure · 26 December 2026

Codex compared the five screenshots with source and recorded results, checked GitHub and Railway metadata, attempted a read-only proxy comparison, added the local PostgreSQL attribution test and corrected release and client instructions. The owner supplied the cold-start, free-tier and physical voice confirmations. No new live model evaluation, automated browser operation, submission or attestation. Human review remains pending.

## Phase 8C · 26 December 2026 IST

Codex compared the five original screenshots, implementation, tests and saved evidence. It drafted the README, architecture diagrams, rubric mapping, walkthrough, submission copy and local study notes. It regraded saved observations offline and checked the catalogue, links, history patterns and submission length. No new inference, browser automation, form submission or personal declaration. Owner review remains pending.
