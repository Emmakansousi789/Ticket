import assert from "node:assert/strict";
import { test } from "node:test";
import { dayKeyInTz, isoDayKey, shortDate } from "./dates";

// Every date window in the app derives its day key through isoDayKey, so these
// tests pin down the two behaviors that are easy to get wrong: the key is a UTC
// calendar day (not the user's local day), and a number is milliseconds (not
// seconds). dayKeyInTz covers with explicit IANA zones because the local-zone
// default depends on the machine running the suite.

test("derives the UTC day from a full ISO timestamp", () => {
  assert.equal(isoDayKey("2026-09-24T12:00:00Z"), "2026-09-24");
});

test("accepts a Date instance", () => {
  assert.equal(isoDayKey(new Date("2026-09-24T12:00:00Z")), "2026-09-24");
});

test("normalizes a behind-UTC offset forward into the next UTC day", () => {
  // 23:30 on the 24th in New York is already 04:30 on the 25th in UTC.
  assert.equal(isoDayKey("2026-09-24T23:30:00-05:00"), "2026-09-25");
});

test("normalizes an ahead-UTC offset back into the previous UTC day", () => {
  // 01:00 on the 24th in Tokyo is still 16:00 on the 23rd in UTC.
  assert.equal(isoDayKey("2026-09-24T01:00:00+09:00"), "2026-09-23");
});

test("leaves a UTC timestamp on its own day", () => {
  assert.equal(isoDayKey("2026-09-24T00:00:00Z"), "2026-09-24");
  assert.equal(isoDayKey("2026-09-24T23:59:59.999Z"), "2026-09-24");
});

test("treats a number as milliseconds since the epoch", () => {
  assert.equal(isoDayKey(Date.UTC(2026, 8, 24, 12)), "2026-09-24");
});

test("treats a numeric value as milliseconds, not seconds", () => {
  // 1750000000 read as seconds would be 2025-06-15; read as ms it is 1970-01-21.
  assert.equal(isoDayKey(1750000000), "1970-01-21");
});

test("maps the epoch itself to 1970-01-01", () => {
  assert.equal(isoDayKey(0), "1970-01-01");
});

test("falls back to an empty string for an unparseable string", () => {
  assert.equal(isoDayKey("not-a-date"), "");
});

test("falls back for an empty string", () => {
  assert.equal(isoDayKey(""), "");
});

test("falls back for an invalid Date instance", () => {
  assert.equal(isoDayKey(new Date("nope")), "");
});

test("uses the caller-supplied fallback instead of the default", () => {
  assert.equal(isoDayKey("nope", "1970-01-01"), "1970-01-01");
  assert.equal(isoDayKey(new Date("nope"), "unknown"), "unknown");
});

test("keeps the last millisecond of a UTC year on that year", () => {
  assert.equal(isoDayKey("2026-12-31T23:59:59.999Z"), "2026-12-31");
});

test("rolls the first millisecond of a UTC year into the new year", () => {
  assert.equal(isoDayKey("2027-01-01T00:00:00.000Z"), "2027-01-01");
});

test("handles a leap day", () => {
  assert.equal(isoDayKey("2028-02-29T00:00:00Z"), "2028-02-29");
});

test("shortDate takes the date portion of a full ISO timestamp", () => {
  assert.equal(shortDate("2026-09-24T12:00:00.000Z"), "2026-09-24");
});

test("shortDate passes a bare day through unchanged", () => {
  assert.equal(shortDate("2026-09-24"), "2026-09-24");
});

test("shortDate is a plain slice and does not validate", () => {
  // Documented deliberately: callers rely on it being a cheap truncation, so it
  // will not throw or fall back on junk the way isoDayKey does.
  assert.equal(shortDate(""), "");
  assert.equal(shortDate("garbage"), "garbage");
});

test("dayKeyInTz resolves the calendar day in an explicit western zone", () => {
  // New York is UTC-4 in September (DST), so 02:30 UTC on the 25th is still the
  // evening of the 24th there.
  assert.equal(dayKeyInTz("2026-09-25T02:30:00Z", "America/New_York"), "2026-09-24");
});

test("dayKeyInTz resolves the calendar day in an explicit eastern zone", () => {
  assert.equal(dayKeyInTz("2026-09-24T20:30:00Z", "Asia/Tokyo"), "2026-09-25");
});

test("dayKeyInTz and isoDayKey disagree on the same instant by design", () => {
  // The distinction that matters: isoDayKey is UTC, dayKeyInTz is the user's
  // calendar day. Callers picking the wrong one shift a log into the wrong day.
  const instant = "2026-09-25T02:30:00Z";
  assert.equal(isoDayKey(instant), "2026-09-25");
  assert.equal(dayKeyInTz(instant, "America/New_York"), "2026-09-24");
});

test("falls back for null instead of coercing it to the epoch", () => {
  // new Date(null) is a *valid* Date at the epoch, so without the null guard a
  // stray null (e.g. an explicit JSON null from a native health bridge) would
  // silently produce 1970-01-01 rather than the caller's fallback.
  assert.equal(isoDayKey(null as unknown as string), "");
});

test("uses the caller-supplied fallback for null", () => {
  assert.equal(isoDayKey(null as unknown as string, "unknown"), "unknown");
});

test("still falls back to the empty string for undefined", () => {
  assert.equal(isoDayKey(undefined as unknown as string), "");
});
