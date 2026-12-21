import { json } from "@/lib/http";
import { requestIsAdmin } from "@/lib/admin-auth";
import { getMenuItems, getSettings } from "@/lib/catalog";
import { isActiveStatus, listOrdersForDate } from "@/lib/orders";
import {
  formatLongDate,
  isThursday,
  openDeliveryDate,
  parseYmd,
  upcomingDeliveryDates,
} from "@/lib/schedule";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!(await requestIsAdmin(request))) {
    return json({ error: "Admin sign-in required." }, 401);
  }

  const settings = await getSettings();
  const openDate = openDeliveryDate(settings.anchorDeliveryDate);
  const url = new URL(request.url);
  const requested = url.searchParams.get("deliveryDate")?.trim() ?? "";
  const deliveryDate = parseYmd(requested) && isThursday(requested) ? requested : openDate;

  const orders = await listOrdersForDate(deliveryDate);
  const activeOrders = orders.filter((order) => isActiveStatus(order.status));
  const revenue = activeOrders.reduce((sum, order) => sum + order.estimatedTotalCents, 0);
  const statusCounts = {
    pending_review: orders.filter((order) => order.status === "pending_review").length,
    needs_swap: orders.filter((order) => order.status === "needs_swap").length,
    confirmed: orders.filter((order) => order.status === "confirmed").length,
    cancelled: orders.filter((order) => order.status === "cancelled").length,
  };
  const packingMap = new Map<
    string,
    { itemId: string; name: string; category: string; pounds: number; unit: string; orderCount: number }
  >();
  for (const order of activeOrders) {
    for (const item of order.items) {
      const current = packingMap.get(item.itemId) ?? {
        itemId: item.itemId,
        name: item.name,
        category: item.category,
        pounds: 0,
        unit: item.unit,
        orderCount: 0,
      };
      current.pounds += item.pounds;
      current.orderCount += 1;
      packingMap.set(item.itemId, current);
    }
  }

  const dateRows = await sql<{ delivery_date: string | Date }>(
    "select distinct delivery_date from orders order by delivery_date asc",
  );
  const cycleDates = new Set(upcomingDeliveryDates(settings.anchorDeliveryDate));
  for (const row of dateRows) {
    const value = typeof row.delivery_date === "string" ? row.delivery_date.slice(0, 10) : row.delivery_date.toISOString().slice(0, 10);
    cycleDates.add(value);
  }
  cycleDates.add(deliveryDate);

  const menu = await getMenuItems(true);

  return json({
    openDeliveryDate: openDate,
    openDeliveryLabel: formatLongDate(openDate),
    selectedDeliveryDate: deliveryDate,
    selectedDeliveryLabel: formatLongDate(deliveryDate),
    orderCount: activeOrders.length,
    minimumOrders: settings.deliveryMinimumOrders,
    confirmed: activeOrders.length >= settings.deliveryMinimumOrders,
    estimatedRevenueCents: revenue,
    statusCounts,
    orderMinimumCents: settings.orderMinimumCents,
    anchorDeliveryDate: settings.anchorDeliveryDate,
    cycleDates: [...cycleDates].sort(),
    orders,
    packingList: [...packingMap.values()].sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name)),
    menu,
  });
}
