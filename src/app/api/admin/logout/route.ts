import { json } from "@/lib/http";
import { ADMIN_COOKIE, clearSessionCookie, destroyAdminSession, readCookie } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  await destroyAdminSession(readCookie(request, ADMIN_COOKIE));
  return json({ ok: true }, 200, { "set-cookie": clearSessionCookie() });
}
