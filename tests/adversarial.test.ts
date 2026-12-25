import { expect, test } from "vitest";
import { normalizeAllergen } from "@twiggy/contracts";
import { requestedConflict, constrain } from "../apps/server/selection.ts";
import { combine, conflict } from "../apps/server/policy.ts";
import type { Dish } from "@prisma/client";

test.each([
  ["prawn", "shellfish"],
  ["shrimps", "shellfish"],
  ["groundnuts", "peanut"],
  ["cashew", "tree_nut"],
  ["TREE NUTS", "tree_nut"],
  ["soya", "soy"],
  ["milk", "dairy"],
  ["wheat", "gluten"],
  ["eggs", "egg"],
])("excluded ingredient %s survives a lossy plan", (alias, key) => {
  expect(normalizeAllergen(alias!)).toBe(key);
  expect(requestedConflict(alias + " curry", [key!])).toBe(true);
  expect(requestedConflict("without " + alias, [key!])).toBe(false);
  expect(constrain({ quantity: 1 }, "avoid " + alias).allergens).toContain(key);
});
test("stricter Jain and eggetarian restrictions remain binding under weaker edits", () => {
  const dish = {
    veg_type: "veg",
    jain_friendly: false,
    allergens: [],
  } as unknown as Dish;
  expect(conflict(dish, combine({ diet: "jain" }, { diet: "veg" }))).toBe(
    "diet_conflict",
  );
  expect(
    conflict(
      { ...dish, veg_type: "nonveg" },
      combine({ diet: "eggetarian" }, { diet: "nonveg" }),
    ),
  ).toBe("diet_conflict");
  expect(
    conflict(
      { ...dish, veg_type: "egg" },
      { diet: "eggetarian", allergens: ["egg"] },
    ),
  ).toBe("allergen_conflict");
});
