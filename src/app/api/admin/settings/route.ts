import { json, readJsonBody } from "@/lib/http";
import { requestIsAdmin } from "@/lib/admin-auth";
import { sql } from "@/lib/db";
import { isThursday, parseYmd } from "@/lib/schedule";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!(await requestIsAdmin(request))) {
    return json({ error: "Admin sign-in required." }, 401);
  }

  try {
    const body = await readJsonBody(request, 30_000);
    if (!body || typeof body !== "object") {
      return json({ error: "Invalid settings." }, 400);
    }
    const record = body as Record<string, unknown>;

    if (typeof record.anchorDeliveryDate === "string") {
      const anchor = record.anchorDeliveryDate.trim();
      if (!parseYmd(anchor) || !isThursday(anchor)) {
        return json({ error: "The next delivery date must be a Thursday." }, 400);
      }
      await sql("update settings set anchor_delivery_date = $1 where id = 1", [anchor]);
    }

    if (Array.isArray(record.items)) {
      if (record.items.length > 40) {
        return json({ error: "Too many menu updates." }, 400);
      }
      for (const raw of record.items) {
        if (!raw || typeof raw !== "object") {
          return json({ error: "Invalid menu item." }, 400);
        }
        const item = raw as Record<string, unknown>;
        const id = typeof item.id === "string" ? item.id.trim() : "";
        if (!/^[a-z0-9-]{2,60}$/.test(id)) {
          return json({ error: "Invalid menu item." }, 400);
        }
        if (typeof item.priceCents === "number") {
          if (!Number.isInteger(item.priceCents) || item.priceCents < 1 || item.priceCents > 99999) {
            return json({ error: "Prices must be between $0.01 and $999.99 per lb." }, 400);
          }
          await sql("update menu_items set price_cents = $1 where id = $2", [item.priceCents, id]);
        }
        if (typeof item.available === "boolean") {
          await sql("update menu_items set available = $1 where id = $2", [item.available, id]);
        }
      }
    }

    return json({ ok: true });
  } catch {
    return json({ error: "Unable to save settings." }, 500);
  }
}
