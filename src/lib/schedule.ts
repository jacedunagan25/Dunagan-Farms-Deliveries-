export const TIME_ZONE = "America/Chicago";
export const DEFAULT_ANCHOR = "2027-01-07";

export type ChicagoParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: string;
};

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function chicagoParts(date: Date): ChicagoParts {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  });
  const bag: Record<string, string> = {};
  for (const part of fmt.formatToParts(date)) {
    if (part.type !== "literal") bag[part.type] = part.value;
  }
  return {
    year: Number(bag.year),
    month: Number(bag.month),
    day: Number(bag.day),
    hour: Number(bag.hour),
    minute: Number(bag.minute),
    second: Number(bag.second),
    weekday: bag.weekday,
  };
}

export function chicagoLocalToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second = 0,
): Date {
  let utc = Date.UTC(year, month - 1, day, hour + 6, minute, second);
  for (let i = 0; i < 4; i += 1) {
    const parts = chicagoParts(new Date(utc));
    const desired = Date.UTC(year, month - 1, day, hour, minute, second);
    const actual = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    const delta = desired - actual;
    if (delta === 0) break;
    utc += delta;
  }
  return new Date(utc);
}

export function parseYmd(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = chicagoLocalToUtc(year, month, day, 12, 0);
  const parts = chicagoParts(probe);
  if (parts.year !== year || parts.month !== month || parts.day !== day) return null;
  return { year, month, day };
}

export function formatYmd(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function addDaysYmd(ymd: string, days: number): string {
  const parsed = parseYmd(ymd);
  if (!parsed) throw new Error("Invalid date");
  const noon = chicagoLocalToUtc(parsed.year, parsed.month, parsed.day, 12, 0);
  const shifted = new Date(noon.getTime() + days * 24 * 60 * 60 * 1000);
  const parts = chicagoParts(shifted);
  return formatYmd(parts.year, parts.month, parts.day);
}

export function isThursday(ymd: string): boolean {
  const parsed = parseYmd(ymd);
  if (!parsed) return false;
  const noon = chicagoLocalToUtc(parsed.year, parsed.month, parsed.day, 12, 0);
  return chicagoParts(noon).weekday === "Thu";
}

export function cutoffInstant(deliveryYmd: string): Date {
  const sunday = addDaysYmd(deliveryYmd, -4);
  const parsed = parseYmd(sunday);
  if (!parsed) throw new Error("Invalid delivery date");
  return chicagoLocalToUtc(parsed.year, parsed.month, parsed.day, 12, 0, 0);
}

export function openDeliveryDate(anchorYmd: string, now = new Date()): string {
  let current = parseYmd(anchorYmd) ? anchorYmd : DEFAULT_ANCHOR;
  if (!isThursday(current)) {
    current = DEFAULT_ANCHOR;
  }
  // Roll forward in 14-day steps until this cycle's Sunday noon CT cutoff is still ahead.
  for (let i = 0; i < 520; i += 1) {
    if (cutoffInstant(current).getTime() > now.getTime()) return current;
    current = addDaysYmd(current, 14);
  }
  return current;
}

export function upcomingDeliveryDates(anchorYmd: string, now = new Date(), count = 12): string[] {
  const first = openDeliveryDate(anchorYmd, now);
  const dates: string[] = [];
  let current = first;
  // Include a few past cycles that still have a place in the rotation, plus upcoming ones.
  let past = first;
  for (let i = 0; i < 4; i += 1) {
    past = addDaysYmd(past, -14);
    dates.unshift(past);
  }
  for (let i = 0; i < count; i += 1) {
    dates.push(current);
    current = addDaysYmd(current, 14);
  }
  return dates;
}

export function formatLongDate(ymd: string): string {
  const parsed = parseYmd(ymd);
  if (!parsed) return ymd;
  const noon = chicagoLocalToUtc(parsed.year, parsed.month, parsed.day, 12, 0);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(noon);
}

export function formatShortDate(ymd: string): string {
  const parsed = parseYmd(ymd);
  if (!parsed) return ymd;
  const noon = chicagoLocalToUtc(parsed.year, parsed.month, parsed.day, 12, 0);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    weekday: "long",
    month: "short",
    day: "numeric",
  }).format(noon);
}

export function formatCutoffLabel(deliveryYmd: string): string {
  const cutoff = cutoffInstant(deliveryYmd);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(cutoff);
}

export function weekdayIndex(ymd: string): number {
  const parsed = parseYmd(ymd);
  if (!parsed) return -1;
  const noon = chicagoLocalToUtc(parsed.year, parsed.month, parsed.day, 12, 0);
  return WEEKDAY_INDEX[chicagoParts(noon).weekday] ?? -1;
}
