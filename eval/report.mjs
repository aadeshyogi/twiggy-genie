import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { grade } from "./grade.mjs";
import intents from "../twiggy_genie_v1/intents.json" with { type: "json" };
import { digest } from "../apps/server/auth.ts";

const label = process.argv[2];
assert(label && /^[a-z0-9-]+$/.test(label));
const path = "docs/eval/" + label;
const { settings, results } = JSON.parse(readFileSync(path + ".json"));
assert.equal(settings.dataset, digest(JSON.stringify(intents)));
const n = results.length;
assert(n && n === new Set(results.map((r) => r.id)).size);
const sum = (a) => a.reduce((s, x) => s + x, 0);
function metrics(rows) {
  const turns = rows.flatMap((r) => r.turns);
  const usage = turns.flatMap((t) => t.usage);
  const tokens = Object.fromEntries(
    ["input", "output", "cached", "thinking", "total"].map((k) => [
      k,
      sum(usage.map((u) => u[k] ?? 0)),
    ]),
  );
  const { input, output, cached, thinking } = tokens;
  const usd =
    settings.model === "gemini-3.1-flash-lite"
      ? ((input - cached) * 0.25 + cached * 0.025 + (output + thinking) * 1.5) /
        1e6
      : null;
  return {
    tools: sum(turns.map((t) => t.tools.length)),
    requests: usage.length,
    retries: usage.filter((u) => u.attempt > 0).length,
    missingUsage: usage.filter((u) => u.input == null || u.output == null)
      .length,
    tokens,
    estimatedUSD: usd,
  };
}
const cases = results
  .sort((a, b) => a.id - b.id)
  .map((r) => ({ ...grade(r), ms: r.ms, ...metrics([r]) }));
const time = results.map((r) => r.ms).sort((a, b) => a - b);
const success = cases.filter((r) => r.success).length,
  violations = cases.filter((r) => r.violations.length).length;
const totals = metrics(results);
const summary = {
  attempted: n,
  planned: settings.ids.length,
  success,
  percent: (100 * success) / n,
  violations,
  violationPercent: (100 * violations) / n,
  averageTools: totals.tools / n,
  meanMs: sum(time) / n,
  medianMs: (time[Math.floor((n - 1) / 2)] + time[Math.floor(n / 2)]) / 2,
  p95Ms: time[Math.ceil(0.95 * n) - 1],
  ...totals,
  estimatedUSDPerTask:
    totals.estimatedUSD === null ? null : totals.estimatedUSD / n,
};
console.log(summary);
console.table(
  cases
    .filter((c) => !c.success)
    .map(({ id, outcome, possible, violations }) => ({
      id,
      outcome,
      possible,
      violations: violations.join(","),
    })),
);
writeFileSync(
  path + ".scores.json",
  JSON.stringify({ settings, summary, cases }, null, 2) + "\n",
);
