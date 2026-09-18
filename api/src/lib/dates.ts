/** Normalize a timestamp to a UTC calendar day key: YYYY-MM-DD. */
export function toDateKey(value: Date | string): string {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid date: ${value}`);
  return d.toISOString().slice(0, 10);
}

/**
 * Format a timestamp as a calendar-day key (YYYY-MM-DD) in a given IANA
 * timezone. Falls back to UTC when the timezone is invalid.
 */
export function dayKeyInTz(value: Date | string, timeZone = "UTC"): string {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid date: ${value}`);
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
    return toDateKey(d);
  }
}

export function todayKey(timeZone = "UTC"): string {
  return dayKeyInTz(new Date(), timeZone);
}

/** Shift a YYYY-MM-DD key by `delta` calendar days (pure Y-M-D arithmetic). */
function shiftDayKey(key: string, delta: number): string {
  const [y, m, d] = key.split("-").map(Number);
  return toDateKey(new Date(Date.UTC(y!, m! - 1, d! + delta)));
}

/**
 * Parse a date-like value the AI might emit ("2026-08-12", "Aug 12", "today",
 * "yesterday", "2 days ago") into a YYYY-MM-DD key, or null if unrecognized.
 * "today"/"yesterday"/"N days ago" resolve in the caller's timezone.
 */
export function coerceDateKey(raw: unknown, timeZone = "UTC"): string | null {
  if (raw == null) return null;
  if (raw instanceof Date) return dayKeyInTz(raw, timeZone);
  if (typeof raw !== "string") return null;
  const s = raw.trim().toLowerCase();

  if (s === "today" || s === "now") return todayKey(timeZone);
  if (s === "yesterday") return shiftDayKey(todayKey(timeZone), -1);
  const nDaysAgo = /^(\d+)\s*days?\s*ago$/.exec(s);
  if (nDaysAgo) {
    return shiftDayKey(todayKey(timeZone), -Number(nDaysAgo[1]));
  }
  // ISO-ish or "Aug 12 2026" / "Aug 12".
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (iso) {
    const d = new Date(Date.UTC(+iso[1]!, +iso[2]! - 1, +iso[3]!));
    return Number.isNaN(d.getTime()) ? null : toDateKey(d);
  }
  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) return toDateKey(new Date(parsed));
  return null;
}
