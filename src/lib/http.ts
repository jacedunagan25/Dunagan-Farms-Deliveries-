export const NO_STORE = {
  "cache-control": "private, no-store",
};

export function json(data: unknown, status = 200, extraHeaders?: HeadersInit): Response {
  return Response.json(data, {
    status,
    headers: { ...NO_STORE, ...extraHeaders },
  });
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 80);
  }
  return "local";
}

export async function readJsonBody(request: Request, maxBytes = 20_000): Promise<unknown> {
  const raw = await request.text();
  if (raw.length > maxBytes) {
    throw new Error("Request is too large");
  }
  if (!raw.trim()) return {};
  return JSON.parse(raw) as unknown;
}
