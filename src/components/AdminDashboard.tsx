"use client";

import { useEffect, useMemo, useState } from "react";
import { formatMoney } from "@/lib/money";
import { formatQuantity, formatUnitPrice } from "@/lib/units";

type MenuItem = {
  id: string;
  category: string;
  name: string;
  priceCents: number;
  available: boolean;
  unit: string;
};

type OrderStatus = "pending_review" | "needs_swap" | "confirmed" | "cancelled";

type OrderItem = {
  itemId: string;
  name: string;
  category: string;
  pounds: number;
  unit: string;
  priceCents: number;
  lineTotalCents: number;
};

type Order = {
  id: string;
  orderNumber: string;
  fullName: string;
  email: string;
  phone: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  notes: string;
  adminNote: string;
  status: OrderStatus;
  estimatedTotalCents: number;
  items: OrderItem[];
};

type Overview = {
  openDeliveryDate: string;
  selectedDeliveryDate: string;
  selectedDeliveryLabel: string;
  orderCount: number;
  minimumOrders: number;
  confirmed: boolean;
  estimatedRevenueCents: number;
  statusCounts: Record<OrderStatus, number>;
  anchorDeliveryDate: string;
  cycleDates: string[];
  orders: Order[];
  packingList: Array<{ itemId: string; name: string; category: string; pounds: number; unit: string; orderCount: number }>;
  menu: MenuItem[];
};

const STATUS_OPTIONS: Array<{ id: OrderStatus; label: string }> = [
  { id: "pending_review", label: "Pending Review" },
  { id: "needs_swap", label: "Needs Swap / Sub" },
  { id: "confirmed", label: "Confirmed" },
  { id: "cancelled", label: "Cancelled" },
];

