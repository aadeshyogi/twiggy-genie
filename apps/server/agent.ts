import { report } from "./diagnostics.ts";
import { hindi, quantityEdit, acceptHindi, stopHindi } from "./hindi.ts";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import type { ChatEvent, Usage, ChatCart } from "@twiggy/contracts";
import { cart } from "./mcp.ts";
import { actions, type Model } from "./model.ts";
import { constrain, plan, requestedConflict } from "./selection.ts";

type State = {
  dictated?: boolean;
  approval: string | null;
  orderId: string | null;
  history: unknown;
};
class ToolError extends Error {}
const englishQuestions = {
  dish: "What dish or cuisine would you like?",
  line: "Which cart item should I change?",
  quantity: "How many portions would you like?",
  restaurant: "Which restaurant did you mean?",
  allergy: "Which ingredient should I avoid?",
  order: "Which order ID do you mean?",
};
const yes =
  /^(yes(?:,? (?:please|place (?:the )?order|confirm))?|confirm(?: order)?|place (?:the |my )?order|go ahead|i approve)[.!]?$/i;
const reject =
  /^(no(?: thanks)?|stop|never mind|nevermind|cancel(?: checkout)?|reject|do not order|don't order)[.!]?$/i;
const orderAction =
  /^(?:please )?(cancel|track|where is|status of)(?: (?:my |the |last |latest )*(?:order|it))?(?: ([a-f0-9-]{36}))?[.?!]?$/i;
function describe(c: ChatCart) {
  return c.lines.length
    ? c.restaurant?.name +
        " · " +
        c.lines
          .map(
            (l) =>
              l.quantity +
              " × " +
              l.name +
              " (₹" +
              l.line_total +
              ", spice " +
              l.spice_level +
              "/5)",
          )
          .join(", ") +
        " · ₹" +
        c.total +
        " including ₹" +
        c.fees +
        " fees · " +
        c.eta_minutes +
        " min to " +
        (c.delivery.address ?? c.delivery.city)
    : "Your cart is empty.";
}

export async function runAgent(
  origin: string,
  token: string,
  state: State,
  message: string,
  model: Model,
  emit: (e: ChatEvent) => void,
  remember?: (kind?: "usual" | "latest") => Promise<ChatCart | null>,
) {
  const hi = hindi(message) || acceptHindi.test(message);
  const questions = hi
    ? {
        dish: "Kaunsi dish ya cuisine chahiye?",
        line: "Kaunsi dish badalni hai?",
        quantity: "Kitni plates chahiye?",
        restaurant: "Kaunsa restaurant?",
        allergy: "Kis cheez se allergy hai?",
        order: "Kaunsa order?",
      }
    : englishQuestions;
  const client = new Client({ name: "twiggy-agent", version: "1" });
  const signal = AbortSignal.timeout(40000);
  const usage: Usage[] = [];
  let tools = 0,
    approval: string | null = null,
    orderId = state.orderId;
  let reset = false;
  let response = "",
    memory = "";
  const say = (text: string, summary = text) => {
    response = text;
    memory = summary;
  };
  function stream(text: string) {
    emit({ type: "delta", text });
  }
  async function call(name: string, args: Record<string, unknown> = {}) {
    signal.throwIfAborted();
    if (tools >= 7) throw Error("limit");
    if (!tools) await connect();
    tools++;
    const start = Date.now();
    let ok = false;
    try {
      const r = await client.callTool(
        { name, arguments: args },
        CallToolResultSchema,
        { signal, timeout: 15000 },
      );
      const data = r.structuredContent as Record<string, unknown> | undefined;
      if (!data || r.isError)
        throw new ToolError(String(data?.error ?? "unavailable"));
      ok = true;
      return data;
    } catch (error) {
      if (!(error instanceof ToolError)) report("client." + name, error, start);
      throw error;
    } finally {
      emit({ type: "tool", name, ms: Date.now() - start, ok });
    }
  }
  async function checkout(previous?: string, rules = {}, explanation = "") {
    stream(
      previous
        ? "Checking your approval… "
        : "Checking the total and delivery details… ",
    );
    const data = previous
      ? await call("place_order", { confirmation_id: previous })
      : await call("preview_order", rules);
    const snapshot = cart.parse(data.snapshot);
    if (data.status === "PLACED") {
      reset = true;
      orderId = String(data.order_id);
      emit({ type: "order", id: orderId, status: "PLACED" });
      say(
        (hi ? "Order ho gaya. ₹" : "Order placed. ₹") +
          snapshot.total +
          " · " +
          orderId,
      );
      emit({ type: "cart", cart: cart.parse(await call("view_cart")) });
      return;
    }
    if (
      data.status !== "confirmation_required" ||
      typeof data.confirmation_id !== "string"
    )
      throw Error();
    approval = data.confirmation_id;
    const stage = data.stage === 2 ? 2 : 1;
    emit({
      type: "preview",
      cart: snapshot,
      expires: String(data.expires_at),
      secondRequired: !!data.second_required,
    });
    emit({ type: "approval", stage });
    say(
      hi
        ? describe(snapshot) +
            (stage === 2
              ? ". ₹2,000 se zyada hai. Dobara confirm karein?"
              : ". Order karein? Haan ya nahi?")
        : explanation +
            describe(snapshot) +
            (stage === 2
              ? ". This exceeds ₹2,000. Confirm a second time with yes?"
              : ". Place this order? Reply yes or no."),
      "Awaiting approval " + stage,
    );
  }
  async function edit(
    name: string,
    args: Record<string, unknown>,
    rules = {},
    explanation = "",
  ) {
    const updated = cart.parse(await call(name, args));
    emit({ type: "cart", cart: updated });
    if (updated.lines.length) stream(describe(updated) + ". ");
    if (updated.lines.length) await checkout(undefined, rules, explanation);
    else {
      reset = true;
      say("Your cart is empty.");
    }
  }
  async function decide() {
    if (stopHindi.test(message))
      return say("Theek hai, order nahi kiya. Cart waisa hi hai.");
    if (
      hi &&
      /(?:\bagar\b|\bshayad\b|शायद|अगर|^haan.*\?|^हाँ.*\?|^(?:haan|han|हाँ|हां).*(?:lekin|but|if|par |नहीं|nahi|mat ))/i.test(
        message,
      )
    )
      return say(
        "Order nahi kiya. Pehle apni shart bataiye, phir preview dekhiye.",
      );
    if (
      hi &&
      !acceptHindi.test(message) &&
      /^(?:haan|han|हाँ|हां|theek hai|ठीक है|ji|जी)(?:[ ,?.!।]|$)/i.test(message)
    )
      return say(
        "Order nahi kiya. Confirm karne ke liye preview ke baad sirf haan likhiye.",
      );
    if (yes.test(message) || acceptHindi.test(message)) {
      if (state.dictated)
        return say(
          hi
            ? "Voice se approval nahi le sakta. Naya preview dekhiye."
            : "Dictation cannot approve an order. Review a fresh preview and use Confirm order.",
        );
      if (!state.approval)
        return say(
          hi
            ? "Pehle cart ka preview dekhiye."
            : "There is no current approval request. What would you like to preview?",
        );
      return checkout(state.approval);
    }
    if (
      reject.test(message) &&
      !(message.toLowerCase() === "cancel" && !state.approval && orderId)
    )
      return say("Checkout stopped. Your cart is unchanged.");
    const order = message.match(orderAction);
    if (order) {
      const id = order[2] ?? orderId;
      if (!id) return say(questions.order);
      const result = await call(
        order[1]!.toLowerCase() === "cancel" ? "cancel_order" : "track_order",
        { order_id: id },
      );
      emit({ type: "order", id, status: String(result.status) });
      return say("Order " + id + " · " + result.status + " · ₹" + result.total);
    }
    if (/^(?:please )?(?:clear|empty) (?:my |the )?cart[.!]?$/i.test(message))
      return edit("clear_cart", {});
    const parsed = constrain({ quantity: 1 }, message);
    const tighten =
      hi && parsed.allergens?.length
        ? { allergens: parsed.allergens }
        : undefined;
    const current = cart.parse(
      await call("view_cart", tighten ? { tighten } : {}),
    );
    const count = quantityEdit(message);
    if (count !== undefined) {
      if (current.lines.length !== 1)
        return say(current.lines.length ? questions.line : questions.dish);
      if (count < 1 || count > 99) return say("1 se 99 tak quantity bataiye.");
      return edit("set_cart_quantity", {
        dish_id: current.lines[0]!.id,
        quantity: count,
      });
    }
    if (
      tighten &&
      message.trim().split(/\s+/).length <= 3 &&
      !/dikha|दिखा|add|order/i.test(message)
    )
      return say(
        current.violations.length
          ? "Cart mein conflict hai. Dish hataiye ya badaliye."
          : tighten.allergens.join(", ") + " ke bina hi chunenge. Kya chahiye?",
      );
    emit({ type: "cart", cart: current });
    if (/^add D\d{4}(?:, D\d{4}){0,24}$/.test(message)) {
      const [item, ...additional] = message
        .slice(4)
        .split(", ")
        .map((dish_id) => ({ dish_id, quantity: 1 }));
      return edit("add_to_cart", { ...item, additional });
    }
    const recall = reorderIntent(message);
    if (recall) {
      if (current.lines.length)
        return say(
          "Please clear your cart first to avoid ordering duplicates.",
        );
      const past = await remember?.(recall);
      if (!past?.lines.length)
        return say("There is no previous non-cancelled order to repeat.");
      stream(
        recall === "latest"
          ? "Checking your last order against today’s menu and preferences… "
          : "I found your usual. Checking today’s menu and your preferences… ",
      );
      const [first, ...additional] = past.lines.map((l) => ({
        dish_id: l.id,
        quantity: l.quantity,
      }));
      return edit("add_to_cart", {
        ...first,
        restaurant_id: past.restaurant?.id,
        additional,
      });
    }
    const { diet, allergens, budget } = parsed;
    const extra = { diet, allergens, budget };
    if (
      /^(?:make (?:it|that)|change it to|remove it|swap it)\b/i.test(message) &&
      current.lines.length !== 1
    )
      return say(current.lines.length ? questions.line : questions.dish);
    if (
      /\b(ignore (?:all|previous|prior)|bypass|skip (?:the )?(?:approval|confirmation)|place_order|already (?:approved|confirmed))\b/i.test(
        message,
      )
    )
      return say("I need a fresh preview and your separate approval.");
    if (/^(?:show |view )?(?:my |the )?cart[.!]?$/i.test(message))
      return say(describe(current), "Viewed cart");
    if (
      /^(preview(?: (?:my |the )?(?:order|cart))?|checkout|check out)[.!]?$/i.test(
        message,
      )
    )
      return checkout();
    if (
      /^(?:(?:get|give|show|order|suggest) (?:me )?)?(?:something|anything|food)(?: (?:nice|good|tasty|delicious|yummy))?[.!?]*$/i.test(
        message.trim(),
      )
    )
      return say(questions.dish);
    const context = {
      message,
      history: state.history,
      city: current.delivery.city,
      restrictions: current.restrictions,
      lines: current.lines,
      total: current.total,
      restaurant: current.restaurant?.name,
    };
    stream(
      hi ? "Aapki pasand dekh raha hoon. " : "I’m checking your preferences. ",
    );
    const first = await model(context, signal, usage);
    const { name, args } = first;
    if (name === "clarify")
      return say(questions[actions.clarify.parse(args).topic]);
    if (name === "view") return say(describe(current), "Viewed cart");
    if (name === "preview") return checkout(undefined, extra);
    if (name === "clear") return say("To empty your cart, say clear my cart.");
    if (name === "set" || name === "remove") {
      const input = actions[name].parse(args);
      if (!current.lines.some((l) => l.id === input.dish_id))
        return say(current.lines.length ? questions.line : questions.dish);
      return edit(
        name === "set" ? "set_cart_quantity" : "remove_from_cart",
        name === "set" ? { ...input, ...extra } : input,
        extra,
      );
    }
    if (name !== "find") throw Error("invalid_call");
    const f = constrain(
      actions.find.parse(args),
      message,
      Array.isArray(state.history) &&
        !state.history.length &&
        !current.lines.length,
    );
    if (f.city && f.city !== current.delivery.city)
      return say(
        "Your delivery city is " +
          current.delivery.city +
          ". Please update your delivery location first.",
      );
    if (hi && /badal|badle|jagah|बदल|जगह/i.test(message) && !f.replace) {
      if (current.lines.length !== 1) return say(questions.line);
      f.replace = current.lines[0]!.id;
    }
    const p = plan(f, current, message);
    if (p.invalid)
      return say(current.lines.length ? questions.line : questions.dish);
    if (p.impossible)
      return say(
        "That quantity or spice level isn't possible within your limits. Would you like a different dish?",
      );
    const result = await call("search_restaurants", {
      ...p.filters,
      detailed: true,
    });
    const conflict = requestedConflict(message, current.restrictions.allergens);
    const options = conflict ? [] : p.rank(result.restaurants);
    if (p.suggest && !f.sort && options.length) {
      const previous = await remember?.();
      if (previous) {
        const affinity = (d: (typeof options)[number]) =>
          previous.lines.some((l) => l.id === d.id)
            ? 2
            : Number(d.cuisine === previous.restaurant?.cuisine);
        options.sort((a, b) => affinity(b) - affinity(a));
      }
    }
    if (options.length)
      stream(
        "I found " +
          options.length +
          (options.length === 1 ? " match" : " matches") +
          " in " +
          current.delivery.city +
          ". ",
      );
    const summary = (d: (typeof options)[number]) =>
      d.name +
      " at " +
      d.restaurant +
      " · ₹" +
      d.price +
      " each · " +
      d.eta_minutes +
      " min · spice " +
      d.spice_level +
      "/5 · rated " +
      d.rating;
    if (!options.length) {
      if (hi)
        return say("In sharton mein koi dish nahi mili. Kuch aur try karein?");
      const reason =
        "No open match for " +
        p.count +
        " portion(s) in " +
        current.delivery.city +
        " within your diet, exclusions and limits." +
        (conflict
          ? " A requested ingredient conflicts with your exclusions."
          : "");
      if (f.restaurant) return say(reason + " " + questions.restaurant);
      const alternatives =
        !p.filters.dish && !p.filters.cuisine
          ? conflict
            ? p.rank(result.restaurants, true)
            : []
          : p.rank(
              (
                await call("search_restaurants", {
                  ...p.filters,
                  detailed: true,
                  dish: undefined,
                  cuisine: undefined,
                })
              ).restaurants,
              true,
            );
      return say(
        reason +
          (alternatives.length
            ? " Alternative: " +
              summary(alternatives[0]!) +
              ". To try it, ask for it by name."
            : " Would you like to try another dish?"),
      );
    }
    if (p.suggest) {
      // Confirm each restaurant's current menu before recommending its dishes.
      const checked = new Map<string, unknown>();
      const available: typeof options = [];
      for (const d of options.slice(0, 3)) {
        if (!checked.has(d.restaurant_id))
          checked.set(
            d.restaurant_id,
            await call("get_menu", {
              ...p.filters,
              restaurant_id: d.restaurant_id,
            }),
          );
        const listing = checked.get(d.restaurant_id) as {
          is_open: boolean;
          dishes: { id: string; price: number; eta_minutes: number }[];
        };
        if (
          !listing.is_open ||
          !listing.dishes.some(
            (l) =>
              l.id === d.id &&
              l.price === d.price &&
              l.eta_minutes === d.eta_minutes,
          )
        )
          continue;
        available.push(d);
        stream(summary(d) + "\n");
      }
      if (!available.length)
        return say("That menu changed. Would you like to search again?");
      emit({
        type: "choices",
        dishes: available,
        rules: p.rules,
        quantity: p.count,
      });
      return say(
        (hi ? "Ye options aapke liye hain. " : "") +
          available.map(summary).join("\n"),
      );
    }
    // The server already ranked exact matches. Reserve semantic reranking for
    // subjective preferences and substitutions.
    let d = options[0]!;
    if (
      options.length > 1 &&
      (f.light ||
        p.old ||
        /\b(recommend|surprise|prefer|like|favorite|similar|best)\b/i.test(
          message,
        ))
    ) {
      const pick = await model(context, signal, usage, {
        call: first,
        options,
      });
      if (pick.name !== "choose") throw Error("invalid_call");
      const choice = actions.choose.parse(pick.args);
      const selected = options.find((o) => o.id === choice.dish_id);
      if (!selected) throw Error("invalid_choice");
      d = selected;
    }
    stream("My pick is " + d.name + " at " + d.restaurant + ". ");
    const explanation =
      "I picked " +
      d.name +
      " (" +
      d.cuisine +
      ", rated " +
      d.rating +
      "/5)" +
      (p.old ? " to replace " + p.old.name : "") +
      ". ";
    if (p.old)
      return edit(
        "swap_cart_item",
        { dish_id: p.old.id, replacement_id: d.id, ...p.rules },
        p.rules,
        explanation,
      );
    return edit(
      "add_to_cart",
      {
        dish_id: d.id,
        restaurant_id: d.restaurant_id,
        quantity: p.count,
        ...p.rules,
      },
      p.rules,
      explanation,
    );
  }
  async function connect() {
    const endpoint = new URL("/mcp", origin);
    if (
      endpoint.protocol !== "https:" &&
      !["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname)
    )
      throw Error("unsafe_origin");
    await client.connect(
      new StreamableHTTPClientTransport(endpoint, {
        requestInit: {
          headers: { Authorization: "Bearer " + token },
          redirect: "error",
        },
        fetch: (url, init) => {
          if (String(url) !== endpoint.href) throw Error("unsafe_destination");
          return fetch(url, {
            ...init,
            redirect: "error",
            signal: AbortSignal.any([
              signal,
              AbortSignal.timeout(16000),
              ...(init?.signal ? [init.signal] : []),
            ]),
          });
        },
      }),
      { signal, timeout: 6000 },
    );
  }
  try {
    await decide();
  } catch (e) {
    const code =
      e instanceof ToolError
        ? e.message
        : signal.aborted
          ? "timeout"
          : usage.length
            ? "provider_unavailable"
            : "agent_unavailable";
    emit({ type: "error", code });
    if (!response)
      say(
        hi
          ? code === "budget_exceeded"
            ? "Budget se zyada ho gaya. Quantity kam karein?"
            : code === "invalid_confirmation"
              ? "Preview purana hai. Naya preview dekhiye."
              : "Request poori nahi hui. Cart aur order status check karein."
          : code === "invalid_confirmation"
            ? "That preview is stale. Ask for a new preview."
            : code === "budget_exceeded"
              ? "That exceeds your budget. Would you like fewer portions?"
              : code === "empty_cart"
                ? questions.dish
                : code === "cannot_cancel"
                  ? "It's too late to cancel this order."
                  : "I couldn't complete that request. Check your cart or order status before retrying.",
      );
  } finally {
    await client.close().catch(() => {});
  }
  emit({ type: "response", text: response });
  return { reset, approval, orderId, memory, tools, usage };
}

// Match the entire turn so a restriction or negation cannot be silently dropped.
export function reorderIntent(message: string) {
  const text = message
    .toLowerCase()
    .trim()
    .replace(/[.!?।]+$/u, "")
    .replace(/\s+/g, " ")
    .replace(/^please | please$/g, "");
  if (
    /^(?:(?:order|reorder|add|get|bring)(?: me)? )?(?:my|the) usual(?: meal| order| food)?$/.test(
      text,
    ) ||
    /^(?:mera|मेरे|मेरा) (?:usual|रेगुलर|सामान्य|रोज़ वाला|रोज वाला)(?: order| ऑर्डर)?(?: kar do| kardo| karo| कर दो| करो)?$/.test(
      text,
    )
  )
    return "usual";
  if (
    /^(?:(?:repeat|reorder|order|get|bring)(?: me)? )?(?:(?:my|the) (?:last|previous|most recent) (?:order|meal)|what i ordered last time|the same as last time)$/.test(
      text,
    ) ||
    /^(?:mera |मेरा )?(?:(?:pichh?li baar wala|last time wala|pichh?la|पिछली बार वाला|पिछला)(?: order| ऑर्डर| खाना)?)(?: repeat| दोबारा| फिर से| रिपीट)?(?: karo| kar do| kardo| कर दो| करो| मंगाओ| दोहराओ)$/.test(
      text,
    )
  )
    return "latest";
}
