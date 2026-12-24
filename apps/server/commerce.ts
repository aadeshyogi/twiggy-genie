import type { Prisma, PrismaClient, Status } from "@prisma/client";
import type { z } from "zod";
import {
  restrictions,
  type cartEdit,
  type search,
  type menu,
  placement,
  type orderRef,
  type Restrictions,
} from "@twiggy/contracts";
import {
  combine,
  conflict,
  travel,
  restaurantData,
  requireCommerce as check,
} from "./policy.ts";
import { digest, issue } from "./auth.ts";

type Tx = Prisma.TransactionClient;
async function context(tx: Tx, userId: string) {
  // Same first lock as profile edits. Every commerce writer uses this queue.
  await tx.$queryRaw`SELECT "userId" FROM "Profile" WHERE "userId"=${userId} FOR UPDATE`;
  const where = { userId };
  const profile = await tx.profile.findUniqueOrThrow({ where });
  const address = await tx.address.findUniqueOrThrow({ where });
  const cart = await tx.cart.findUniqueOrThrow({
    where,
    include: { lines: true },
  });
  return {
    tx,
    userId,
    where,
    profile,
    address,
    cart,
    rules: restrictions.parse(cart.restrictions),
  };
}
type Context = Awaited<ReturnType<typeof context>>;
type Filter = z.infer<typeof search>;
const matches = (value: string, q?: string) =>
  !q || value.toLowerCase().includes(q.toLowerCase());
async function browse(c: Context, f: Filter, id?: string) {
  const rules = combine(c.profile, combine(c.rules, f));
  const rows = await c.tx.restaurant.findMany({
    where: {
      id,
      city: f.city ?? (id ? undefined : c.address.city),
      is_open: id ? undefined : true,
      price_band: f.price_band,
      rating: { gte: f.min_rating },
    },
    include: { dishes: { orderBy: { id: "asc" } } },
    orderBy: { id: "asc" },
  });
  if (id) check(rows.length, "not_found");
  return rows.flatMap((row) => {
    if (!matches(row.cuisine, f.cuisine) || !matches(row.name, f.restaurant))
      return [];
    const minutes = travel(c.address, row);
    const dishes = row.dishes
      .filter(
        (d) =>
          !conflict(d, rules) &&
          (!f.veg || !conflict(d, { diet: "veg" })) &&
          matches(d.name, f.dish) &&
          d.price <=
            Math.min(f.max_price ?? Infinity, rules.budget ?? Infinity) &&
          d.rating >= (f.min_dish_rating ?? 0) &&
          d.spice_level <= (f.max_spice ?? 5) &&
          d.prep_minutes + minutes <= (f.max_eta ?? Infinity),
      )
      .map((d) => ({ ...d, eta_minutes: d.prep_minutes + minutes }));
    if (!dishes.length && !id) return [];
    return [
      {
        ...restaurantData(row),
        eta_minutes: dishes.length
          ? Math.min(...dishes.map((d) => d.eta_minutes))
          : null,
        dishes,
      },
    ];
  });
}
function quantities(c: Context) {
  return new Map(c.cart.lines.map((l) => [l.dishId, l.quantity]));
}
async function quote(c: Context, items = quantities(c), rules = c.rules) {
  const effective = combine(c.profile, rules);
  const dishes = await c.tx.dish.findMany({
    where: { id: { in: [...items.keys()] } },
    include: { restaurant: true },
    orderBy: { id: "asc" },
  });
  check(dishes.length === items.size, "not_found");
  const restaurant = dishes[0]?.restaurant;
  const problems = new Set<string>();
  if (restaurant) {
    if (!restaurant.is_open) problems.add("restaurant_closed");
    if (restaurant.city !== c.address.city) problems.add("wrong_city");
  }
  const lines = dishes.map(({ restaurant: r, ...d }) => {
    check(r.id === restaurant?.id, "restaurant_mismatch");
    const reason = conflict(d, effective);
    if (reason) problems.add(reason);
    const quantity = items.get(d.id)!;
    check(quantity >= 1 && quantity <= 99, "quantity_limit");
    return { ...d, quantity, line_total: quantity * d.price };
  });
  const total = lines.reduce((n, l) => n + l.line_total, 0);
  if (total > (effective.budget ?? 2147483647)) problems.add("budget_exceeded");
  const travel_minutes = restaurant ? travel(c.address, restaurant) : 0;
  const prep_minutes = Math.max(0, ...lines.map((d) => d.prep_minutes));
  const { address, city, lat, lng } = c.address;
  return {
    restaurant: restaurant ? restaurantData(restaurant) : null,
    lines,
    currency: "INR",
    subtotal: total,
    fees: 0,
    total,
    travel_minutes,
    prep_minutes,
    eta_minutes: prep_minutes + travel_minutes,
    delivery: { address, city, lat, lng },
    restrictions: effective,
    violations: [...problems],
  };
}
async function revise(c: Context, rules: Restrictions) {
  await c.tx.cart.update({
    where: c.where,
    data: { version: { increment: 1 }, restrictions: rules },
  });
  await c.tx.confirmation.deleteMany({ where: { ...c.where, usedAt: null } });
}
type Edit = z.infer<typeof cartEdit>;
type CartChange =
  | Edit
  | (Omit<Extract<Edit, { action: "add" }>, "restaurant_id"> & {
      restaurant_id?: string;
      additional?: { dish_id: string; quantity: number }[];
    });
