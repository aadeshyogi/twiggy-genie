import { useEffect, useState } from "react";
import { Users, Copy, Plus, Minus } from "lucide-react";
import { Brand, readable } from "./ui.tsx";
type Group = {
  scope: string;
  restaurant: string;
  until: string;
  total: number;
  people: {
    name: string;
    mine: boolean;
    subtotal: number;
    lines: { id: string; name: string; quantity: number; price: number }[];
  }[];
  menu: {
    id: string;
    name: string;
    price: number;
    veg_type: string;
    allergens: string[];
    spice_level: number;
  }[];
};
type Read = <T>(path: string, body?: object) => Promise<T>;
function People({
  group: g,
  change,
}: {
  group: Group;
  change?: (id: string, delta: number) => void;
}) {
  return (
    <div className="people">
      {g.people.map((p) => (
        <section key={p.name}>
          <strong>
            {p.name}
            {p.mine ? " · You" : ""} · ₹{p.subtotal}
          </strong>
          {p.lines.map((l) => (
            <div className="row" key={l.id}>
              <span>
                {l.quantity} × {l.name} · ₹{l.price * l.quantity}
              </span>
              {p.mine && change && (
                <button
                  aria-label={"Remove one " + l.name}
                  onClick={() => change(l.id, -1)}
                >
                  <Minus />
                </button>
              )}
            </div>
          ))}
        </section>
      ))}
      <small>
        Sharing ends at{" "}
        {new Date(g.until).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        })}
      </small>
    </div>
  );
}
export function Host({
  read,
  revision,
  url,
  link,
}: {
  read: Read;
  revision: number;
  url: string;
  link: (url: string) => void;
}) {
  const [group, set] = useState<Group | null>(),
    [note, status] = useState(""),
    [busy, wait] = useState(false);
  useEffect(() => {
    if (busy) return;
    let alive = true;
    read<Group | null>("group", { action: "view" })
      .then((g) => {
        if (alive) {
          set(g);
          if (!g) link("");
        }
      })
      .catch(() => {
        if (alive) status("Sharing unavailable");
      });
    return () => {
      alive = false;
    };
  }, [revision, busy, read, link]);
  async function toggle() {
    wait(true);
    status("");
    try {
      const result = await read<{ token: string } | null>("group", {
        action: group ? "close" : "open",
      });
      link(result ? location.origin + "/#join=" + result.token : "");
      if (!result) set(null);
    } catch {
      status("Couldn’t change sharing. Try again.");
    } finally {
      wait(false);
    }
  }
  return (
    <div className="sharing">
      {group && (
        <>
          <strong>Group order</strong>
          <People group={group} />
          {url ? (
            <button
              onClick={() =>
                !navigator.clipboard
                  ? window.prompt("Copy invitation", url)
                  : navigator.clipboard
                      .writeText(url)
                      .then(() => status("Invite copied"))
                      .catch(() => window.prompt("Copy invitation", url))
              }
            >
              <Copy />
              Copy invite
            </button>
          ) : (
            <small>End sharing to create a new link.</small>
          )}
          <small>Ending access keeps all dishes.</small>
        </>
      )}
      <button disabled={busy || group === undefined} onClick={toggle}>
        <Users />
        {group ? "End sharing" : "Start group order"}
      </button>
      {note && <small role="status">{note}</small>}
    </div>
  );
}
export function Guest({ read }: { read: Read }) {
  const [token] = useState(() => location.hash.slice(6));
  const [group, set] = useState<Group>(),
    [joined, join] = useState(!token),
    [note, status] = useState(""),
    [closed, end] = useState(false),
    [busy, wait] = useState(false);
  useEffect(() => {
    if (!joined) return;
    const source = new EventSource(
      "/api/group/events?scope=" + sessionStorage.getItem("twiggy-guest"),
    );
    source.onmessage = (e) => {
      set(JSON.parse(e.data));
      status("");
    };
    source.onerror = () => {
      if (source.readyState === 2) end(true);
      else status("Reconnecting…");
    };
    source.addEventListener("closed", () => {
      source.close();
      end(true);
    });
    return () => source.close();
  }, [joined]);
  async function update(data: object) {
    wait(true);
    status("");
    try {
      const g = await read<Group>(joined ? "group/items" : "group/join", data);
      sessionStorage.setItem("twiggy-guest", g.scope);
      set(g);
      history.replaceState(null, "", "#group");
      join(true);
    } catch (e) {
      const code = e instanceof Error ? e.message : "";
      if (code === "group_closed") end(true);
      else
        status(
          code === "invalid_input"
            ? "Check your details"
            : readable(code) || "Please reconnect",
        );
    } finally {
      wait(false);
    }
  }
  const change = (id: string, delta: number) =>
    void update({ id, delta, scope: group?.scope });
  return (
    <main className="guest">
      <Brand />
      {closed ? (
        <>
          <h1>Sharing ended</h1>
          <p>
            This invitation has expired, was revoked or the order was completed.
          </p>
        </>
      ) : (
        <>
          <h1>{group?.restaurant ?? "Join the table"}</h1>
          <p>Everyone sees names and dishes. Only the host checks out.</p>
          {note && (
            <div className="notice" role="status">
              {note}
            </div>
          )}
          <div inert={busy}>
            {!joined ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  void update({
                    token,
                    name: f.get("name"),
                    rules: {
                      diet: f.get("diet"),
                      allergens: f.getAll("avoid"),
                      budget: Number(f.get("budget")) || undefined,
                    },
                  });
                }}
              >
                <label>
                  Display name
                  <input required name="name" maxLength={24} />
                </label>
                <div className="pair">
                  <label>
                    Diet
                    <select name="diet">
                      {["veg", "jain", "eggetarian", "nonveg"].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    My budget (₹)
                    <input
                      name="budget"
                      type="number"
                      min="1"
                      placeholder="Optional"
                    />
                  </label>
                </div>
                <fieldset>
                  <legend>Allergens to avoid</legend>
                  {[
                    "peanut",
                    "tree_nut",
                    "gluten",
                    "dairy",
                    "shellfish",
                    "egg",
                    "soy",
                  ].map((a) => (
                    <label key={a}>
                      <input type="checkbox" name="avoid" value={a} />
                      {a.replace("_", " ")}
                    </label>
                  ))}
                </fieldset>
                <button className="primary wide">Join order</button>
              </form>
            ) : group ? (
              <>
                <h2>Shared cart · ₹{group.total}</h2>
                <People group={group} change={change} />
                <h2>Choose your dishes</h2>
                {!group.menu.length && (
                  <p>No matches available under the current limits.</p>
                )}
                {group.menu.map((d) => (
                  <article className="row" key={d.id}>
                    <div>
                      <strong>
                        {d.name} · ₹{d.price}
                      </strong>
                      <small>
                        {d.veg_type} · Spice {d.spice_level}/5
                        {d.allergens.length
                          ? " · Contains " +
                            d.allergens.join(", ").replaceAll("_", " ")
                          : ""}
                      </small>
                    </div>
                    <button
                      className="usual"
                      aria-label={"Add " + d.name}
                      onClick={() => change(d.id, 1)}
                    >
                      <Plus />
                    </button>
                  </article>
                ))}
              </>
            ) : (
              <p>Connecting…</p>
            )}
          </div>
        </>
      )}
    </main>
  );
}
export function Picks({ read, add }: { read: Read; add: (x: object) => void }) {
  const [data, set] = useState<{
    title: string;
    dishes: {
      id: string;
      name: string;
      restaurant: string;
      restaurant_id: string;
      price: number;
      eta: number;
      reason: string;
      spice: number;
      allergens: string[];
    }[];
  }>();
  useEffect(() => {
    let alive = true;
    function load() {
      read<NonNullable<typeof data>>("picks")
        .then((d) => {
          if (alive) set(d);
        })
        .catch(() => {
          if (alive) set(undefined);
        });
    }
    load();
    const timer = setInterval(load, 60000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [read]);
  return data?.dishes.length ? (
    <details className="picks">
      <summary>
        {data.title} picks · {data.dishes[0]?.name} & more
      </summary>
      {data.dishes.map((d) => (
        <div className="row" key={d.id}>
          <div>
            <strong>
              {d.name} · ₹{d.price}
            </strong>
            <small>
              {d.restaurant} · {d.reason} · {d.eta} min
            </small>
            <small>
              Spice {d.spice}/5
              {d.allergens.length
                ? " · Contains " + d.allergens.join(", ").replaceAll("_", " ")
                : ""}
            </small>
          </div>
          <button
            className="usual"
            onClick={() =>
              add({
                action: "add",
                quantity: 1,
                dish_id: d.id,
                restaurant_id: d.restaurant_id,
              })
            }
          >
            <Plus />
            Add
          </button>
        </div>
      ))}
    </details>
  ) : null;
}
