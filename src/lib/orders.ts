import { randomBytes } from "node:crypto";
import { asDateString, getMenuItems, getSettings, type MenuItem } from "./catalog";
import { sql, withTransaction } from "./db";
import { cutoffInstant, formatLongDate, openDeliveryDate } from "./schedule";
import { formatQuantity, normalizeUnit, type SaleUnit } from "./units";

export type OrderLineInput = {
  itemId: string;
  pounds: number;
};

export type CustomerInput = {
  fullName: string;
  email: string;
  phone: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  notes: string;
};

export type PublicCycle = {
  deliveryDate: string;
  deliveryLabel: string;
  cutoffIso: string;
  cutoffLabel: string;
  orderCount: number;
  minimumOrders: number;
  confirmed: boolean;
  orderMinimumCents: number;
  menu: Array<Pick<MenuItem, "id" | "category" | "name" | "priceCents" | "unit">>;
};

export const ORDER_STATUSES = ["pending_review", "needs_swap", "confirmed", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending_review: "Pending Review",
  needs_swap: "Needs Swap / Sub",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
};

export function isOrderStatus(value: string): value is OrderStatus {
  return (ORDER_STATUSES as readonly string[]).includes(value);
}

export function isActiveStatus(status: string): boolean {
  return status !== "cancelled";
}

export type PlacedOrder = {
  orderNumber: string;
  deliveryDate: string;
  deliveryLabel: string;
  estimatedTotalCents: number;
  status: OrderStatus;
  items: Array<{
    name: string;
    pounds: number;
    unit: SaleUnit;
    priceCents: number;
    lineTotalCents: number;
  }>;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ZIP_RE = /^\d{5}(-\d{4})?$/;
const STATE_RE = /^[A-Z]{2}$/;

function clean(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}

function digits(value: string): string {
  return value.replace(/\D/g, "");
}

export function parseCustomer(body: Record<string, unknown>): { customer?: CustomerInput; error?: string } {
  const customer: CustomerInput = {
    fullName: clean(body.fullName, 120),
    email: clean(body.email, 160).toLowerCase(),
    phone: clean(body.phone, 40),
    street: clean(body.street, 160),
    city: clean(body.city, 80),
    state: clean(body.state, 2).toUpperCase() || "OK",
    zip: clean(body.zip, 10),
    notes: typeof body.notes === "string" ? body.notes.trim().slice(0, 1000) : "",
  };
  if (customer.fullName.length < 2) return { error: "Please enter your full name." };
  if (!EMAIL_RE.test(customer.email)) return { error: "Please enter a valid email address." };
  if (digits(customer.phone).length < 10) return { error: "Please enter a valid phone number." };
  if (customer.street.length < 3) return { error: "Please enter your street address." };
  if (customer.city.length < 2) return { error: "Please enter your city." };
  if (!STATE_RE.test(customer.state)) return { error: "Please enter a two-letter state." };
  if (!ZIP_RE.test(customer.zip)) return { error: "Please enter a valid ZIP code." };
  return { customer };
}

export function parseLines(body: Record<string, unknown>): { lines?: OrderLineInput[]; error?: string } {
  if (!Array.isArray(body.items)) return { error: "Please choose at least one item." };
  if (body.items.length > 50) return { error: "Too many items in this order." };
  const lines: OrderLineInput[] = [];
  const seen = new Set<string>();
  for (const raw of body.items) {
    if (!raw || typeof raw !== "object") return { error: "Each item needs a quantity." };
    const item = raw as Record<string, unknown>;
    const itemId = typeof item.itemId === "string" ? item.itemId.trim() : "";
    const pounds = typeof item.pounds === "number" ? item.pounds : Number(item.pounds);
    if (!itemId) return { error: "Each item needs a valid cut." };
    if (!Number.isInteger(pounds) || pounds < 0 || pounds > 99) {
      return { error: "Quantities must be whole numbers from 0 to 99." };
    }
    if (pounds === 0) continue;
    if (seen.has(itemId)) return { error: "Each cut can only appear once." };
    seen.add(itemId);
    lines.push({ itemId, pounds });
  }
  if (lines.length === 0) return { error: "Please add at least one item." };
  return { lines };
}

export async function getPublicCycle(now = new Date()): Promise<PublicCycle> {
  const settings = await getSettings();
  const deliveryDate = openDeliveryDate(settings.anchorDeliveryDate, now);
  const countRows = await sql<{ count: string | number }>(
    "select count(*)::int as count from orders where delivery_date = $1 and status <> 'cancelled'",
    [deliveryDate],
  );
  const orderCount = Number(countRows[0]?.count ?? 0);
  const menu = (await getMenuItems(false)).map((item) => ({
    id: item.id,
    category: item.category,
    name: item.name,
    priceCents: item.priceCents,
    unit: item.unit,
  }));
  const cutoff = cutoffInstant(deliveryDate);
  return {
    deliveryDate,
    deliveryLabel: formatLongDate(deliveryDate),
    cutoffIso: cutoff.toISOString(),
    cutoffLabel: new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Chicago",
      weekday: "long",
      month: "long",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    }).format(cutoff),
    orderCount,
    minimumOrders: settings.deliveryMinimumOrders,
    confirmed: orderCount >= settings.deliveryMinimumOrders,
    orderMinimumCents: settings.orderMinimumCents,
    menu,
  };
}

