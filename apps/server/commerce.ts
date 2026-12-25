import { meal } from "./meals.ts";
import type { ChatCart } from "@twiggy/contracts";
import type { Prisma, PrismaClient, Status } from "@prisma/client";
import { z } from "zod";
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
const closed = { invite: null, until: null, members: [] };
const roster = z.array(
  z.object({
    key: z.string(),
    name: z.string(),
    rules: restrictions,
    items: z.record(z.string(), z.number()),
  }),
);
function active(c: Context) {
  return !!c.cart.invite && !!c.cart.until && c.cart.until > new Date();
}
async function change(c: Context, input: CartChange, guest = false) {
  if (
    !guest &&
    active(c) &&
    input.action !== "add" &&
    input.action !== "clear"
  ) {
    const reserved = roster
      .parse(c.cart.members)
      .reduce((n, m) => n + (m.items[input.dish_id] ?? 0), 0);
    check(
      reserved === 0 || (input.action === "set" && input.quantity >= reserved),
      "end_sharing_first",
    );
  }
  if (input.action === "clear" || (c.cart.invite && !active(c)))
    await c.tx.cart.update({ where: c.where, data: closed });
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
  if (active(c)) {
    for (const member of roster.parse(c.cart.members)) {
      let subtotal = 0;
      for (const line of snapshot.lines) {
        const n = member.items[line.id] ?? 0;
        if (n) check(!conflict(line, member.rules), "restricted_item");
        subtotal += n * line.price;
      }
      check(
        subtotal <= (member.rules.budget ?? Infinity),
        "personal_budget_exceeded",
      );
    }
  }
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
  if (c.cart.invite) await c.tx.cart.update({ where: c.where, data: closed });
  await revise(c, {});
  return { status: "PLACED" as const, order_id: order.id, snapshot };
}

