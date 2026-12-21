import { requestIsAdmin } from "@/lib/admin-auth";
import { csvEscape, formatOrderItem, listOrdersForDate } from "@/lib/orders";
import { isThursday, parseYmd } from "@/lib/schedule";
import { NO_STORE } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!(await requestIsAdmin(request))) {
    return Response.json({ error: "Admin sign-in required." }, { status: 401, headers: NO_STORE });
  }
  const url = new URL(request.url);
  const deliveryDate = url.searchParams.get("deliveryDate")?.trim() ?? "";
  if (!parseYmd(deliveryDate) || !isThursday(deliveryDate)) {
    return Response.json({ error: "Choose a delivery Thursday." }, { status: 400, headers: NO_STORE });
  }

  const orders = await listOrdersForDate(deliveryDate);
  const header = [
    "order_number",
    "delivery_date",
    "full_name",
    "email",
    "phone",
    "street",
    "city",
    "state",
    "zip",
    "notes",
    "status",
    "admin_note",
    "items",
    "estimated_total",
    "created_at",
  ];
  const rows = orders.map((order) =>
    [
      order.orderNumber,
      order.deliveryDate,
      order.fullName,
      order.email,
      order.phone,
      order.street,
      order.city,
      order.state,
      order.zip,
      order.notes,
      order.status,
      order.adminNote,
      order.items.map((item) => formatOrderItem(item)).join("; "),
      (order.estimatedTotalCents / 100).toFixed(2),
      order.createdAt,
    ]
      .map((value) => csvEscape(String(value)))
      .join(","),
  );
  const csv = [header.join(","), ...rows].join("\n");
  return new Response(csv, {
    headers: {
      ...NO_STORE,
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="dunagan-farms-${deliveryDate}-orders.csv"`,
    },
  });
}
