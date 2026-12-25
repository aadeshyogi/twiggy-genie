import { z } from "zod";
export const centers = {
  Bengaluru: [12.9716, 77.5946],
  Mumbai: [19.076, 72.8777],
  Delhi: [28.6139, 77.209],
  Hyderabad: [17.385, 78.4867],
  Pune: [18.5204, 73.8567],
  Chennai: [13.0827, 80.2707],
} as const;
const aliases = new Map(
  Object.entries({
    milk: "dairy",
    lactose: "dairy",
    peanuts: "peanut",
    groundnut: "peanut",
    groundnuts: "peanut",
    tree_nuts: "tree_nut",
    treenuts: "tree_nut",
    treenut: "tree_nut",
    cashew: "tree_nut",
    almond: "tree_nut",
    eggs: "egg",
    soya: "soy",
    soybean: "soy",
    wheat: "gluten",
    shrimp: "shellfish",
    prawns: "shellfish",
    prawn: "shellfish",
    shrimps: "shellfish",
  }),
);
export function normalizeAllergen(value: string) {
  const key = value
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  return aliases.get(key) ?? key;
}
export const preferences = z.strictObject({
  diet: z.enum(["veg", "nonveg", "jain", "eggetarian"]),
  allergens: z
    .array(
      z
        .string()
        .max(40)
        .transform(normalizeAllergen)
        .pipe(
          z.enum([
            "dairy",
            "gluten",
            "soy",
            "peanut",
            "tree_nut",
            "egg",
            "shellfish",
          ]),
        ),
    )
    .max(7)
    .refine((a) => new Set(a).size === a.length),
  budget: z.int().positive().max(2147483647).nullable().optional(),
  city: z.enum(Object.keys(centers) as (keyof typeof centers)[]),
  address: z.string().trim().min(1).max(300).nullable().optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});
const paired = (v: { lat?: number; lng?: number }) =>
  (v.lat === undefined) === (v.lng === undefined);
export const profile = preferences.refine(paired);
export const edit = preferences
  .partial()
  .refine(paired)
  .refine((v) => Object.keys(v).length > 0);
export const credentials = z.strictObject({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  password: z.string().min(12).max(128),
});
export const signup = credentials.extend(preferences.shape).refine(paired);
export type ProfileInput = z.infer<typeof profile>;

export const restrictions = z.strictObject({
  diet: preferences.shape.diet.optional(),
  allergens: preferences.shape.allergens.optional(),
  budget: z.int().positive().max(2147483647).optional(),
});
export type Restrictions = z.infer<typeof restrictions>;
const restaurant_id = z.string().regex(/^R\d{3}$/),
  dish_id = z.string().regex(/^D\d{4}$/),
  quantity = z.int().min(1).max(99);
const term = z.string().trim().min(1).max(100);
const rating = z.number().min(0).max(5).optional();
export const search = restrictions.extend({
  city: preferences.shape.city.optional(),
  cuisine: term.optional(),
  restaurant: term.optional(),
  dish: term.optional(),
  veg: z.boolean().optional(),
  price_band: z.int().min(1).max(4).optional(),
  max_price: z.int().positive().optional(),
  min_rating: rating,
  min_dish_rating: rating,
  max_spice: z.int().min(1).max(5).optional(),
  max_eta: z.int().positive().optional(),
});
export const menu = search.extend({ restaurant_id });
export const cartEdit = z.discriminatedUnion("action", [
  restrictions.extend({
    action: z.literal("add"),
    restaurant_id,
    dish_id,
    quantity,
  }),
  restrictions.extend({ action: z.literal("set"), dish_id, quantity }),
  restrictions.extend({
    action: z.literal("swap"),
    dish_id,
    replacement_id: dish_id,
  }),
  z.strictObject({ action: z.literal("remove"), dish_id }),
  z.strictObject({ action: z.literal("clear") }),
]);
export const placement = z.strictObject({
  confirmation_id: z.string().regex(/^[\w-]{43}$/),
});
export const orderRef = z.strictObject({ order_id: z.uuid() });

export const turn = z
  .strictObject({
    dictated: z.boolean().optional(),
    message: z.string().trim().min(1).max(1500),
    conversation: z.uuid().optional(),
    revision: z.uuid().optional(),
  })
  .refine((x) => !!x.conversation === !!x.revision);
export type ChatCart = {
  restaurant: { id: string; name: string; cuisine: string } | null;
  lines: {
    id: string;
    name: string;
    price: number;
    quantity: number;
    prep_minutes: number;
    veg_type: string;
    jain_friendly: boolean;
    line_total: number;
    spice_level: number;
    allergens: string[];
  }[];
  travel_minutes: number;
  total: number;
  fees: number;
  subtotal: number;
  eta_minutes: number;
  delivery: { city: string; address: string | null };
  restrictions: Restrictions;
  violations: string[];
};
export type Usage = {
  attempt?: number;
  quota?: string;
  model: string;
  version?: string;
  input?: number;
  output?: number;
  thinking?: number;
  cached?: number;
  total?: number;
  ms: number;
  status: number;
};
export type Choice = {
  id: string;
  name: string;
  restaurant: string;
  restaurant_id: string;
  price: number;
  eta_minutes: number;
  spice_level: number;
  veg_type: string;
  jain_friendly: boolean;
  allergens: string[];
};
export type ChatEvent =
  | { type: "delta"; text: string }
  | { type: "choices"; dishes: Choice[]; rules: Restrictions; quantity: number }
  | { type: "response"; text: string }
  | { type: "tool"; name: string; ms: number; ok: boolean }
  | { type: "cart"; cart: ChatCart }
  | {
      type: "preview";
      cart: ChatCart;
      expires: string;
      secondRequired: boolean;
    }
  | { type: "approval"; stage: 1 | 2 }
  | { type: "order"; id: string; status: string }
  | { type: "error"; code: string }
  | {
      type: "done";
      conversation: string;
      revision: string;
      ms: number;
      tools: number;
      usage: Usage[];
    };