export async function placeOrder(
  customer: CustomerInput,
  lines: OrderLineInput[],
  now = new Date(),
): Promise<{ order?: PlacedOrder; error?: string; status?: number }> {
  const settings = await getSettings();
  const deliveryDate = openDeliveryDate(settings.anchorDeliveryDate, now);
  if (cutoffInstant(deliveryDate).getTime() <= now.getTime()) {
    return { error: "Ordering for this delivery has closed. Please refresh for the next Thursday.", status: 409 };
  }

  const menu = await getMenuItems(true);
  const byId = new Map(menu.map((item) => [item.id, item]));
  const priced: PlacedOrder["items"] = [];
  let total = 0;
  for (const line of lines) {
    const item = byId.get(line.itemId);
    if (!item || !item.available) {
      return { error: "One of the selected cuts is no longer available. Please refresh and try again.", status: 409 };
    }
    const lineTotal = item.priceCents * line.pounds;
    total += lineTotal;
    priced.push({
      name: item.name,
      pounds: line.pounds,
      unit: item.unit,
      priceCents: item.priceCents,
      lineTotalCents: lineTotal,
    });
  }
  if (total < settings.orderMinimumCents) {
    return {
      error: `Orders must total at least $${(settings.orderMinimumCents / 100).toFixed(2)}.`,
      status: 400,
    };
  }

  const orderId = randomBytes(16).toString("hex");
  const orderNumber = await withTransaction(async (query) => {
    const existing = await query<{ order_number: string }>(
      "select order_number from orders where delivery_date = $1",
      [deliveryDate],
    );
    const sequence =
      existing.reduce((max, row) => {
        const suffix = Number(row.order_number.split("-").pop());
        return Number.isFinite(suffix) ? Math.max(max, suffix) : max;
      }, 0) + 1;
    const number = `DF-${deliveryDate.replaceAll("-", "")}-${String(sequence).padStart(4, "0")}`;
    await query(
      `insert into orders (
        id, order_number, delivery_date, full_name, email, phone, street, city, state, zip, notes, estimated_total_cents, status, admin_note
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
      [
        orderId,
        number,
        deliveryDate,
        customer.fullName,
        customer.email,
        customer.phone,
        customer.street,
        customer.city,
        customer.state,
        customer.zip,
        customer.notes,
        total,
        "pending_review",
        "",
      ],
    );
    for (const line of lines) {
      const item = byId.get(line.itemId)!;
      await query(
        `insert into order_items (
          id, order_id, item_id, item_name, category, price_cents, pounds, line_total_cents, unit
        ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          randomBytes(16).toString("hex"),
          orderId,
          item.id,
          item.name,
          item.category,
          item.priceCents,
          line.pounds,
          item.priceCents * line.pounds,
          item.unit,
        ],
      );
    }
    return number;
  });

  return {
    order: {
      orderNumber,
      deliveryDate,
      deliveryLabel: formatLongDate(deliveryDate),
      estimatedTotalCents: total,
      status: "pending_review",
      items: priced,
    },
  };
}

export type AdminOrder = {
  id: string;
  orderNumber: string;
  deliveryDate: string;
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
  createdAt: string;
  items: Array<{
    itemId: string;
    name: string;
    category: string;
    pounds: number;
    unit: SaleUnit;
    priceCents: number;
    lineTotalCents: number;
  }>;
};

type OrderRow = {
  id: string;
  order_number: string;
  delivery_date: string | Date;
  full_name: string;
  email: string;
  phone: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  notes: string;
  admin_note: string;
  status: string;
  estimated_total_cents: number;
  created_at: string | Date;
};

type ItemRow = {
  order_id: string;
  item_id: string;
  item_name: string;
  category: string;
  pounds: number;
  unit: string | null;
  price_cents: number;
  line_total_cents: number;
};