async function change(c: Context, input: CartChange) {
  const items = quantities(c);
  let rules = c.rules;
  if (input.action === "clear") items.clear();
  else {
    const id = input.dish_id;
    const old = items.get(id);
    if (input.action !== "add") check(old, "not_found");
    if (input.action === "remove") items.delete(id);
    else {
      rules = combine(rules, input);
      if (input.action === "swap") {
        check(id !== input.replacement_id, "invalid_swap");
        items.delete(id);
        items.set(
          input.replacement_id,
          (items.get(input.replacement_id) ?? 0) + old!,
        );
      } else
        items.set(
          id,
          input.quantity + (input.action === "add" ? (old ?? 0) : 0),
        );
    }
  }
  if (input.action === "add" && "additional" in input)
    for (const line of input.additional ?? [])
      items.set(line.dish_id, (items.get(line.dish_id) ?? 0) + line.quantity);
  if (!items.size) rules = {};
  const result = await quote(c, items, rules);
  if (input.action === "add" && input.restaurant_id !== undefined)
    check(result.restaurant?.id === input.restaurant_id, "restaurant_mismatch");
  if (input.action === "swap") {
    const source = await c.tx.dish.findUniqueOrThrow({
      where: { id: input.dish_id },
    });
    check(
      source.restaurant_id === result.restaurant?.id,
      "restaurant_mismatch",
    );
  }
  if (input.action !== "remove")
    check(!result.violations.length, result.violations[0]!);
  await c.tx.cartLine.deleteMany({ where: c.where });
  if (items.size)
    await c.tx.cartLine.createMany({
      data: Array.from(items, ([dishId, quantity]) => ({
        ...c.where,
        dishId,
        quantity,
      })),
    });
  await revise(c, rules);
  return result;
}
async function checkout(c: Context, extra: Restrictions, approval?: string) {
  const rules = combine(c.rules, extra);
  const snapshot = await quote(c, undefined, rules);
  check(snapshot.restaurant, "empty_cart");
  check(!snapshot.violations.length, snapshot.violations[0]!);
  const { total } = snapshot;
  if (!approval) await revise(c, rules);
  const binding = {
    ...c.where,
    profileVersion: c.profile.version,
    addressVersion: c.address.version,
    cartVersion: c.cart.version + (approval ? 0 : 1),
    total,
    fingerprint: digest(JSON.stringify(snapshot)),
  };
  const challenge = async (stage: 1 | 2) => {
    const { token, row } = issue(300);
    await c.tx.confirmation.create({ data: { ...binding, ...row, stage } });
    return {
      status: "confirmation_required" as const,
      stage,
      confirmation_id: token,
      expires_at: row.expiresAt,
      second_required: total > 2000,
      snapshot,
    };
  };
  if (!approval) return challenge(1);
  const now = new Date();
  const proof = await c.tx.confirmation.findFirst({
    where: {
      ...binding,
      digest: digest(approval),
      usedAt: null,
      expiresAt: { gt: now },
    },
  });
  check(proof, "invalid_confirmation");
  await c.tx.confirmation.update({
    where: { digest: proof.digest },
    data: { usedAt: now },
  });
  if (total > 2000 && proof.stage === 1) return challenge(2);
  const order = await c.tx.order.create({
    data: {
      ...c.where,
      restaurantId: snapshot.restaurant.id,
      snapshot,
      total,
      createdAt: now,
      events: { create: { status: "PLACED", at: now } },
    },
  });
  await c.tx.cartLine.deleteMany({ where: c.where });
  await revise(c, {});
  return { status: "PLACED" as const, order_id: order.id, snapshot };
}

