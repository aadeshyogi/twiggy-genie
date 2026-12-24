import { z } from "zod";
export const centers = {
  Bengaluru: [12.9716, 77.5946],
  Mumbai: [19.076, 72.8777],
  Delhi: [28.6139, 77.209],
  Hyderabad: [17.385, 78.4867],
  Pune: [18.5204, 73.8567],
  Chennai: [13.0827, 80.2707],
} as const;
export const preferences = z.strictObject({
  diet: z.enum(["veg", "nonveg", "jain", "eggetarian"]),
  allergens: z
    .array(
      z.enum([
        "dairy",
        "gluten",
        "soy",
        "peanut",
        "tree_nut",
        "egg",
        "shellfish",
      ]),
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
