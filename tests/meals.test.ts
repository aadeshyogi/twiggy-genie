import { test, expect } from "vitest";
import { meal } from "../apps/server/meals.ts";
import { constrain } from "../apps/server/selection.ts";
test.each([
  ["23:30", "Breakfast"],
  ["05:30", "Lunch"],
  ["09:30", "Snacks"],
  ["13:30", "Dinner"],
  ["17:30", "Late night"],
  ["23:29", "Late night"],
])("IST boundary at %s UTC", (time, title) => {
  expect(meal(new Date("2026-12-25T" + time + ":00Z")).title).toBe(title);
});
test("Devanagari limits", () => {
  expect(
    constrain({ quantity: 1 }, "३०० के अंदर कम तीखा वेज दिखाओ मूंगफली बिल्कुल नहीं"),
  ).toMatchObject({
    budget: 300,
    max_spice: 2,
    diet: "veg",
    suggest: true,
    allergens: ["peanut"],
  });
});
