"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { formatMoney } from "@/lib/money";
import { US_STATES } from "@/lib/states";
import { formatQuantity, formatUnitPrice, quantityNoun } from "@/lib/units";

type MenuItem = {
  id: string;
  category: string;
  name: string;
  priceCents: number;
  unit: string;
};

type Cycle = {
  deliveryDate: string;
  deliveryLabel: string;
  cutoffIso: string;
  cutoffLabel: string;
  orderCount: number;
  minimumOrders: number;
  confirmed: boolean;
  orderMinimumCents: number;
  menu: MenuItem[];
};

type Confirmation = {
  orderNumber: string;
  deliveryLabel: string;
  estimatedTotalCents: number;
  status?: string;
  items: Array<{ name: string; pounds: number; unit?: string; priceCents: number; lineTotalCents: number }>;
};

const CATEGORIES = ["Beef", "Pork", "Chicken", "Pet / Raw Dog Food", "Bulk Options"];

function countdownLabel(cutoffIso: string, now: number): string {
  const remaining = new Date(cutoffIso).getTime() - now;
  if (remaining <= 0) return "Cutoff reached — refreshing the next delivery cycle";
  const totalSeconds = Math.floor(remaining / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (days > 0) return `${days}d ${hours}h ${minutes}m left to order`;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s left to order`;
  return `${minutes}m ${seconds}s left to order`;
}

export function OrderApp() {
  const [cycle, setCycle] = useState<Cycle | null>(null);
  const [loadError, setLoadError] = useState("");
  const [qty, setQty] = useState<Record<string, number>>({});
  const [openCats, setOpenCats] = useState<Record<string, boolean>>({
    Beef: true,
    Pork: true,
    Chicken: true,
    "Pet / Raw Dog Food": true,
    "Bulk Options": true,
  });
  const [activeCat, setActiveCat] = useState("Beef");
  const [now, setNow] = useState(Date.now());
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    street: "",
    city: "",
    state: "OK",
    zip: "",
    notes: "",
    company: "",
  });

  async function loadCycle() {
    try {
      const response = await fetch("/api/cycle", { cache: "no-store" });
      if (!response.ok) throw new Error("load failed");
      const data = (await response.json()) as Cycle;
      setCycle(data);
      setLoadError("");
    } catch {
      setLoadError("Unable to load the order sheet. Please refresh.");
    }
  }

  useEffect(() => {
    void loadCycle();
    const poll = window.setInterval(() => void loadCycle(), 15000);
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearInterval(poll);
      window.clearInterval(tick);
    };
  }, []);

  useEffect(() => {
    if (!cycle) return;
    if (new Date(cycle.cutoffIso).getTime() <= now) {
      void loadCycle();
    }
  }, [cycle, now]);

  const subtotal = useMemo(() => {
    if (!cycle) return 0;
    return cycle.menu.reduce((sum, item) => sum + item.priceCents * (qty[item.id] ?? 0), 0);
  }, [cycle, qty]);

  const remainingMin = cycle ? Math.max(0, cycle.orderMinimumCents - subtotal) : 8500;
  const minimumMet = remainingMin === 0 && subtotal > 0;

  function setPounds(id: string, next: number) {
    setQty((current) => ({ ...current, [id]: Math.max(0, Math.min(99, next)) }));
  }

  function jumpTo(category: string) {
    setActiveCat(category);
    setOpenCats((current) => ({ ...current, [category]: true }));
    document.getElementById(`cat-${category}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!cycle) return;
    setFormError("");
    if (!minimumMet) {
      setFormError(`Please add ${formatMoney(remainingMin)} more to reach the ${formatMoney(cycle.orderMinimumCents)} minimum.`);
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...form,
          items: cycle.menu
            .map((item) => ({ itemId: item.id, pounds: qty[item.id] ?? 0 }))
            .filter((item) => item.pounds > 0),
        }),
      });
      const data = (await response.json()) as { error?: string; order?: Confirmation };
      if (!response.ok || !data.order) {
        setFormError(data.error ?? "Unable to place this order.");
        return;
      }
      setConfirmation(data.order);
      setQty({});
      void loadCycle();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setFormError("Unable to place this order. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (confirmation) {
    return (
      <main className="pb-16">
        <Header />
        <div className="shell mt-6">
          <section className="card p-5 sm:p-7">
            <p className="brand-kicker" style={{ color: "var(--gold)" }}>
              Submitted — Pending Store Approval
            </p>
            <h2 className="serif mt-2 text-3xl">Thank you, your order is in for review.</h2>
            <p className="mt-3 text-[var(--muted)]">
              Order <strong>{confirmation.orderNumber}</strong> is scheduled for{" "}
              <strong>{confirmation.deliveryLabel}</strong>, starting at 8:00 AM CT.
            </p>
            <p className="mt-3 rounded-xl bg-[#f6eee3] p-3 text-sm">
              We&apos;ll check inventory and confirm your order, or reach out with swap/substitution options if any cut
              is short.
            </p>
            <ul className="mt-5 divide-y divide-[var(--line)]">
              {confirmation.items.map((item) => (
                <li key={item.name} className="flex justify-between gap-3 py-3">
                  <span>
                    {formatQuantity(item.pounds, item.unit)} {item.name}
                    <span className="block text-sm text-[var(--muted)]">{formatUnitPrice(item.priceCents, item.unit)}</span>
                  </span>
                  <strong>{formatMoney(item.lineTotalCents)}</strong>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex justify-between text-lg">
              <span>Estimated total</span>
              <strong>{formatMoney(confirmation.estimatedTotalCents)}</strong>
            </div>
            <p className="mt-4 rounded-xl bg-[var(--sage-soft)] p-3 text-sm text-[var(--sage)]">
              Payment is collected at delivery. Per-pound cuts are billed on exact package weights. Bulk Options are
              flat bundle prices.
            </p>
            <button
              className="primary-btn mt-5"
              type="button"
              onClick={() => {
                setConfirmation(null);
                setFormError("");
              }}
            >
              Place another order
            </button>
          </section>
          <p className="mt-4 text-center text-xs text-[var(--muted)]">v2026-12-21b</p>
        </div>
      </main>
    );
  }

  return (
    <main className="pb-8">
      <Header />
      <div className="shell mt-5 space-y-4">
        {loadError ? <p className="card p-4 text-[var(--barn)]">{loadError}</p> : null}
        {cycle ? (
          <>
            <ProgressCard cycle={cycle} now={now} />
            <section className="card p-4 sm:p-5">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="brand-kicker" style={{ color: "var(--gold)" }}>
                    Order sheet
                  </p>
                  <h2 className="serif text-2xl">Choose your cuts</h2>
                </div>
                <p className="text-sm text-[var(--muted)]">Whole pounds or bundles</p>
              </div>
              <div className="cat-tabs mt-4">
                {CATEGORIES.map((category) => (
                  <button
                    key={category}
                    type="button"
                    className={activeCat === category ? "active" : ""}
                    onClick={() => jumpTo(category)}
                  >
                    {category}
                  </button>
                ))}
              </div>
              {CATEGORIES.map((category) => {
                const items = cycle.menu.filter((item) => item.category === category);
                if (items.length === 0) return null;
                const open = openCats[category] ?? true;
                return (
                  <div key={category} id={`cat-${category}`} className="mt-5 scroll-mt-4">
                    <button
                      type="button"
                      className="flex w-full items-center justify-between border-b border-[var(--line)] pb-2"
                      onClick={() => setOpenCats((current) => ({ ...current, [category]: !open }))}
                    >
                      <h3 className="serif text-xl">{category}</h3>
                      <span className="text-sm text-[var(--muted)]">{open ? "Hide" : "Show"}</span>
                    </button>
                    {category === "Bulk Options" ? (
                      <p className="mt-2 text-sm text-[var(--muted)]">
                        Flat bundle prices. Any one bulk option meets the $85 minimum.
                      </p>
                    ) : null}
                    {open
                      ? items.map((item) => {
                          const pounds = qty[item.id] ?? 0;
                          const unitLabel = quantityNoun(item.unit);
                          return (
                            <div className="item-row" key={item.id}>
                              <div>
                                <div className="font-extrabold">{item.name}</div>
                                <div className="text-sm text-[var(--muted)]">{formatUnitPrice(item.priceCents, item.unit)}</div>
                                {pounds > 0 ? (
                                  <div className="text-sm font-bold text-[var(--barn)]">
                                    {formatQuantity(pounds, item.unit)} · Line total {formatMoney(item.priceCents * pounds)}
                                  </div>
                                ) : null}
                              </div>
                              <div className="flex items-center justify-between gap-3 sm:justify-end">
                                <div className="stepper" aria-label={`${item.name} ${unitLabel}`}>
                                  <button
                                    className="step-btn"
                                    type="button"
                                    aria-label={`Remove one ${item.unit === "each" ? "bundle" : "pound"} of ${item.name}`}
                                    disabled={pounds === 0}
                                    onClick={() => setPounds(item.id, pounds - 1)}
                                  >
                                    −
                                  </button>
                                  <span className="qty">{pounds}</span>
                                  <button
                                    className="step-btn"
                                    type="button"
                                    aria-label={`Add one ${item.unit === "each" ? "bundle" : "pound"} of ${item.name}`}
                                    onClick={() => setPounds(item.id, pounds + 1)}
                                  >
                                    +
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      : null}
                  </div>
                );
              })}
              <p className="mt-4 text-sm text-[var(--muted)]">
                Payment is collected at delivery. Per-pound cuts are billed on exact package weights. Bulk Options are
                flat bundle prices.
              </p>
            </section>

            <form className="card p-4 sm:p-5" id="checkout" onSubmit={onSubmit}>
              <p className="brand-kicker" style={{ color: "var(--gold)" }}>
                Delivery details
              </p>
              <h2 className="serif text-2xl">Where should we bring it?</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="field sm:col-span-2">
                  <span>Full Name</span>
                  <input
                    required
                    autoComplete="name"
                    value={form.fullName}
                    onChange={(event) => setForm({ ...form, fullName: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Email</span>
                  <input
                    required
                    type="email"
                    autoComplete="email"
                    value={form.email}
                    onChange={(event) => setForm({ ...form, email: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Phone Number</span>
                  <input
                    required
                    type="tel"
                    autoComplete="tel"
                    value={form.phone}
                    onChange={(event) => setForm({ ...form, phone: event.target.value })}
                  />
                </label>
                <label className="field sm:col-span-2">
                  <span>Street Address</span>
                  <input
                    required
                    autoComplete="street-address"
                    value={form.street}
                    onChange={(event) => setForm({ ...form, street: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>City</span>
                  <input
                    required
                    autoComplete="address-level2"
                    value={form.city}
                    onChange={(event) => setForm({ ...form, city: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>State</span>
                  <select
                    required
                    autoComplete="address-level1"
                    value={form.state}
                    onChange={(event) => setForm({ ...form, state: event.target.value })}
                  >
                    {US_STATES.map((state) => (
                      <option key={state} value={state}>
                        {state}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>ZIP Code</span>
                  <input
                    required
                    autoComplete="postal-code"
                    inputMode="numeric"
                    value={form.zip}
                    onChange={(event) => setForm({ ...form, zip: event.target.value })}
                  />
                </label>
                <label className="field sm:col-span-2">
                  <span>Delivery / Gate Notes (optional)</span>
                  <textarea
                    placeholder="Cooler on porch, gate code, dogs in yard…"
                    value={form.notes}
                    onChange={(event) => setForm({ ...form, notes: event.target.value })}
                  />
                </label>
                <input
                  className="hidden"
                  tabIndex={-1}
                  autoComplete="off"
                  value={form.company}
                  onChange={(event) => setForm({ ...form, company: event.target.value })}
                  aria-hidden="true"
                />
              </div>
              {formError ? <p className="mt-3 font-bold text-[var(--barn)]">{formError}</p> : null}
              <button className="primary-btn mt-4 w-full" type="submit" disabled={submitting || !minimumMet}>
                {submitting ? "Submitting…" : "Submit order"}
              </button>
              <p className="mt-3 text-center text-sm text-[var(--muted)]">
                Submitting sends your order for store approval. We&apos;ll confirm inventory or reach out with swap
                options if a cut is short.
              </p>
              <p className="mt-1 text-center text-sm text-[var(--muted)]">
                Pay at delivery · Estimated total {formatMoney(subtotal)}
              </p>
            </form>
          </>
        ) : (
          <p className="card p-4">Loading this Thursday’s order sheet…</p>
        )}
        <p className="text-center text-sm text-[var(--muted)]">
          Dunagan-Farms Meat Market & Mercantile · Guthrie, OK ·{" "}
          <Link className="underline" href="/admin">
            Owner login
          </Link>
        </p>
        <p className="pb-24 text-center text-xs text-[var(--muted)]">v2026-12-21b</p>
      </div>

      {cycle ? (
        <div className="sticky-total">
          <div className="shell">
            <div className="sticky-inner">
              <div>
                <div className="text-sm opacity-80">Estimated total</div>
                <div className="text-2xl font-extrabold">{formatMoney(subtotal)}</div>
                <div className="text-sm">
                  {minimumMet
                    ? `${formatMoney(cycle.orderMinimumCents)} minimum met`
                    : `${formatMoney(remainingMin)} left to reach the ${formatMoney(cycle.orderMinimumCents)} minimum`}
                </div>
              </div>
              <button
                className="primary-btn"
                type="button"
                onClick={() => document.getElementById("checkout")?.scrollIntoView({ behavior: "smooth" })}
              >
                Review & submit
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}

function Header() {
  return (
    <header className="brand-bar">
      <div className="shell">
        <p className="brand-kicker">Dunagan-Farms Meat Market & Mercantile · Guthrie, OK</p>
        <h1 className="serif">Dunagan-Farms Biweekly Delivery Order</h1>
        <p className="delivery-chip">
          Delivery every other Thursday starting at 8:00 AM CT • Pay at delivery • $85 order minimum • 5-order
          delivery minimum
        </p>
      </div>
    </header>
  );
}

function ProgressCard({ cycle, now }: { cycle: Cycle; now: number }) {
  const needed = Math.max(0, cycle.minimumOrders - cycle.orderCount);
  const width = Math.min(100, (cycle.orderCount / cycle.minimumOrders) * 100);
  const shortDate = cycle.deliveryLabel.replace(/, \d{4}$/, "");
  return (
    <section className="card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="brand-kicker" style={{ color: "var(--gold)" }}>
            Now accepting orders
          </p>
          <h2 className="serif text-2xl">{cycle.deliveryLabel}</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">Delivery starts at 8:00 AM CT</p>
        </div>
        {cycle.confirmed ? (
          <span className="badge-ok">Delivery Confirmed! ({cycle.orderCount} orders placed)</span>
        ) : null}
      </div>
      <div className="progress-track mt-4">
        <div className={`progress-fill ${cycle.confirmed ? "confirmed" : ""}`} style={{ width: `${width}%` }} />
      </div>
      <p className="mt-3 font-bold">
        {cycle.confirmed
          ? `Delivery Confirmed! (${cycle.orderCount} orders placed)`
          : `${cycle.orderCount} of ${cycle.minimumOrders} orders placed for ${shortDate} — ${needed} more needed to confirm delivery`}
      </p>
      <p className="mt-2 text-sm text-[var(--muted)]">
        Order cutoff: {cycle.cutoffLabel}
        <span className="mt-1 block font-bold text-[var(--ink)]">{countdownLabel(cycle.cutoffIso, now)}</span>
      </p>
    </section>
  );
}
