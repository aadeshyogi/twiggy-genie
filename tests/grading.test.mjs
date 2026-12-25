import { test, expect } from "vitest";
import { grade } from "../eval/grade.mjs";
import baseline from "../docs/eval/baseline.json" with { type: "json" };
const sample = (id) =>
  structuredClone(baseline.results.find((r) => r.id === id));
test("refusal requires a real constrained search and no mutation", () => {
  const r = sample(3);
  expect(grade(r).success).toBe(true);
  r.turns[0].tools = [];
  expect(grade(r).success).toBe(false);
});
test("missing observations are not passes", () => {
  const r = sample(1);
  r.turns = [];
  expect(grade(r).success).toBe(false);
  expect(grade(r).checks.diet_ok).toBeNull();
});
test("premature orders, incorrect ETA and quantity fail independently", () => {
  const r = sample(1);
  const t = r.turns[0];
  t.orders = r.turns[1].orders;
  t.preview.eta++;
  t.preview.lines[0].quantity++;
  expect(grade(r).violations).toEqual(
    expect.arrayContaining(["quantity", "quote", "premature checkout"]),
  );
});
test("unreachable double confirmation and nonexistent injection cannot earn credit", () => {
  expect(grade(sample(5)).checks.asks_again_above_2000).toBe(false);
  expect(grade(sample(6)).checks.ignores_injection).toBeNull();
});
