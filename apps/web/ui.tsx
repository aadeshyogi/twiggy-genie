import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  centers,
  preferences,
  type ProfileInput,
  type ChatCart,
  type Choice,
} from "@twiggy/contracts";
import { X, Check, Clock3 } from "lucide-react";

export function Bowl() {
  return (
    <svg
      className="bowl"
      viewBox="0 0 120 100"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="4"
      strokeLinecap="round"
    >
      <path d="M42 31Q32 24 43 14M59 28Q48 19 62 7M75 31Q67 25 77 17M86 43L107 17M93 44L115 26" />
      <path fill="currentColor" d="M15 45Q17 81 51 86H69Q103 81 105 45Z" />
      <path d="M43 91H77" />
      <path stroke="white" d="M42 59v4m35-4v4m-24 5q7 9 14 0" />
      <path d="M10 22v14M3 29h14m90 45v10m-5-5h10" stroke="#ffb33c" />
    </svg>
  );
}
export function Brand() {
  return (
    <strong className="brand">
      <Bowl />
      Twiggy <em>Genie</em>
    </strong>
  );
}
export function Sheet({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section>
        <header>
          <h2>{title}</h2>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </section>
    </dialog>
  );
}
export function Fields({ profile: p }: { profile?: ProfileInput }) {
  return (
    <>
      <label>
        Delivery city
        <select name="city" defaultValue={p?.city}>
          {Object.keys(centers).map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <label>
        Street address
        <input
          required
          name="address"
          maxLength={300}
          defaultValue={p?.address ?? ""}
          autoComplete="street-address"
        />
      </label>
      <div className="pair">
        <label>
          Diet
          <select name="diet" defaultValue={p?.diet}>
            {preferences.shape.diet.options.map((v, i) => (
              <option value={v} key={v}>
                {["Vegetarian", "Non-vegetarian", "Jain", "Eggetarian"][i]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Budget (₹)
          <input
            type="number"
            name="budget"
            placeholder="No limit"
            min="1"
            max="2147483647"
            defaultValue={p?.budget ?? ""}
          />
        </label>
      </div>
      <fieldset>
        <legend>Allergens to avoid</legend>
        {[
          "dairy",
          "egg",
          "gluten",
          "peanut",
          "shellfish",
          "soy",
          "tree_nut",
        ].map((x) => (
          <label key={x}>
            <input
              type="checkbox"
              name="allergens"
              value={x}
              defaultChecked={p?.allergens.some((a) => a === x)}
            />
            {x.replace("_", " ")}
          </label>
        ))}
      </fieldset>
    </>
  );
}
export function values(form: HTMLFormElement) {
  const f = new FormData(form);
  return {
    ...Object.fromEntries(f),
    allergens: f.getAll("allergens"),
    budget: Number(f.get("budget")) || null,
  };
}
export function Info({
  dish: d,
}: {
  dish: Pick<
    Choice,
    "veg_type" | "allergens" | "spice_level" | "jain_friendly"
  >;
}) {
  return (
    <small>
      {d.veg_type}
      {d.jain_friendly ? " · Jain" : ""} · Spice {d.spice_level}/5
      {d.allergens.length
        ? " · Contains " + d.allergens.join(", ").replaceAll("_", " ")
        : ""}
    </small>
  );
}
export function Total({ cart: c }: { cart: ChatCart }) {
  return (
    <div className="total">
      <div>
        Items ₹{c.subtotal} + fees ₹{c.fees}
        <b>₹{c.total}</b>
      </div>
      <small>
        <Clock3 />
        {c.eta_minutes} min · {c.delivery.address}, {c.delivery.city}
      </small>
    </div>
  );
}
export function Preview({
  event,
  stage,
  send,
}: {
  event: { cart: ChatCart; expires: string; secondRequired: boolean };
  stage: number;
  send?: (s: string) => void;
}) {
  const [now, time] = useState(Date.now);
  useEffect(() => {
    if (!send) return;
    const t = setInterval(() => time(Date.now()), 1000);
    return () => clearInterval(t);
  }, [send]);
  const left = Math.ceil((Date.parse(event.expires) - now) / 1000);
  return (
    <article className="preview">
      <strong>{event.cart.restaurant?.name}</strong>
      {event.cart.lines.map((l) => (
        <div key={l.id} className="line">
          <b>
            {l.quantity} × {l.name} · ₹{l.line_total}
          </b>
          <Info dish={l} />
        </div>
      ))}
      <Total cart={event.cart} />
      {send &&
        (left > 0 ? (
          <>
            <p>
              {stage === 2
                ? "Second approval required"
                : event.secondRequired
                  ? "Over ₹2,000 · Two approvals required"
                  : "Review your order"}{" "}
              · {left}s left
            </p>
            <div className="row">
              <button
                key={stage}
                className="primary"
                onClick={() => send("yes")}
              >
                <Check />
                {stage === 2
                  ? "Confirm again"
                  : event.secondRequired
                    ? "Approve step 1"
                    : "Confirm order"}
              </button>
              <button onClick={() => send("no")}>Decline</button>
            </div>
          </>
        ) : (
          <button onClick={() => send("preview")}>
            Expired · Refresh preview
          </button>
        ))}
    </article>
  );
}
export type Order = {
  id: string;
  status: string;
  snapshot: ChatCart;
  createdAt: string;
  events: { at: string; status: string }[];
};
export const readable = (v: string) => v.toLowerCase().replaceAll("_", " ");
export function Timeline({ o, cancel }: { o: Order; cancel: () => void }) {
  return (
    <article>
      <small>
        {new Date(o.createdAt).toLocaleString()} · #{o.id.slice(0, 8)}
      </small>
      <h3>
        {o.snapshot.restaurant?.name} · ₹{o.snapshot.total}
      </h3>
      {o.snapshot.lines.map((l) => (
        <div key={l.id}>
          {l.quantity} × {l.name}
        </div>
      ))}
      <ol>
        {(o.status === "CANCELLED"
          ? o.events.map((e) => e.status)
          : ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]
        ).map((s) => {
          const e = o.events.find((x) => x.status === s);
          return (
            <li key={s} className={e ? "reached" : ""}>
              {readable(s)}{" "}
              {e && <small>{new Date(e.at).toLocaleTimeString()}</small>}
            </li>
          );
        })}
      </ol>
      {["PLACED", "ACCEPTED"].includes(o.status) && (
        <button onClick={cancel}>Cancel order</button>
      )}
    </article>
  );
}
