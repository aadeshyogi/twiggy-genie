import { Voice } from "./voice.tsx";
import { Guest, Host, Picks } from "./shared.tsx";
import { createRoot } from "react-dom/client";
import { useEffect, useState, useRef } from "react";
import {
  ArrowUp,
  Menu,
  MapPin,
  Plus,
  Minus,
  Trash2,
  ShoppingBag,
  ReceiptText,
  MessageCircle,
  SlidersHorizontal,
  LogOut,
  ChevronDown,
  Utensils,
  Timer,
  Flame,
  Wallet,
  Leaf,
  Sparkles,
  ArrowRight,
} from "lucide-react";
import type {
  ChatCart,
  ChatEvent,
  ProfileInput,
  Choice,
} from "@twiggy/contracts";
import {
  Brand,
  Bowl,
  Fields,
  values,
  Sheet,
  Info,
  Total,
  Preview,
  Timeline,
  readable,
  type Order,
} from "./ui.tsx";
import "@fontsource-variable/dm-sans/index.css";
import "./style.css";

type Turn = { message: string; events: ChatEvent[] };
type Thread = {
  id: string;
  revision: string;
  turns: Turn[];
  pending: boolean;
  busy: boolean;
};
type History = {
  cartVersion: number;
  userId: string;
  threads: Thread[];
  usual: ChatCart | null;
};
type Restaurant = {
  id: string;
  name: string;
  cuisine: string;
  eta_minutes: number;
};
const tab = crypto.randomUUID();
let owner = "";
async function request(path: string, body?: object, stream = false) {
  const r = await fetch("/api/" + path, {
    method: body ? (path === "profile" ? "PATCH" : "POST") : "GET",
    headers: {
      "Content-Type": "application/json",
      "X-CSRF": "1",
      ...(owner ? { "X-Owner": owner } : {}),
      Accept: stream ? "application/x-ndjson" : "application/json",
    },
    body: JSON.stringify(body),
  });
  if (r.status === 401) throw Error("unauthorized");
  if (!r.ok) throw Error((await r.json()).error);
  return r;
}
async function read<T>(path: string, body?: object): Promise<T> {
  return (await request(path, body)).json();
}
const prompts = [
  [Timer, "Quick bites", "Suggest something ready in 30 minutes"],
  [Flame, "Spice it up", "Suggest spicy food near me"],
  [Wallet, "Under ₹300", "Suggest dinner under ₹300"],
  [Leaf, "Keep it light", "Suggest a light vegetarian meal"],
] as const;
function same(a: ChatCart, b: ChatCart) {
  const key = (c: ChatCart) =>
    JSON.stringify([
      c.total,
      c.delivery.address,
      c.delivery.city,
      c.restaurant?.id,
      c.lines.map((l) => [l.id, l.quantity, l.price]),
      c.violations,
    ]);
  return key(a) === key(b);
}
function caption({ message, events }: Turn) {
  if (message.startsWith("cancel order "))
    return "Cancel order #" + message.slice(13, 21);
  if (!/^add D\d{4}/.test(message)) return message;
  const items = events.filter((e) => e.type === "cart").at(-1)?.cart.lines;
  const names = items?.filter((l) => message.includes(l.id)).map((l) => l.name);
  return names?.length ? "Add " + names.join(", ") : "Add selected dishes";
}
function App() {
  const [session, setSession] = useState<"checking" | "failed" | "settled">(
    "checking",
  );
  const [invite, link] = useState("");
  const [revision, bump] = useState(0);
  const [dictated, voice] = useState(false);
  const [history, setHistory] = useState<History>(),
    [profile, setProfile] = useState<ProfileInput>(),
    [cart, setCart] = useState<ChatCart>(),
    [orders, setOrders] = useState<Order[]>([]);
  const [busy, setBusy] = useState(true),
    [error, fail] = useState(""),
    [signup, join] = useState(false),
    [online, network] = useState(navigator.onLine),
    [live, connect] = useState(false);
  const [sheet, show] = useState(""),
    [id, select] = useState(""),
    [draft, write] = useState(""),
    [pending, render] = useState<Turn>(),
    [places, list] = useState<Restaurant[]>([]),
    [menu, offer] = useState<Choice[]>([]),
    [picked, pick] = useState<string[]>([]);
  const bottom = useRef<HTMLDivElement>(null);
  const thread = history?.threads.find((t) => t.id === id);
  function switchTo(next: string) {
    voice(false);
    select(next);
    sessionStorage.setItem("thread:" + owner, next);
    show("");
    write("");
    fail("");
  }
  function reset(msg = "") {
    setSession("settled");
    link("");
    connect(false);
    owner = "";
    setHistory(undefined);
    setOrders([]);
    setProfile(undefined);
    setCart(undefined);
    select("");
    write("");
    render(undefined);
    show("");
    list([]);
    offer([]);
    pick([]);
    join(false);
    fail(msg);
  }
  async function sync(target?: string) {
    const h = await read<History>("conversations");
    owner = h.userId;
    const [p, c] = await Promise.all([
      read<ProfileInput>("profile"),
      read<ChatCart>("cart"),
    ]);
    if (owner !== h.userId) return;
    setSession("settled");
    setProfile(p);
    setCart(c);
    setHistory(h);
    const next =
      target ??
      h.threads.find((t) => t.busy)?.id ??
      sessionStorage.getItem("thread:" + owner) ??
      h.threads[0]?.id ??
      "";
    select(next);
    sessionStorage.setItem("thread:" + owner, next);
  }
  async function work(fn: () => Promise<void>, initial = false) {
    if (initial) setSession("checking");
    setBusy(true);
    fail("");
    try {
      await fn();
    } catch (e) {
      const message = e instanceof Error ? e.message : "unavailable";
      if (message === "unauthorized")
        reset(initial ? "" : "Session expired. Please sign in again.");
      else {
        fail(
          message === "conflict"
            ? "Email already registered. Try signing in."
            : message === "stale_or_busy"
              ? "Chat changed. Review the latest messages."
              : message === "invalid_input"
                ? "Check your email, password and delivery details."
                : message === "Failed to fetch"
                  ? "Connection lost. Check your cart and orders before retrying."
                  : readable(message),
        );
        if (initial) {
          owner = "";
          setSession("failed");
        } else if (owner) await sync().catch(() => {});
      }
    } finally {
      setBusy(false);
      render(undefined);
    }
  }
  useEffect(() => {
    void work(() => sync(), true);
    const change = () => {
      network(navigator.onLine);
      if (navigator.onLine && owner) void sync().catch(() => {});
    };
    window.addEventListener("online", change);
    window.addEventListener("offline", change);
    const channel = new BroadcastChannel("twiggy-auth");
    channel.onmessage = (e) => {
      if (e.data !== tab) location.reload();
    };
    return () => channel.close();
  }, []);
  useEffect(() => {
    if (!history?.userId) return;
    const stream = new EventSource(
      "/api/orders/events?owner=" + history.userId,
    );
    stream.addEventListener("basket", (e) => {
      if (history.userId !== owner) return;
      if (Number(e.data) > history.cartVersion)
        setHistory((h) =>
          h && h.userId === owner && Number(e.data) > h.cartVersion
            ? {
                ...h,
                cartVersion: Number(e.data),
                threads: h.threads.map((t) => ({ ...t, pending: false })),
              }
            : h,
        );
      bump((v) => v + 1);
      read<ChatCart>("cart")
        .then((c) => {
          if (history.userId === owner) setCart(c);
        })
        .catch(() => {});
    });
    stream.onmessage = (e) => {
      if (history.userId !== owner) return;
      setOrders(JSON.parse(e.data));
      connect(true);
    };
    stream.onerror = () => {
      connect(false);
      void request("profile").catch((e) => {
        if (e.message === "unauthorized")
          reset("Session expired. Please sign in again.");
      });
    };
    stream.addEventListener("expired", () =>
      reset("Session expired. Please sign in again."),
    );
    return () => stream.close();
  }, [history?.userId]);
  useEffect(() => {
    if (!busy && history?.threads.some((t) => t.busy)) {
      const timer = setTimeout(() => void work(() => sync()), 2000);
      return () => clearTimeout(timer);
    }
  }, [history, busy]);
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [thread, pending]);
  const locked = busy || !online || thread?.busy;
  function send(message: string, fromVoice = false) {
    if (locked || !message.trim()) return;
    const events: ChatEvent[] = [];
    show("");
    write("");
    voice(false);
    render({ message, events });
    void work(async () => {
      const r = await request(
        "chat",
        {
          message,
          dictated: fromVoice,
          ...(thread
            ? { conversation: thread.id, revision: thread.revision }
            : {}),
        },
        true,
      );
      const reader = r.body!.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "",
        done = "";
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += chunk.value;
        const lines = buffer.split("\n");
        buffer = lines.pop()!;
        for (const line of lines) {
          const e: ChatEvent = JSON.parse(line);
          if (e.type === "done") done = e.conversation;
          else {
            if (e.type === "cart") setCart(e.cart);
            events.push(e);
            render({ message, events: [...events] });
          }
        }
      }
      if (!done)
        throw Error("Interrupted. Check cart and orders before retrying.");
      await sync(done);
    });
  }
  function edit(body: object) {
    if (locked) return;
    void work(async () => {
      await request("cart", body);
      await sync();
    });
  }
  function browse(place?: Restaurant) {
    if (locked) return;
    void work(async () => {
      pick([]);
      if (place) {
        offer(
          (
            await read<{ dishes: Choice[] }>("menu", {
              restaurant_id: place.id,
            })
          ).dishes,
        );
        show(place.name);
      } else {
        list(await read<Restaurant[]>("restaurants/search", {}));
        show("Restaurants");
      }
    });
  }
  const alert = (
    <>
      {!online && <p role="alert">Offline · Reconnect to continue</p>}
      {error && (
        <div role="alert">
          {error}{" "}
          <button type="button" onClick={() => void work(() => sync(), !owner)}>
            Refresh
          </button>
        </div>
      )}
    </>
  );
  function accountChanged() {
    const channel = new BroadcastChannel("twiggy-auth");
    channel.postMessage(tab);
    channel.close();
  }
  if (session !== "settled")
    return (
      <main className="auth">
        <section aria-live="polite">
          <Brand />
          {session === "checking" ? (
            <p role="status">Restoring your session…</p>
          ) : (
            <>
              <p role="alert">
                Could not check your session. Check your connection.
              </p>
              <button onClick={() => void work(() => sync(), true)}>
                Try again
              </button>
            </>
          )}
        </section>
      </main>
    );
  if (!profile || !history || !cart)
    return (
      <div className="auth">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const body = signup
              ? values(e.currentTarget)
              : Object.fromEntries(new FormData(e.currentTarget));
            void work(async () => {
              await request(signup ? "signup" : "login", body);
              accountChanged();
              await sync();
            });
          }}
        >
          <Brand />
          <h1>{signup ? "Make Genie yours" : "Welcome back"}</h1>
          <p>
            {signup
              ? "Set your delivery and food preferences."
              : "Sign in to find your next meal."}
          </p>
          <label>
            Email
            <input required name="email" type="email" autoComplete="email" />
          </label>
          <label>
            Password
            <input
              required
              name="password"
              type="password"
              minLength={12}
              maxLength={128}
              placeholder="At least 12 characters"
              autoComplete={signup ? "new-password" : "current-password"}
            />
          </label>
          {signup && <Fields />}
          {alert}
          <button className="primary wide" disabled={locked}>
            {busy ? "Please wait…" : signup ? "Create account" : "Sign in"}
            <ArrowRight />
          </button>
          <button
            className="wide"
            type="button"
            onClick={() => {
              join(!signup);
              fail("");
            }}
          >
            {signup ? "Already registered? Sign in" : "New to Twiggy? Sign up"}
          </button>
        </form>
      </div>
    );
  const count = cart.lines.reduce((n, l) => n + l.quantity, 0);
  const nav = (
    <>
      <Brand />
      <button className="primary wide" onClick={() => switchTo("")}>
        <Plus />
        New chat
      </button>
      <button onClick={() => browse()}>
        <Utensils />
        Explore menus
      </button>
      <button onClick={() => show("My orders")}>
        <ReceiptText />
        My orders
      </button>
      <h4>Recent chats</h4>
      <div className="recent">
        {history.threads.map((t) => (
          <button
            key={t.id}
            className={t.id === id ? "active" : ""}
            onClick={() => switchTo(t.id)}
          >
            <MessageCircle />
            <span>{t.turns[0] ? caption(t.turns[0]) : "New chat"}</span>
          </button>
        ))}
        {!history.threads.length && <small>Your chats will appear here.</small>}
      </div>
      <footer>
        <button onClick={() => show("Preferences")}>
          <SlidersHorizontal />
          Preferences
        </button>
        <button
          onClick={() =>
            void work(async () => {
              await request("logout", {});
              accountChanged();
              reset();
            })
          }
        >
          <LogOut />
          Sign out
        </button>
      </footer>
    </>
  );
  const bag = (
    <>
      <header>
        <h2>
          <ShoppingBag />
          Your cart
        </h2>
        {count > 0 && (
          <button onClick={() => edit({ action: "clear" })}>Clear</button>
        )}
      </header>
      {cart.lines.length ? (
        <>
          <h3>{cart.restaurant?.name}</h3>
          <Host read={read} revision={revision} url={invite} link={link} />
          {cart.lines.map((l) => {
            const change = (quantity: number) =>
              edit(
                quantity
                  ? { action: "set", dish_id: l.id, quantity }
                  : { action: "remove", dish_id: l.id },
              );
            return (
              <div className="line" key={l.id}>
                <b>{l.name}</b>
                <Info dish={l} />
                <div className="row">
                  <div className="counter">
                    <button
                      aria-label="Decrease quantity"
                      onClick={() => change(l.quantity - 1)}
                    >
                      <Minus />
                    </button>
                    {l.quantity}
                    <button
                      disabled={l.quantity === 99}
                      aria-label="Increase quantity"
                      onClick={() => change(l.quantity + 1)}
                    >
                      <Plus />
                    </button>
                  </div>
                  <button aria-label="Remove dish" onClick={() => change(0)}>
                    <Trash2 />
                  </button>
                  <b>₹{l.line_total}</b>
                </div>
              </div>
            );
          })}
          <Total cart={cart} />
          {cart.violations.map((v) => (
            <p role="alert" key={v}>
              {readable(v)}
            </p>
          ))}
          <button
            disabled={!!cart.violations.length}
            className="primary wide"
            onClick={() => send("preview")}
          >
            Review order <ArrowRight />
          </button>
        </>
      ) : (
        <div className="empty">
          <ShoppingBag />
          <h3>Your cart is empty</h3>
          <p>Ask Genie for a recommendation or explore nearby menus.</p>
          <button onClick={() => browse()}>
            Explore menus <ArrowRight />
          </button>
        </div>
      )}
    </>
  );
  const turns = [...(thread?.turns ?? []), ...(pending ? [pending] : [])];
  const usual = history.usual;
  return (
    <div className="layout" aria-busy={busy}>
      <nav inert={busy}>{nav}</nav>
      <section className="chat">
        <header>
          <button
            className="mobile"
            aria-label="Navigation"
            onClick={() => show("Navigation")}
          >
            <Menu />
          </button>
          <button onClick={() => show("Preferences")}>
            <MapPin />
            {profile.city}
            <ChevronDown />
          </button>
          <small className="diet">
            {profile.diet}
            {profile.budget ? " · ₹" + profile.budget : ""}
          </small>
          <button
            aria-label={"Cart, " + count + " items"}
            className="mobile"
            onClick={() => show("Cart")}
          >
            <ShoppingBag />
            {count}
          </button>
        </header>
        {!sheet && alert}
        <div className="scroll">
          <div className="messages" role="log">
            {!turns.length && !thread?.busy && (
              <div className="welcome">
                <Bowl />
                <h1>
                  What are you <em>craving?</em>
                </h1>
                <p>I’ll find something that fits your taste and budget.</p>
                <Picks
                  key={JSON.stringify([revision, profile])}
                  read={read}
                  add={edit}
                />
                {usual && (
                  <button className="usual" onClick={() => send("my usual")}>
                    <Sparkles />
                    Your usual · {usual.lines.map((l) => l.name).join(", ")}
                    <ArrowRight />
                  </button>
                )}
                <div className="prompts">
                  {prompts.map(([Icon, title, text]) => (
                    <button key={title} onClick={() => send(text)}>
                      <Icon />
                      <span>
                        {title}
                        <small>{text}</small>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {turns.map(({ message, events }, i) => {
              const preview = events.find((e) => e.type === "preview"),
                approval = events.find((e) => e.type === "approval"),
                tools = events.filter((e) => e.type === "tool"),
                response = events.find((e) => e.type === "response"),
                choices = events.find((e) => e.type === "choices"),
                order = events.find((e) => e.type === "order");
              const current = orders.find((o) => o.id === order?.id);
              const last = i === turns.length - 1;
              return (
                <div key={i}>
                  <div className="mine">{caption({ message, events })}</div>
                  <div className="reply">
                    <Brand />
                    {tools.length > 0 && (
                      <details>
                        <summary>
                          {tools.length} tool{" "}
                          {tools.length === 1 ? "call" : "calls"}
                        </summary>
                        {tools.map((t, j) => (
                          <small key={j}>
                            {readable(t.name)} · {t.ok ? "Success" : "Failed"} ·{" "}
                            {t.ms} ms
                          </small>
                        ))}
                      </details>
                    )}
                    {response &&
                      (choices || preview) &&
                      /^(Ye options|.*Order karein|.*Dobara confirm)/.test(
                        response.text,
                      ) && (
                        <p>
                          {choices
                            ? "Ye options aapke liye hain."
                            : approval?.stage === 2
                              ? "Dobara confirm karein?"
                              : "Order karein? Haan ya nahi?"}
                        </p>
                      )}
                    {!response ? (
                      <p>
                        {events
                          .filter((e) => e.type === "delta")
                          .map((e) => e.text)
                          .join("") || "Finding the best way to help…"}
                      </p>
                    ) : choices ? (
                      choices.dishes.map((d) => (
                        <article key={d.id}>
                          <strong>
                            {d.name} · ₹{d.price}
                          </strong>
                          <small>
                            {d.restaurant} · {d.eta_minutes} min
                          </small>
                          <Info dish={d} />
                          <button
                            disabled={!!locked}
                            onClick={() =>
                              edit({
                                action: "add",
                                dish_id: d.id,
                                restaurant_id: d.restaurant_id,
                                quantity: choices.quantity,
                                ...choices.rules,
                              })
                            }
                          >
                            <Plus />
                            Add {choices.quantity}
                          </button>
                        </article>
                      ))
                    ) : preview ? (
                      <>
                        <Preview
                          event={preview}
                          stage={approval?.stage ?? 1}
                          send={
                            last &&
                            thread?.pending &&
                            !locked &&
                            same(cart, preview.cart)
                              ? send
                              : undefined
                          }
                        />
                        {last &&
                          !busy &&
                          (!thread?.pending || !same(cart, preview.cart)) && (
                            <small>
                              Previous preview · Review your cart again to
                              confirm.
                            </small>
                          )}
                      </>
                    ) : (
                      <p>
                        {response.text.replace(
                          /[a-f0-9]{8}-[a-f0-9-]{27}/gi,
                          (id) => "#" + id.slice(0, 8),
                        )}
                      </p>
                    )}
                    {current && (
                      <button
                        className="usual"
                        onClick={() => show("My orders")}
                      >
                        <ReceiptText />
                        {readable(current.status)} · View timeline
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {thread?.busy && <p role="status">Recovering your last message…</p>}
            <div ref={bottom} />
          </div>
        </div>
        <div className="dock">
          <Voice
            key={id}
            reply={
              turns.at(-1)?.events.find((e) => e.type === "response")?.text
            }
            write={(s) => {
              write(s);
              voice(true);
            }}
            disabled={!!locked || !!sheet}
          />
          {dictated && thread?.pending && (
            <small>
              Use Confirm order for approval. Review dictated edits before
              sending.
            </small>
          )}
          {!live && <small role="status">Connecting to order updates…</small>}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(draft, dictated);
            }}
          >
            <input
              aria-label="Message Genie"
              placeholder="Ask Genie for a meal…"
              maxLength={1500}
              value={draft}
              onChange={(e) => {
                write(e.target.value);
                if (!e.target.value) voice(false);
              }}
            />
            <button
              className="primary"
              aria-label="Send"
              disabled={locked || !draft.trim()}
            >
              <ArrowUp />
            </button>
          </form>
          <small>Genie checks your preferences. You confirm every order.</small>
        </div>
      </section>
      <aside inert={!!locked}>{bag}</aside>
      {sheet && (
        <Sheet title={sheet} close={() => show("")}>
          {alert}
          <div inert={!!locked}>
            {sheet === "Navigation" ? (
              <div className="nav">{nav}</div>
            ) : sheet === "Cart" ? (
              bag
            ) : sheet === "Preferences" ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const body: Record<string, unknown> = values(e.currentTarget);
                  void work(async () => {
                    await request("profile", {
                      ...body,
                      ...(body.city === profile.city &&
                      body.address === profile.address
                        ? { lat: profile.lat, lng: profile.lng }
                        : {}),
                    });
                    await sync();
                    show("");
                  });
                }}
              >
                <Fields profile={profile} />
                <button className="primary wide">Save preferences</button>
              </form>
            ) : sheet === "My orders" ? (
              orders.length ? (
                orders.map((o) => (
                  <Timeline
                    key={o.id}
                    o={o}
                    cancel={() => send("cancel order " + o.id)}
                  />
                ))
              ) : (
                <p>No orders yet.</p>
              )
            ) : sheet === "Restaurants" ? (
              places.length ? (
                places.map((r) => (
                  <button
                    className="place"
                    key={r.id}
                    onClick={() => browse(r)}
                  >
                    {r.name}
                    <small>
                      {r.cuisine} · {r.eta_minutes} min
                    </small>
                  </button>
                ))
              ) : (
                <p>No matching restaurants.</p>
              )
            ) : (
              <>
                {menu.map((d) => (
                  <label className="line" key={d.id}>
                    <input
                      type="checkbox"
                      checked={picked.includes(d.id)}
                      onChange={(e) =>
                        pick(
                          e.target.checked
                            ? [...picked, d.id]
                            : picked.filter((x) => x !== d.id),
                        )
                      }
                    />
                    {d.name} · ₹{d.price}
                    <small>{d.eta_minutes} min</small>
                    <Info dish={d} />
                  </label>
                ))}
                <button
                  className="primary wide sticky"
                  disabled={!picked.length || locked}
                  onClick={() => send("add " + picked.join(", "))}
                >
                  Add selected ({picked.length})
                </button>
              </>
            )}
          </div>
        </Sheet>
      )}
    </div>
  );
}
// Opening a second invitation in the same tab only changes the fragment.
window.addEventListener("hashchange", () => location.reload());
createRoot(document.getElementById("root")!).render(
  location.hash.startsWith("#join=") || location.hash === "#group" ? (
    <Guest read={read} />
  ) : (
    <App />
  ),
);
