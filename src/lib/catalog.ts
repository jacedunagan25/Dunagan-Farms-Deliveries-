import { sql } from "./db";

import { normalizeUnit, type SaleUnit } from "./units";

export const CATEGORIES = ["Beef", "Pork", "Chicken", "Pet / Raw Dog Food", "Bulk Options"] as const;
export type Category = (typeof CATEGORIES)[number];

export type MenuItem = {
  id: string;
  category: string;
  name: string;
  priceCents: number;
  available: boolean;
  sortOrder: number;
  unit: SaleUnit;
};

export type Settings = {
  anchorDeliveryDate: string;
  orderMinimumCents: number;
  deliveryMinimumOrders: number;
};

type MenuRow = {
  id: string;
  category: string;
  name: string;
  price_cents: number;
  available: boolean;
  sort_order: number;
  unit: string | null;
};

type SettingsRow = {
  anchor_delivery_date: string | Date;
  order_minimum_cents: number;
  delivery_minimum_orders: number;
};

function asYmd(value: string | Date): string {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  return String(value).slice(0, 10);
}

export async function getSettings(): Promise<Settings> {
  const rows = await sql<SettingsRow>(
    "select anchor_delivery_date, order_minimum_cents, delivery_minimum_orders from settings where id = 1",
  );
  const row = rows[0];
  if (!row) {
    return {
      anchorDeliveryDate: "2027-01-07",
      orderMinimumCents: 8500,
      deliveryMinimumOrders: 5,
    };
  }
  return {
    anchorDeliveryDate: asYmd(row.anchor_delivery_date),
    orderMinimumCents: Number(row.order_minimum_cents),
    deliveryMinimumOrders: Number(row.delivery_minimum_orders),
  };
}

export async function getMenuItems(includeUnavailable = false): Promise<MenuItem[]> {
  const rows = await sql<MenuRow>(
    includeUnavailable
      ? "select id, category, name, price_cents, available, sort_order, unit from menu_items order by sort_order asc"
      : "select id, category, name, price_cents, available, sort_order, unit from menu_items where available = true order by sort_order asc",
  );
  return rows.map((row) => ({
    id: row.id,
    category: row.category,
    name: row.name,
    priceCents: Number(row.price_cents),
    available: Boolean(row.available),
    sortOrder: Number(row.sort_order),
    unit: normalizeUnit(row.unit),
  }));
}

export function asDateString(value: string | Date): string {
  return asYmd(value);
}
