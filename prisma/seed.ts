import { PrismaClient } from "@prisma/client";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { z } from "zod";

const rows = (file: string, count: number, prefix: string, width: number) => {
  const json = readFileSync(
    new URL("../twiggy_genie_v1/" + file + ".json", import.meta.url),
    "utf8",
  );
  const data = z
    .array(z.looseObject({ id: z.string() }))
    .length(count)
    .parse(JSON.parse(json));
  const ids = new Set(data.map((r) => r.id));
  for (let i = 1; i <= count; i++)
    if (!ids.has(prefix + String(i).padStart(width, "0")))
      throw Error("Invalid dataset IDs");
  return json;
};
export async function seed(db: PrismaClient) {
  const restaurants = rows("restaurants", 120, "R", 3),
    dishes = rows("dishes", 3000, "D", 4);
  await db.$transaction([
    db.$executeRaw`INSERT INTO "Restaurant" SELECT * FROM jsonb_populate_recordset(NULL::"Restaurant",${restaurants}::jsonb)
 ON CONFLICT(id) DO UPDATE SET (name,city,cuisine,description,lat,lng,rating,open_hours,is_open,price_band)=(excluded.name,excluded.city,excluded.cuisine,excluded.description,excluded.lat,excluded.lng,excluded.rating,excluded.open_hours,excluded.is_open,excluded.price_band)`,
    db.$executeRaw`INSERT INTO "Dish" SELECT * FROM jsonb_populate_recordset(NULL::"Dish",${dishes}::jsonb)
 ON CONFLICT(id) DO UPDATE SET (restaurant_id,name,veg_type,jain_friendly,spice_level,allergens,price,prep_minutes,rating)=(excluded.restaurant_id,excluded.name,excluded.veg_type,excluded.jain_friendly,excluded.spice_level,excluded.allergens,excluded.price,excluded.prep_minutes,excluded.rating)`,
  ]);
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const db = new PrismaClient();
  try {
    await seed(db);
    console.log("Seeded 120 restaurants and 3000 dishes");
  } catch {
    console.error("Catalogue import failed");
    process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}