// One simulator per application Prisma client. Notify only after commit.
export const lifecycleWake = new WeakMap<PrismaClient, () => void>();
const stageMs = 30_000;
export function nextTransition(order: { status: Status; createdAt: Date }) {
  const step = progression.indexOf(order.status) + 1;
  return step > 0 && step < progression.length
    ? order.createdAt.getTime() + step * stageMs
    : Infinity;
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
    const at = new Date(order.createdAt.getTime() + i * stageMs);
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
    db.$transaction(
      async (tx) => {
        const c = await context(tx, userId);
        // Compatible across shoppers. Prevent catalogue writes between validation and commit.
        await tx.$executeRaw`LOCK TABLE "Restaurant", "Dish" IN SHARE MODE`;
        return fn(c);
      },
      { maxWait: 3000, timeout: 10000 },
    );
  const order = async (
    { order_id }: z.infer<typeof orderRef>,
    cancel: boolean,
  ) => {
    const { denied, result } = await db.$transaction((tx) =>
      advance(tx, userId, order_id, cancel, clock),
    );
    if (cancel && !denied) lifecycleWake.get(db)?.();
    check(!denied, "cannot_cancel");
    return result;
  };
  return {
    picks: (past: ChatCart | null) =>
      run(async (c) => {
        const period = meal(clock()),
          cart = await quote(c);
        const left = (cart.restrictions.budget ?? Infinity) - cart.total;
        const rows = cart.violations.length
          ? []
          : await browse(c, { max_price: left }, cart.restaurant?.id);
        const dishes = rows
          .flatMap((r) =>
            r.dishes
              .filter((d) => (quantities(c).get(d.id) ?? 0) < 99)
              .map((d) => ({
                id: d.id,
                name: d.name,
                allergens: d.allergens,
                spice: d.spice_level,
                restaurant: r.name,
                restaurant_id: r.id,
                price: d.price,
                eta: d.eta_minutes,
                ...period.score(d, r.cuisine, past),
              })),
          )
          .sort((a, b) => b.score - a.score)
          .filter((d, i, all) => all.findIndex((x) => x.name === d.name) === i)
          .slice(0, 3);
        return { title: period.title, dishes };
      }),
    group: (
      op: "open" | "close" | "view",
      invite?: string,
      key?: string,
      join?: { name: string; rules: Restrictions },
      edit?: { id: string; delta: number },
    ) =>
      run(async (c) => {
        if (op === "close") {
          await c.tx.cart.update({ where: c.where, data: closed });
          return null;
        }
        if (op === "open") {
          check(
            c.cart.lines.length && !active(c),
            "check_cart_or_existing_link",
          );
          const link = issue(3600);
          await c.tx.cart.update({
            where: c.where,
            data: {
              ...closed,
              invite: link.row.digest,
              until: link.row.expiresAt,
            },
          });
          return { token: link.token };
        }
        if (!invite && !active(c)) {
          if (c.cart.invite)
            await c.tx.cart.update({ where: c.where, data: closed });
          return null;
        }
        check(
          active(c) && (!invite || invite === c.cart.invite),
          "group_closed",
        );
        const members = roster.parse(c.cart.members);
        let me = members.find((m) => m.key === key);
        if (join && key && !me) {
          check(members.length < 24, "group_full");
          check(
            !members.some(
              (m) => m.name.toLowerCase() === join.name.toLowerCase(),
            ) && !/^host$/i.test(join.name),
            "name_taken",
          );
          me = { ...join, key, items: {} };
          members.push(me);
        }
        check(!invite || me, "group_closed");
        let cart = await quote(c);
        check(cart.restaurant, "group_closed");
        if (me && edit) {
          const { id, delta } = edit;
          const qty = (me.items[id] ?? 0) + delta;
          check(qty >= 0, "not_your_item");
          const total =
            (cart.lines.find((l) => l.id === id)?.quantity ?? 0) + delta;
          cart = await change(
            c,
            delta === 1
              ? {
                  action: "add",
                  dish_id: id,
                  restaurant_id: cart.restaurant.id,
                  quantity: 1,
                }
              : total
                ? { action: "set", dish_id: id, quantity: total }
                : { action: "remove", dish_id: id },
            true,
          );
          me.items[id] = qty;
          if (delta > 0) {
            const dish = await c.tx.dish.findUniqueOrThrow({ where: { id } });
            check(!conflict(dish, me.rules), "restricted_item");
            check(
              cart.lines.reduce(
                (n, d) => n + d.price * (me!.items[d.id] ?? 0),
                0,
              ) <= (me.rules.budget ?? Infinity),
              "personal_budget_exceeded",
            );
          }
        }
        if (join || edit)
          await c.tx.cart.update({
            where: c.where,
            data: cart.lines.length ? { members } : closed,
          });
        const people = [
          ...members,
          {
            key: "",
            name: "Host",
            items: Object.fromEntries(
              cart.lines.map((l) => [
                l.id,
                l.quantity -
                  members.reduce((n, m) => n + (m.items[l.id] ?? 0), 0),
              ]),
            ),
          },
        ].map((m) => {
          const lines = cart.lines.flatMap((d) =>
            m.items[d.id]
              ? [
                  {
                    id: d.id,
                    name: d.name,
                    quantity: m.items[d.id]!,
                    price: d.price,
                  },
                ]
              : [],
          );
          return {
            name: m.name,
            mine: m.key === (key ?? ""),
            lines,
            subtotal: lines.reduce((n, l) => n + l.price * l.quantity, 0),
          };
        });
        const remaining = Math.min(
          (me?.rules.budget ?? Infinity) -
            (people.find((p) => p.mine)?.subtotal ?? 0),
          (cart.restrictions.budget ?? Infinity) - cart.total,
        );
        const menu =
          me && cart.restaurant?.is_open && !cart.violations.length
            ? ((
                await browse(
                  c,
                  { ...me.rules, max_price: remaining },
                  cart.restaurant.id,
                )
              )[0]?.dishes
                .filter((d) => (quantities(c).get(d.id) ?? 0) < 99)
                .map(
                  ({ id, name, price, allergens, veg_type, spice_level }) => ({
                    id,
                    name,
                    price,
                    allergens,
                    veg_type,
                    spice_level,
                  }),
                ) ?? [])
            : [];
        return {
          scope: key ? digest(key).slice(0, 24) : undefined,
          people,
          menu,
          restaurant: cart.restaurant?.name,
          total: cart.total,
          until: c.cart.until,
          version: c.cart.version,
        };
      }),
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
    view: (tighten?: Restrictions) =>
      run(async (c) => {
        if (tighten) {
          c.rules = combine(c.rules, tighten);
          await revise(c, c.rules);
        }
        return quote(c);
      }),
    edit: (input: CartChange) => run((c) => change(c, input)),
    preview: (input: Restrictions) => run((c) => checkout(c, input)),
    place: async (input: z.infer<typeof placement>) => {
      const result = await run((c) =>
        checkout(c, {}, placement.parse(input).confirmation_id),
      );
      if (result.status === "PLACED") lifecycleWake.get(db)?.();
      return result;
    },
    track: (input: z.infer<typeof orderRef>) => order(input, false),
    cancel: (input: z.infer<typeof orderRef>) => order(input, true),
  };
}
