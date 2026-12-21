import { json, readJsonBody } from "@/lib/http";
import { requestIsAdmin } from "@/lib/admin-auth";
import { deleteOrder, isOrderStatus, parseLines, updateOrder, type OrderStatus } from "@/lib/orders";

export const dynamic = "force-dynamic";

function validId(id: string): boolean {
  return /^[a-f0-9]{32}$/.test(id);
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!(await requestIsAdmin(request))) {
    return json({ error: "Admin sign-in required." }, 401);
  }
  const { id } = await context.params;
  if (!validId(id)) return json({ error: "Order not found." }, 404);

  try {
    const body = await readJsonBody(request, 20_000);
    if (!body || typeof body !== "object") {
      return json({ error: "Invalid order update." }, 400);
    }
    const record = body as Record<string, unknown>;
    const patch: { status?: OrderStatus; adminNote?: string; items?: Array<{ itemId: string; pounds: number }> } = {};

    if (typeof record.status === "string") {
      if (!isOrderStatus(record.status)) {
        return json({ error: "Choose a valid order status." }, 400);
      }
      patch.status = record.status;
    }
    if (typeof record.adminNote === "string") {
      patch.adminNote = record.adminNote.trim().slice(0, 1000);
    }
    if (record.items !== undefined) {
      const lines = parseLines({ items: record.items });
      if (lines.error || !lines.lines) {
        return json({ error: lines.error ?? "Each item needs a pound quantity." }, 400);
      }
      patch.items = lines.lines;
    }
    if (!patch.status && patch.adminNote === undefined && !patch.items) {
      return json({ error: "Nothing to update." }, 400);
    }

    const result = await updateOrder(id, patch);
    if (result.error) return json({ error: result.error }, result.status ?? 400);
    return json({ ok: true });
  } catch {
    return json({ error: "Unable to update this order." }, 500);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!(await requestIsAdmin(request))) {
    return json({ error: "Admin sign-in required." }, 401);
  }
  const { id } = await context.params;
  if (!validId(id)) {
    return json({ error: "Order not found." }, 404);
  }
  const deleted = await deleteOrder(id);
  if (!deleted) return json({ error: "Order not found." }, 404);
  return json({ ok: true });
}