export function AdminDashboard() {
  const [tab, setTab] = useState<"orders" | "packing" | "settings">("orders");
  const [deliveryDate, setDeliveryDate] = useState("");
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [anchor, setAnchor] = useState("");
  const [menuDraft, setMenuDraft] = useState<MenuItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");

  async function load(date?: string) {
    const query = date ? `?deliveryDate=${encodeURIComponent(date)}` : "";
    const response = await fetch(`/api/admin/overview${query}`, { cache: "no-store" });
    if (response.status === 401) {
      window.location.reload();
      return;
    }
    if (!response.ok) {
      setError("Unable to load the dashboard.");
      return;
    }
    const overview = (await response.json()) as Overview;
    setData(overview);
    setDeliveryDate(overview.selectedDeliveryDate);
    setAnchor(overview.anchorDeliveryDate);
    setMenuDraft(overview.menu);
    setError("");
  }

  useEffect(() => {
    void load();
  }, []);

  const needed = data ? Math.max(0, data.minimumOrders - data.orderCount) : 0;

  const groupedPacking = useMemo(() => {
    const groups = new Map<string, Overview["packingList"]>();
    for (const row of data?.packingList ?? []) {
      const list = groups.get(row.category) ?? [];
      list.push(row);
      groups.set(row.category, list);
    }
    return [...groups.entries()];
  }, [data]);

  async function patchOrder(id: string, body: Record<string, unknown>) {
    const response = await fetch(`/api/admin/orders/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(payload.error ?? "Unable to update that order.");
      return false;
    }
    setNotice("Order updated.");
    await load(deliveryDate);
    return true;
  }

  async function cancelOrder(id: string) {
    if (!window.confirm("Mark this order as cancelled?")) return;
    await patchOrder(id, { status: "cancelled" });
  }

  async function deleteOrder(id: string) {
    if (!window.confirm("Permanently delete this order?")) return;
    const response = await fetch(`/api/admin/orders/${id}`, { method: "DELETE" });
    if (!response.ok) {
      setError("Unable to delete that order.");
      return;
    }
    await load(deliveryDate);
  }

  async function saveSettings() {
    setSaving(true);
    setNotice("");
    const response = await fetch("/api/admin/settings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        anchorDeliveryDate: anchor,
        items: menuDraft.map((item) => ({
          id: item.id,
          priceCents: item.priceCents,
          available: item.available,
        })),
      }),
    });
    const body = (await response.json()) as { error?: string };
    setSaving(false);
    if (!response.ok) {
      setError(body.error ?? "Unable to save settings.");
      return;
    }
    setNotice("Settings saved.");
    await load(deliveryDate);
  }

  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" });
    window.location.reload();
  }

  return (
    <main className="pb-16">
      <header className="brand-bar">
        <div className="shell" style={{ width: "min(980px, calc(100% - 24px))" }}>
          <p className="brand-kicker">Dunagan-Farms · Owner dashboard</p>
          <h1 className="serif">Delivery orders</h1>
          <p className="delivery-chip">Review orders, handle swaps, packing totals, CSV export, and menu settings.</p>
        </div>
      </header>
      <div className="mx-auto mt-5 space-y-4 px-3" style={{ width: "min(980px, 100%)" }}>
        {error ? <p className="card p-4 text-[var(--barn)]">{error}</p> : null}
        {notice ? <p className="card p-4 text-[var(--ok)]">{notice}</p> : null}
        {data ? (
          <>
            <section className="card p-4 sm:p-5">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <label className="field min-w-[220px] flex-1">
                  <span>Delivery Thursday</span>
                  <select
                    value={deliveryDate}
                    onChange={(event) => {
                      const next = event.target.value;
                      setDeliveryDate(next);
                      void load(next);
                    }}
                  >
                    {data.cycleDates.map((date) => (
                      <option key={date} value={date}>
                        {date}
                        {date === data.openDeliveryDate ? " · open cycle" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex flex-wrap gap-2">
                  <a className="ghost-btn" href={`/api/admin/export?deliveryDate=${encodeURIComponent(deliveryDate)}`}>
                    Export CSV
                  </a>
                  <button className="ghost-btn" type="button" onClick={() => void logout()}>
                    Sign out
                  </button>
                </div>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <Stat label="Active orders" value={`${data.orderCount} of ${data.minimumOrders}`} />
                <Stat
                  label="Route status"
                  value={data.confirmed ? `Confirmed (${data.orderCount})` : `${needed} more needed`}
                />
                <Stat label="Estimated revenue" value={formatMoney(data.estimatedRevenueCents)} />
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-4">
                <Stat label="Pending Review" value={String(data.statusCounts.pending_review)} />
                <Stat label="Needs Swap" value={String(data.statusCounts.needs_swap)} />
                <Stat label="Confirmed" value={String(data.statusCounts.confirmed)} />
                <Stat label="Cancelled" value={String(data.statusCounts.cancelled)} />
              </div>
              <p className="mt-3 text-sm text-[var(--muted)]">{data.selectedDeliveryLabel}</p>
            </section>

            <div className="cat-tabs">
              {(
                [
                  ["orders", "Orders"],
                  ["packing", "Packing List"],
                  ["settings", "Settings"],
                ] as const
              ).map(([id, label]) => (
                <button key={id} type="button" className={tab === id ? "active" : ""} onClick={() => setTab(id)}>
                  {label}
                </button>
              ))}
            </div>

            {tab === "orders" ? (
              <section className="space-y-3">
                {data.orders.length === 0 ? (
                  <p className="card p-4">No orders for this delivery Thursday yet.</p>
                ) : (
                  data.orders.map((order) => (
                    <OrderCard
                      key={order.id}
                      order={order}
                      menu={data.menu}
                      onSave={patchOrder}
                      onCancel={cancelOrder}
                      onDelete={deleteOrder}
                    />
                  ))
                )}
              </section>
            ) : null}

            {tab === "packing" ? (
              <section className="card p-4">
                <h2 className="serif text-2xl">Packing list</h2>
                <p className="mt-1 text-sm text-[var(--muted)]">Cancelled orders are left off this list.</p>
                {groupedPacking.length === 0 ? (
                  <p className="mt-3">Nothing to pack for this date yet.</p>
                ) : (
                  groupedPacking.map(([category, rows]) => (
                    <div key={category} className="mt-4">
                      <h3 className="font-extrabold">{category}</h3>
                      <table className="admin-table mt-2">
                        <thead>
                          <tr>
                            <th>Cut</th>
                            <th>Quantity</th>
                            <th>Orders</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((row) => (
                            <tr key={row.itemId}>
                              <td>{row.name}</td>
                              <td>{formatQuantity(row.pounds, row.unit)}</td>
                              <td>{row.orderCount}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))
                )}
              </section>
            ) : null}

            {tab === "settings" ? (
              <section className="card p-4 space-y-4">
                <label className="field">
                  <span>Anchor / next delivery Thursday</span>
                  <input type="date" value={anchor} onChange={(event) => setAnchor(event.target.value)} />
                </label>
                <p className="text-sm text-[var(--muted)]">
                  Deliveries continue every 14 days from this Thursday. The open cycle still rolls forward after each
                  Sunday noon CT cutoff.
                </p>
                <div className="space-y-3">
                  {menuDraft.map((item, index) => (
                    <div key={item.id} className="grid gap-2 rounded-xl border border-[var(--line)] p-3 sm:grid-cols-[1fr_120px_auto]">
                      <div>
                        <div className="font-extrabold">{item.name}</div>
                        <div className="text-sm text-[var(--muted)]">{item.category}</div>
                      </div>
                      <label className="field">
                        <span>{item.unit === "each" ? "$ each" : "$ / lb"}</span>
                        <input
                          inputMode="decimal"
                          value={(item.priceCents / 100).toFixed(2)}
                          onChange={(event) => {
                            const next = [...menuDraft];
                            const cents = Math.round(Number(event.target.value) * 100);
                            next[index] = { ...item, priceCents: Number.isFinite(cents) ? cents : item.priceCents };
                            setMenuDraft(next);
                          }}
                        />
                      </label>
                      <label className="flex items-center gap-2 text-sm font-bold">
                        <input
                          type="checkbox"
                          checked={item.available}
                          onChange={(event) => {
                            const next = [...menuDraft];
                            next[index] = { ...item, available: event.target.checked };
                            setMenuDraft(next);
                          }}
                        />
                        Available
                      </label>
                    </div>
                  ))}
                </div>
                <button className="primary-btn" type="button" disabled={saving} onClick={() => void saveSettings()}>
                  {saving ? "Saving…" : "Save settings"}
                </button>
              </section>
            ) : null}
          </>
        ) : (
          <p className="card p-4">Loading dashboard…</p>
        )}
      </div>
    </main>
  );
}

function OrderCard({
  order,
  menu,
  onSave,
  onCancel,
  onDelete,
}: {
  order: Order;
  menu: MenuItem[];
  onSave: (id: string, body: Record<string, unknown>) => Promise<boolean>;
  onCancel: (id: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [status, setStatus] = useState<OrderStatus>(order.status);
  const [adminNote, setAdminNote] = useState(order.adminNote);
  const [editing, setEditing] = useState(false);
  const [qty, setQty] = useState<Record<string, number>>(() =>
    Object.fromEntries(order.items.map((item) => [item.itemId, item.pounds])),
  );
  const [swapId, setSwapId] = useState(menu[0]?.id ?? "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setStatus(order.status);
    setAdminNote(order.adminNote);
    setQty(Object.fromEntries(order.items.map((item) => [item.itemId, item.pounds])));
  }, [order]);

  const draftItems = useMemo(() => {
    const ids = new Set([...order.items.map((item) => item.itemId), ...Object.keys(qty)]);
    return [...ids]
      .map((itemId) => {
        const existing = order.items.find((item) => item.itemId === itemId);
        const menuItem = menu.find((item) => item.id === itemId);
        const pounds = qty[itemId] ?? 0;
        const priceCents = existing?.priceCents ?? menuItem?.priceCents ?? 0;
        return {
          itemId,
          name: existing?.name ?? menuItem?.name ?? itemId,
          pounds,
          unit: existing?.unit ?? menuItem?.unit ?? "lb",
          priceCents,
          lineTotalCents: priceCents * pounds,
        };
      })
      .filter((item) => item.pounds > 0 || editing);
  }, [editing, menu, order.items, qty]);

  const draftTotal = draftItems.reduce((sum, item) => sum + item.lineTotalCents, 0);

  async function saveReview() {
    setSaving(true);
    await onSave(order.id, { status, adminNote });
    setSaving(false);
  }

  async function saveItems() {
    setSaving(true);
    const items = Object.entries(qty)
      .map(([itemId, pounds]) => ({ itemId, pounds }))
      .filter((item) => item.pounds > 0);
    const ok = await onSave(order.id, { status, adminNote, items });
    setSaving(false);
    if (ok) setEditing(false);
  }

  return (
    <article className="card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="serif text-xl">{order.fullName}</h2>
          <p className="text-sm text-[var(--muted)]">{order.orderNumber}</p>
        </div>
        <div className="text-right">
          <span className={`status-pill status-${order.status}`}>
            {STATUS_OPTIONS.find((option) => option.id === order.status)?.label}
          </span>
          <div className="mt-1 font-extrabold">{formatMoney(editing ? draftTotal : order.estimatedTotalCents)}</div>
        </div>
      </div>
      <p className="mt-2 text-sm">
        {order.phone} · {order.email}
      </p>
      <p className="text-sm">
        {order.street}, {order.city}, {order.state} {order.zip}
      </p>
      {order.notes ? <p className="mt-1 text-sm text-[var(--muted)]">Customer notes: {order.notes}</p> : null}

      {!editing ? (
        <ul className="mt-3 text-sm">
          {order.items.map((item) => (
            <li key={item.itemId}>
              {formatQuantity(item.pounds, item.unit)} {item.name} · {formatMoney(item.lineTotalCents)}
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-3 space-y-2">
          {draftItems.map((item) => (
            <div key={item.itemId} className="flex items-center justify-between gap-3 rounded-xl bg-[#f6eee3] px-3 py-2">
              <div>
                <div className="font-bold">{item.name}</div>
                <div className="text-sm text-[var(--muted)]">
                  {formatQuantity(item.pounds, item.unit)} · {formatMoney(item.lineTotalCents)}
                </div>
              </div>
              <div className="stepper">
                <button
                  className="step-btn"
                  type="button"
                  onClick={() => setQty((current) => ({ ...current, [item.itemId]: Math.max(0, (current[item.itemId] ?? 0) - 1) }))}
                >
                  −
                </button>
                <span className="qty">{item.pounds}</span>
                <button
                  className="step-btn"
                  type="button"
                  onClick={() => setQty((current) => ({ ...current, [item.itemId]: Math.min(99, (current[item.itemId] ?? 0) + 1) }))}
                >
                  +
                </button>
              </div>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <select className="rounded-xl border border-[var(--line)] bg-white px-3 py-2" value={swapId} onChange={(event) => setSwapId(event.target.value)}>
              {menu.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} · {formatUnitPrice(item.priceCents, item.unit)}
                </option>
              ))}
            </select>
            <button
              className="ghost-btn"
              type="button"
              onClick={() => setQty((current) => ({ ...current, [swapId]: Math.max(1, current[swapId] ?? 0) }))}
            >
              Add / swap in cut
            </button>
          </div>
        </div>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="field">
          <span>Status</span>
          <select value={status} onChange={(event) => setStatus(event.target.value as OrderStatus)}>
            {STATUS_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field sm:col-span-2">
          <span>Internal / swap note</span>
          <textarea
            placeholder="Short on Ribeye — offered NY Strip swap"
            value={adminNote}
            onChange={(event) => setAdminNote(event.target.value)}
          />
        </label>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button className="primary-btn" type="button" disabled={saving} onClick={() => void saveReview()}>
          Save status & note
        </button>
        {editing ? (
          <>
            <button className="primary-btn" type="button" disabled={saving} onClick={() => void saveItems()}>
              Save item changes
            </button>
            <button className="ghost-btn" type="button" onClick={() => setEditing(false)}>
              Cancel edit
            </button>
          </>
        ) : (
          <button className="ghost-btn" type="button" onClick={() => setEditing(true)}>
            Edit quantities / swap items
          </button>
        )}
        <button className="ghost-btn" type="button" onClick={() => void onCancel(order.id)}>
          Cancel order
        </button>
        <button className="ghost-btn" type="button" onClick={() => void onDelete(order.id)}>
          Delete order
        </button>
      </div>
    </article>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-[#f6eee3] p-3">
      <div className="text-sm text-[var(--muted)]">{label}</div>
      <div className="text-lg font-extrabold">{value}</div>
    </div>
  );
}