export async function listOrdersForDate(deliveryDate: string): Promise<AdminOrder[]> {
  const orders = await sql<OrderRow>(
    `select id, order_number, delivery_date, full_name, email, phone, street, city, state, zip, notes,
            admin_note, status, estimated_total_cents, created_at
     from orders where delivery_date = $1 order by created_at asc`,
    [deliveryDate],
  );
  if (orders.length === 0) return [];
  const items = await sql<ItemRow>(
    `select oi.order_id, oi.item_id, oi.item_name, oi.category, oi.pounds, oi.unit, oi.price_cents, oi.line_total_cents
     from order_items oi
     join orders o on o.id = oi.order_id
     where o.delivery_date = $1
     order by oi.item_name asc`,
    [deliveryDate],
  );
  const grouped = new Map<string, AdminOrder["items"]>();
  for (const item of items) {
    const list = grouped.get(item.order_id) ?? [];
    list.push({
      itemId: item.item_id,
      name: item.item_name,
      category: item.category,
      pounds: Number(item.pounds),
      unit: normalizeUnit(item.unit),
      priceCents: Number(item.price_cents),
      lineTotalCents: Number(item.line_total_cents),
    });
    grouped.set(item.order_id, list);
  }
  return orders.map((order) => ({
    id: order.id,
    orderNumber: order.order_number,
    deliveryDate: asDateString(order.delivery_date),
    fullName: order.full_name,
    email: order.email,
    phone: order.phone,
    street: order.street,
    city: order.city,
    state: order.state,
    zip: order.zip,
    notes: order.notes,
    adminNote: order.admin_note ?? "",
    status: isOrderStatus(order.status) ? order.status : "pending_review",
    estimatedTotalCents: Number(order.estimated_total_cents),
    createdAt: new Date(order.created_at).toISOString(),
    items: grouped.get(order.id) ?? [],
  }));
}

export async function deleteOrder(orderId: string): Promise<boolean> {
  return withTransaction(async (query) => {
    await query("delete from order_items where order_id = $1", [orderId]);
    const deleted = await query<{ id: string }>("delete from orders where id = $1 returning id", [orderId]);
    return deleted.length > 0;
  });
}

export async function updateOrder(
  orderId: string,
  patch: {
    status?: OrderStatus;
    adminNote?: string;
    items?: OrderLineInput[];
  },
): Promise<{ ok?: true; error?: string; status?: number }> {
  const existing = await sql<{ id: string }>("select id from orders where id = $1", [orderId]);
  if (existing.length === 0) return { error: "Order not found.", status: 404 };

  const menu = await getMenuItems(true);
  const byId = new Map(menu.map((item) => [item.id, item]));
  const currentItems = await sql<ItemRow>(
    `select order_id, item_id, item_name, category, pounds, unit, price_cents, line_total_cents
     from order_items where order_id = $1`,
    [orderId],
  );
  const currentById = new Map(currentItems.map((item) => [item.item_id, item]));

  let nextItems:
    | Array<{
        itemId: string;
        name: string;
        category: string;
        priceCents: number;
        pounds: number;
        unit: SaleUnit;
        lineTotalCents: number;
      }>
    | undefined;

  if (patch.items) {
    if (patch.items.length === 0) return { error: "An order needs at least one cut.", status: 400 };
    nextItems = [];
    let total = 0;
    for (const line of patch.items) {
      const previous = currentById.get(line.itemId);
      const menuItem = byId.get(line.itemId);
      if (!previous && !menuItem) {
        return { error: "One of the selected cuts is not on the menu.", status: 400 };
      }
      const priceCents = previous ? Number(previous.price_cents) : menuItem!.priceCents;
      const name = previous ? previous.item_name : menuItem!.name;
      const category = previous ? previous.category : menuItem!.category;
      const unit = previous ? normalizeUnit(previous.unit) : menuItem!.unit;
      const lineTotalCents = priceCents * line.pounds;
      total += lineTotalCents;
      nextItems.push({
        itemId: line.itemId,
        name,
        category,
        priceCents,
        pounds: line.pounds,
        unit,
        lineTotalCents,
      });
    }
    await withTransaction(async (query) => {
      await query("delete from order_items where order_id = $1", [orderId]);
      for (const item of nextItems!) {
        await query(
          `insert into order_items (
            id, order_id, item_id, item_name, category, price_cents, pounds, line_total_cents, unit
          ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [
            randomBytes(16).toString("hex"),
            orderId,
            item.itemId,
            item.name,
            item.category,
            item.priceCents,
            item.pounds,
            item.lineTotalCents,
            item.unit,
          ],
        );
      }
      await query("update orders set estimated_total_cents = $1 where id = $2", [total, orderId]);
    });
  }

  if (patch.status) {
    await sql("update orders set status = $1 where id = $2", [patch.status, orderId]);
  }
  if (typeof patch.adminNote === "string") {
    await sql("update orders set admin_note = $1 where id = $2", [patch.adminNote.slice(0, 1000), orderId]);
  }
  return { ok: true };
}

export function formatOrderItem(item: { name: string; pounds: number; unit?: string | null }): string {
  return `${formatQuantity(item.pounds, item.unit)} ${item.name}`;
}

export function csvEscape(value: string): string {
  const needsQuotes = /[",\n\r]/.test(value) || /^[=+\-@]/.test(value);
  const escaped = value.replaceAll('"', '""');
  return needsQuotes ? `"${escaped}"` : escaped;
}
