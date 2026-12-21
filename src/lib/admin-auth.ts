import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { cookies } from "next/headers";
import { isPublishedHost, sql } from "./db";

export const ADMIN_COOKIE = "df_admin_session";
const SESSION_DAYS = 7;

function hashToken(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) {
    timingSafeEqual(a, a);
    return false;
  }
  return timingSafeEqual(a, b);
}

async function readSecret(name: string): Promise<string | null> {
  const rows = await sql<{ value: string }>("select value from app_secrets where name = $1", [name]);
  return rows[0]?.value ?? null;
}

async function writeSecret(name: string, value: string): Promise<void> {
  await sql(
    "insert into app_secrets (name, value) values ($1, $2) on conflict (name) do nothing",
    [name, value],
  );
}

async function localAdminToken(): Promise<string> {
  const existing = await readSecret("local_admin_token");
  if (existing) {
    await writeFile(".local-admin-token", existing, { mode: 0o600 }).catch(() => undefined);
    return existing;
  }
  const created = randomBytes(18).toString("base64url");
  await writeSecret("local_admin_token", created);
  const stored = (await readSecret("local_admin_token")) ?? created;
  await mkdir(".", { recursive: true }).catch(() => undefined);
  await writeFile(".local-admin-token", stored, { mode: 0o600 }).catch(() => undefined);
  return stored;
}

export async function getConfiguredAdminToken(): Promise<string | null> {
  const fromEnv = process.env.DUNAGAN_ADMIN_TOKEN?.trim() ?? "";
  if (fromEnv !== "") return fromEnv;
  if (isPublishedHost()) return null;
  return localAdminToken();
}

export async function adminTokenConfigured(): Promise<boolean> {
  return (await getConfiguredAdminToken()) !== null;
}

export async function verifyAdminToken(candidate: string): Promise<boolean> {
  const expected = await getConfiguredAdminToken();
  if (!expected) return false;
  return safeEqual(candidate, expected);
}

export async function createAdminSession(): Promise<string> {
  const id = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await sql("delete from admin_sessions where expires_at < now()");
  await sql("insert into admin_sessions (id, expires_at) values ($1, $2)", [hashToken(id), expires.toISOString()]);
  return id;
}

export async function destroyAdminSession(sessionId: string | undefined): Promise<void> {
  if (!sessionId) return;
  await sql("delete from admin_sessions where id = $1", [hashToken(sessionId)]);
}

export async function sessionIsValid(sessionId: string | undefined): Promise<boolean> {
  if (!sessionId) return false;
  const rows = await sql<{ id: string }>(
    "select id from admin_sessions where id = $1 and expires_at > now()",
    [hashToken(sessionId)],
  );
  return rows.length > 0;
}

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [rawKey, ...rest] = part.trim().split("=");
    if (rawKey === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

export async function requestIsAdmin(request: Request): Promise<boolean> {
  return sessionIsValid(readCookie(request, ADMIN_COOKIE));
}

export async function pageIsAdmin(): Promise<boolean> {
  const jar = await cookies();
  return sessionIsValid(jar.get(ADMIN_COOKIE)?.value);
}

export function sessionCookie(sessionId: string): string {
  const secure = isPublishedHost() ? "; Secure" : "";
  const maxAge = SESSION_DAYS * 24 * 60 * 60;
  return `${ADMIN_COOKIE}=${encodeURIComponent(sessionId)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export function clearSessionCookie(): string {
  const secure = isPublishedHost() ? "; Secure" : "";
  return `${ADMIN_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secure}`;
}

export async function recordRateEvent(bucket: string): Promise<void> {
  await sql("insert into rate_events (bucket) values ($1)", [bucket]);
}

export async function countRecentEvents(bucket: string, windowMinutes: number): Promise<number> {
  const rows = await sql<{ count: string | number }>(
    "select count(*)::int as count from rate_events where bucket = $1 and created_at > now() - ($2::text || ' minutes')::interval",
    [bucket, String(windowMinutes)],
  );
  return Number(rows[0]?.count ?? 0);
}
