import type { Dish, Profile, Address, Restaurant } from "@prisma/client";
import {
  normalizeAllergen,
  preferences,
  type Restrictions,
} from "@twiggy/contracts";

export class CommerceError extends Error {}
export function requireCommerce(ok: unknown, code: string): asserts ok {
  if (!ok) throw new CommerceError(code);
}
const rank = { nonveg: 0, eggetarian: 1, veg: 2, jain: 3 };
type Rules = {
  diet?: Profile["diet"];
  allergens?: string[];
  budget?: number | null;
};
export function combine(a: Rules, b: Rules): Restrictions {
  const left = a.diet ?? "nonveg",
    right = b.diet ?? "nonveg";
  const budget = Math.min(a.budget ?? Infinity, b.budget ?? Infinity);
  return {
    diet: rank[left] > rank[right] ? left : right,
    allergens: preferences.shape.allergens.parse(
      [
        ...new Set(
          [...(a.allergens ?? []), ...(b.allergens ?? [])].map(
            normalizeAllergen,
          ),
        ),
      ].sort(),
    ),
    ...(Number.isFinite(budget) ? { budget } : {}),
  };
}
export function conflict(d: Dish, r: Restrictions) {
  const egg =
    d.veg_type === "egg" ||
    d.allergens.some((v) => normalizeAllergen(v) === "egg");
  if (
    (r.diet === "jain" && !d.jain_friendly) ||
    ((r.diet === "veg" || r.diet === "jain") &&
      (d.veg_type !== "veg" || egg)) ||
    (r.diet === "eggetarian" && d.veg_type === "nonveg")
  )
    return "diet_conflict";
  if (
    r.allergens?.some(
      (a) =>
        d.allergens.some((v) => normalizeAllergen(v) === a) ||
        (a === "egg" && egg),
    )
  )
    return "allergen_conflict";
}
type Point = Pick<Address, "lat" | "lng">;
export function travel(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((a.lat - b.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) *
      Math.cos(b.lat * rad) *
      Math.sin(((a.lng - b.lng) * rad) / 2) ** 2;
  const km = 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
  return Math.ceil((km * 60) / 25);
}
export function restaurantData({
  id,
  name,
  city,
  cuisine,
  rating,
  price_band,
  is_open,
  open_hours,
  lat,
  lng,
}: Restaurant) {
  return {
    id,
    name,
    city,
    cuisine,
    rating,
    price_band,
    is_open,
    open_hours,
    lat,
    lng,
  };
}
