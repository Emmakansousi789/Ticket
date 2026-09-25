/** The device's IANA timezone, used so "today" matches the user's calendar day. */
const DEVICE_TIME_ZONE: string = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

export function deviceTimeZone(): string {
  return DEVICE_TIME_ZONE;
}

export function dayKeyInTz(value: Date | string, timeZone = DEVICE_TIME_ZONE): string {
  const d = value instanceof Date ? value : new Date(value);
  try {
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const parts = fmt.formatToParts(d);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
    return `${get("year")}-${get("month")}-${get("day")}`;
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

/** UTC calendar key for an ISO date/timestamp, with an explicit invalid fallback. */
export function isoDayKey(value: Date | string | number, fallback = ""): string {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date.toISOString().slice(0, 10);
}

export function todayKey(): string {
  return dayKeyInTz(new Date(), DEVICE_TIME_ZONE);
}

export function shortDate(iso: string): string {
  return iso.slice(0, 10);
}
