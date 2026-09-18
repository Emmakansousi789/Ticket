import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_NOTIFICATION_PREFS,
  normalizeNotificationPrefs,
  notificationPrefsSchema,
  shouldNotify,
} from "../src/services/notificationPrefs.js";

test("schema accepts a full valid prefs object", () => {
  const result = notificationPrefsSchema.safeParse({
    inactivityNudges: false,
    weeklySummary: true,
    frequency: "daily",
  });
  assert.equal(result.success, true);
});

test("schema accepts partial patches", () => {
  assert.equal(notificationPrefsSchema.safeParse({}).success, true);
  assert.equal(notificationPrefsSchema.safeParse({ frequency: "off" }).success, true);
});

test("schema rejects unknown frequency values", () => {
  assert.equal(notificationPrefsSchema.safeParse({ frequency: "hourly" }).success, false);
  assert.equal(notificationPrefsSchema.safeParse({ frequency: "" }).success, false);
});

test("schema rejects non-boolean toggles", () => {
  assert.equal(notificationPrefsSchema.safeParse({ inactivityNudges: "yes" }).success, false);
});

test("normalize fills defaults for null and non-object stored values", () => {
  assert.deepEqual(normalizeNotificationPrefs(null), DEFAULT_NOTIFICATION_PREFS);
  assert.deepEqual(normalizeNotificationPrefs(undefined), DEFAULT_NOTIFICATION_PREFS);
  assert.deepEqual(normalizeNotificationPrefs("junk"), DEFAULT_NOTIFICATION_PREFS);
});

test("normalize merges partial stored prefs onto defaults", () => {
  const merged = normalizeNotificationPrefs({ inactivityNudges: false });
  assert.equal(merged.inactivityNudges, false);
  assert.equal(merged.weeklySummary, true);
  assert.equal(merged.frequency, "weekly");
});

test("shouldNotify: frequency off silences everything", () => {
  const prefs = { inactivityNudges: true, weeklySummary: true, frequency: "off" as const };
  assert.equal(shouldNotify(prefs, "inactivity"), false);
  assert.equal(shouldNotify(prefs, "weekly"), false);
});

test("shouldNotify: inactivity nudges respect their toggle", () => {
  const prefs = { inactivityNudges: false, weeklySummary: true, frequency: "weekly" as const };
  assert.equal(shouldNotify(prefs, "inactivity"), false);
  assert.equal(shouldNotify(prefs, "weekly"), true);
});

test("shouldNotify: weekly summary only fires on weekly cadence", () => {
  const daily = { inactivityNudges: true, weeklySummary: true, frequency: "daily" as const };
  assert.equal(shouldNotify(daily, "weekly"), false);
  assert.equal(shouldNotify(daily, "inactivity"), true);
  const weekly = { inactivityNudges: true, weeklySummary: false, frequency: "weekly" as const };
  assert.equal(shouldNotify(weekly, "weekly"), false);
});
