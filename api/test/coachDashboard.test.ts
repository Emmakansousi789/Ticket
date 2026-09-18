import assert from "node:assert/strict";
import { test } from "node:test";
import { isActiveLink } from "../src/middleware/coachAccess.js";
import { daysSince, enrichClient, isInactive } from "../src/services/coachDashboard.js";

const NOW = new Date("2026-08-18T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

// ---------------------------------------------------------------------------
// Authorization: only an active link grants coach access
// ---------------------------------------------------------------------------

test("isActiveLink: only active links grant access", () => {
  assert.equal(isActiveLink(null), false);
  assert.equal(isActiveLink(undefined), false);
  assert.equal(isActiveLink({ status: "revoked" }), false);
  assert.equal(isActiveLink({ status: "pending" }), false);
  assert.equal(isActiveLink({ status: "active" }), true);
});

// ---------------------------------------------------------------------------
// Inactivity flag threshold (default 3 days)
// ---------------------------------------------------------------------------

test("daysSince returns whole days or null when absent", () => {
  assert.equal(daysSince(daysAgo(2), NOW), 2);
  assert.equal(daysSince(daysAgo(0), NOW), 0);
  assert.equal(daysSince(null, NOW), null);
});

test("isInactive flags a client at the 3-day threshold and beyond", () => {
  assert.equal(isInactive(daysAgo(0), NOW), false);
  assert.equal(isInactive(daysAgo(2), NOW), false);
  assert.equal(isInactive(daysAgo(3), NOW), true); // exactly threshold -> inactive
  assert.equal(isInactive(daysAgo(10), NOW), true);
});

test("isInactive flags a client with no logs at all", () => {
  assert.equal(isInactive(null, NOW), true);
});

test("isInactive honors a custom threshold", () => {
  assert.equal(isInactive(daysAgo(4), NOW, 5), false);
  assert.equal(isInactive(daysAgo(5), NOW, 5), true);
});

// ---------------------------------------------------------------------------
// Client aggregation shaping (PR/goal counts + activity fold)
// ---------------------------------------------------------------------------

test("enrichClient folds stats into the card payload", () => {
  const row = enrichClient(
    { id: "c1", displayName: "Ada", email: "ada@x.com" },
    { lastLoggedAt: daysAgo(2), prCount30: 7, activeGoalCount: 3 },
    NOW,
  );
  assert.equal(row.id, "c1");
  assert.equal(row.displayName, "Ada");
  assert.equal(row.daysSinceLastLog, 2);
  assert.equal(row.inactive, false);
  assert.equal(row.prCount30, 7);
  assert.equal(row.activeGoals, 3);
  assert.equal(row.lastLoggedAt, daysAgo(2).toISOString());
});

test("enrichClient flags inactive clients with preserved counts", () => {
  const row = enrichClient(
    { id: "c2", displayName: "Bob", email: "bob@x.com" },
    { lastLoggedAt: null, prCount30: 0, activeGoalCount: 1 },
    NOW,
  );
  assert.equal(row.daysSinceLastLog, null);
  assert.equal(row.inactive, true);
  assert.equal(row.prCount30, 0);
  assert.equal(row.activeGoals, 1);
});
