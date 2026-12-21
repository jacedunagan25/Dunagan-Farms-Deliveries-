import { clientIp, json, readJsonBody } from "@/lib/http";
import {
  adminTokenConfigured,
  countRecentEvents,
  createAdminSession,
  recordRateEvent,
  sessionCookie,
  verifyAdminToken,
} from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    if (!(await adminTokenConfigured())) {
      return json({ error: "Admin access is not configured yet." }, 503);
    }
    const ip = clientIp(request);
    const failures = await countRecentEvents(`admin-login:${ip}`, 15);
    if (failures >= 8) {
      return json({ error: "Too many sign-in attempts. Please wait and try again." }, 429);
    }

    const body = await readJsonBody(request, 4_000);
    const token =
      body && typeof body === "object" && typeof (body as { token?: unknown }).token === "string"
        ? (body as { token: string }).token.trim()
        : "";
    if (!token || !(await verifyAdminToken(token))) {
      await recordRateEvent(`admin-login:${ip}`);
      return json({ error: "That admin passcode is not correct." }, 401);
    }

    const sessionId = await createAdminSession();
    return json({ ok: true }, 200, { "set-cookie": sessionCookie(sessionId) });
  } catch {
    return json({ error: "Unable to sign in." }, 500);
  }
}
