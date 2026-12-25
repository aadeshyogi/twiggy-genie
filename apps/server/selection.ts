import { normalize } from "./hindi.ts";
import { z } from "zod";
import {
  normalizeAllergen,
  preferences,
  type ChatCart,
} from "@twiggy/contracts";
import { actions } from "./model.ts";

const matches = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    rating: z.number(),
    cuisine: z.string(),
    dishes: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        rating: z.number(),
        price: z.number(),
        spice_level: z.number(),
        eta_minutes: z.number(),
        allergens: z.array(z.string()),
        veg_type: z.string(),
        jain_friendly: z.boolean(),
      }),
    ),
  }),
);
type Find = z.infer<typeof actions.find>;
// An ingredient in the requested dish may have disappeared from a model's
// search string. Never silently treat its removal as an accepted substitution.
export function requestedConflict(message: string, excluded: string[] = []) {
  const positive = message
    .toLowerCase()
    .replace(
      /\b(?:without|avoid|excluding|no|allergic to)\s+(?:tree[ -]nuts?|\w+)/g,
      "",
    )
    .replace(/\b(?:tree[ -]nuts?|\w+)[ -]free\b/g, "");
  return (positive.match(/tree[ -]nuts?|\w+/g) ?? []).some((word) =>
    excluded.includes(normalizeAllergen(word)),
  );
}
// Keep clear numeric bounds and common exclusions even if omitted by the planner.
export function constrain(f: Find, message: string, standalone = false) {
  const text = normalize(message).replace(/(\d),(?=\d{3})/g, "$1");
  const cap = text.match(
    /(?:under|below|within|budget(?: of)?|up to|max(?:imum)?)\s*(?:₹|rs\.?|inr)?\s*(\d+)\b(?!\s*(?:min|hour))/,
  );
  if (
    /\b(breakfast|lunch|dinner|meal)\b/.test(text) &&
    /^(?:veg(?:etarian)? |jain |light )?(?:food|dinner|meal|breakfast|lunch)$/i.test(
      f.dish ?? "",
    )
  )
    delete f.dish;
  // Only discard inferred names when every word is accounted for.
  if (
    standalone &&
    /\b(breakfast|lunch|dinner|meal)\b/.test(text) &&
    !text
      .replace(
        /\b(?:without|avoid|no)\s+(?:dairy|gluten|soy|egg|peanuts?|tree nuts?|shellfish)\b/g,
        "",
      )
      .replace(
        /\b(?:a|an|the|get|me|please|order|light|veg|vegetarian|jain|breakfast|lunch|dinner|meal|under|within|below|inr|rs|minutes?|mins?)\b|[₹\d\s,.!?]/g,
        "",
      )
  ) {
    delete f.dish;
    delete f.cuisine;
  }
  if (cap) f.budget = Math.min(f.budget ?? Infinity, Number(cap[1]));
  if (/dikha[oiy]|दिखा|बताओ|batao/i.test(message)) f.suggest = true;
  const eta = text.match(/(\d+)\s*min/);
  if (eta) f.max_eta = Math.min(f.max_eta ?? Infinity, Number(eta[1]));
  if (
    /\bspicy\b/.test(text) &&
    !/(less|not|non|isn't|too|no|mildly)[ -]spicy/.test(text)
  )
    f.min_spice ??= 4;
  if (/\b(mild|not spicy|non-spicy)\b/.test(text)) f.max_spice ??= 2;
  if (/\bjain\b/.test(text)) f.diet = "jain";
  else if (
    f.diet !== "jain" &&
    /\bveg(etarian)?\b/.test(text.replace(/non[ -]?veg(etarian)?/g, ""))
  )
    f.diet = "veg";
  const excluded = new Set(f.allergens);
  for (const m of text.matchAll(
    /(?:\b(?:without|no|avoid|allergic to)\s+)(tree[ -]nuts?|\w+)|\b(tree[ -]nuts?|\w+)[ -]free\b/g,
  )) {
    const key = normalizeAllergen(m[1] ?? m[2]!);
    const parsed = preferences.shape.allergens.safeParse([key]);
    if (parsed.success) excluded.add(parsed.data[0]!);
  }
  f.allergens = [...excluded];
  return actions.find.parse(f);
}
export function plan(f: Find, cart: ChatCart, message: string) {
  const { quantity, replace, min_spice, light, sort, suggest, ...filters } = f;
  if (filters.dish)
    filters.dish = filters.dish.replace(
      /\b(dosa|idli|samosa|paratha|biryani|pizza|burger|roll)s\b/gi,
      "$1",
    );
  const old = cart.lines.find((l) => l.id === replace);
  const count =
    old?.quantity ??
    (suggest && /^(suggest|show|recommend) (?:me )?(?:three|3) /i.test(message)
      ? 1
      : quantity);
  const available =
    Math.min(cart.restrictions.budget ?? Infinity, filters.budget ?? Infinity) -
    cart.total +
    (old?.line_total ?? 0);
  const { diet, allergens, budget } = filters;
  const rules = { diet, allergens, budget };
  const milder =
    /less spicy|milder|less heat|kam (?:spicy|teekha)|कम तीखा/i.test(message);
  if (milder && old)
    filters.max_spice = Math.min(filters.max_spice ?? 5, old.spice_level - 1);
  if (Number.isFinite(available))
    filters.max_price = Math.min(
      filters.max_price ?? Infinity,
      Math.floor(available / count),
    );
  function rank(rows: unknown, alternative = false) {
    return matches
      .parse(rows)
      .flatMap((r) => {
        if (cart.restaurant && r.id !== cart.restaurant.id) return [];
        if (
          !alternative &&
          filters.restaurant &&
          r.name.toLowerCase() !== filters.restaurant.toLowerCase()
        )
          return [];
        return r.dishes
          .filter(
            (d) =>
              d.id !== replace &&
              d.spice_level >= (min_spice ?? 1) &&
              (!filters.max_eta ||
                cart.lines.every(
                  (l) =>
                    l.id === replace ||
                    l.prep_minutes + cart.travel_minutes <= filters.max_eta!,
                )),
          )
          .map((d) => {
            const bonus =
              light && /salad|idli|upma|sprout|khichdi|chaat/i.test(d.name)
                ? 3
                : 0;
            const mealPenalty =
              /\b(lunch|dinner)\b/i.test(message) && r.cuisine === "Desserts"
                ? 10
                : 0;
            const score =
              sort === "fastest"
                ? -d.eta_minutes
                : sort === "cheapest"
                  ? -d.price
                  : bonus -
                    mealPenalty +
                    d.rating +
                    r.rating / 3 -
                    d.eta_minutes / 100;
            return {
              ...d,
              restaurant: r.name,
              cuisine: r.cuisine,
              restaurant_id: r.id,
              score,
            };
          });
      })
      .sort((a, b) => b.score - a.score || a.price - b.price)
      .slice(0, 8);
  }
  return {
    filters,
    rank,
    rules,
    count,
    suggest,
    old,
    invalid: (!!replace && !old) || (milder && !old),
    impossible: filters.max_spice === 0 || (filters.max_price ?? 1) < 1,
  };
}
