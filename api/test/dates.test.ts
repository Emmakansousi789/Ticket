import assert from "node:assert/strict";
import { test } from "node:test";
import { coerceDateKey, dayKeyInTz, todayKey, toDateKey } from "../src/lib/dates.js";

test("ISO date passthrough", () => {
  assert.equal(coerceDateKey("2026-08-12"), "2026-08-12");
});

test("today/yesterday", () => {
  assert.equal(coerceDateKey("today"), todayKey());
  const y = new Date();
  y.setUTCDate(y.getUTCDate() - 1);
  assert.equal(coerceDateKey("yesterday"), toDateKey(y));
});

test("N days ago", () => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 3);
  assert.equal(coerceDateKey("3 days ago"), toDateKey(d));
});

test("garbage returns null", () => {
  assert.equal(coerceDateKey("not a date"), null);
  assert.equal(coerceDateKey(undefined), null);
  assert.equal(coerceDateKey(12345), null);
});

test("day key honors a non-UTC timezone", () => {
  // 2026-08-13T23:00:00Z is already 2026-08-14 in UTC+2.
  const instant = new Date("2026-08-13T23:00:00Z");
  assert.equal(dayKeyInTz(instant, "UTC"), "2026-08-13");
  assert.equal(dayKeyInTz(instant, "Europe/Paris"), "2026-08-14");
});

test("relative dates resolve in the caller's timezone", () => {
  assert.equal(coerceDateKey("today", "America/Los_Angeles"), todayKey("America/Los_Angeles"));
  assert.equal(coerceDateKey("today", "Europe/Paris"), todayKey("Europe/Paris"));

  // 'yesterday' = today's calendar key shifted back one day in the same tz.
  const todayParis = todayKey("Europe/Paris");
  const [y, m, d] = todayParis.split("-").map(Number);
  const expected = toDateKey(new Date(Date.UTC(y!, m! - 1, d! - 1)));
  assert.equal(coerceDateKey("yesterday", "Europe/Paris"), expected);
});

test("invalid timezone falls back to UTC", () => {
  const instant = new Date("2026-08-13T23:00:00Z");
  assert.equal(dayKeyInTz(instant, "Not/AZone"), toDateKey(instant));
});
