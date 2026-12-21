import { clientIp, json, readJsonBody } from "@/lib/http";
import { countRecentEvents, recordRateEvent } from "@/lib/admin-auth";
import { parseCustomer, parseLines, placeOrder } from "@/lib/orders";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const ip = clientIp(request);
    const recent = await countRecentEvents(`order:${ip}`, 60);
    if (recent >= 12) {
      return json({ error: "Too many orders from this connection. Please try again later." }, 429);
    }

    const body = await readJsonBody(request);
    if (!body || typeof body !== "object") {
      return json({ error: "Please complete the order form." }, 400);
    }
    const record = body as Record<string, unknown>;
    if (typeof record.company === "string" && record.company.trim() !== "") {
      return json({ error: "Unable to place this order." }, 400);
    }

    const customer = parseCustomer(record);
    if (customer.error || !customer.customer) {
      return json({ error: customer.error ?? "Please complete the order form." }, 400);
    }
    const lines = parseLines(record);
    if (lines.error || !lines.lines) {
      return json({ error: lines.error ?? "Please choose at least one item." }, 400);
    }

    const placed = await placeOrder(customer.customer, lines.lines);
    if (placed.error || !placed.order) {
      return json({ error: placed.error ?? "Unable to place this order." }, placed.status ?? 400);
    }

    await recordRateEvent(`order:${ip}`);
    return json({ order: placed.order }, 201);
  } catch {
    return json({ error: "Unable to place this order. Please try again." }, 500);
  }
}