const progression: Status[] = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];
async function advance(
  tx: Tx,
  userId: string,
  id: string,
  cancel: boolean,
  clock: () => Date,
) {
  await tx.$queryRaw`SELECT id FROM "Order" WHERE id=${id} AND "userId"=${userId} FOR UPDATE`;
  const where = { id, userId };
  const order = await tx.order.findFirst({ where });
  check(order, "not_found");
  const now = clock();
  let status = order.status;
  for (
    let i = progression.indexOf(status) + 1;
    i > 0 && i < progression.length;
    i++
  ) {
    const at = new Date(order.createdAt.getTime() + i * 30000);
    if (at > now) break;
    status = progression[i]!;
    await tx.orderEvent.create({ data: { orderId: id, status, at } });
  }
  const denied = cancel && status !== "PLACED" && status !== "ACCEPTED";
  if (cancel && !denied) {
    status = "CANCELLED";
    await tx.orderEvent.create({ data: { orderId: id, status, at: now } });
  }
  if (status !== order.status)
    await tx.order.update({ where, data: { status } });
  return {
    denied,
    result: await tx.order.findUniqueOrThrow({
      where,
      omit: { userId: true },
      include: { events: { orderBy: { at: "asc" } } },
    }),
  };
}

export function commerce(
  db: PrismaClient,
  userId: string,
  clock = () => new Date(),
) {
  const run = <T>(fn: (c: Context) => Promise<T>) =>
    db.$transaction(async (tx) => {
      const c = await context(tx, userId);
      // Compatible across shoppers. Prevent catalogue writes between validation and commit.
      await tx.$executeRaw`LOCK TABLE "Restaurant", "Dish" IN SHARE MODE`;
      return fn(c);
    });
  const order = async (
    { order_id }: z.infer<typeof orderRef>,
    cancel: boolean,
  ) => {
    const { denied, result } = await db.$transaction((tx) =>
      advance(tx, userId, order_id, cancel, clock),
    );
    check(!denied, "cannot_cancel");
    return result;
  };
  return {
    search: (input: Filter, detailed = false) =>
      run(async (c) =>
        (await browse(c, input)).map(({ dishes, ...r }) => ({
          ...r,
          ...(detailed ? { dishes } : {}),
          matching_dishes: dishes.map((d) => d.id),
        })),
      ),
    menu: (input: z.infer<typeof menu>) =>
      run(
        async (c) =>
          (await browse(c, input, input.restaurant_id))[0] ?? { dishes: [] },
      ),
    view: () => run((c) => quote(c)),
    edit: (input: CartChange) => run((c) => change(c, input)),
    preview: (input: Restrictions) => run((c) => checkout(c, input)),
    place: (input: z.infer<typeof placement>) =>
      run((c) => checkout(c, {}, placement.parse(input).confirmation_id)),
    track: (input: z.infer<typeof orderRef>) => order(input, false),
    cancel: (input: z.infer<typeof orderRef>) => order(input, true),
  };
}
