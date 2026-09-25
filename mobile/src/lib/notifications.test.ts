import assert from "node:assert/strict";
import { test } from "node:test";
import {
  checkInMessage,
  daysSince,
  inactivityNudges,
  newInactivityNudges,
  weeklySummaryDue,
} from "./notifications.js";

const NOW = new Date("2026-08-21T12:00:00Z");

test("daysSince computes whole days", () => {
  assert.equal(daysSince("2026-08-18T12:00:00Z", NOW), 3);
  assert.equal(daysSince("2026-08-21T00:00:00Z", NOW), 0);
});

test("daysSince treats null as never-logged (infinite)", () => {
  assert.equal(daysSince(null, NOW), Number.POSITIVE_INFINITY);
});

test("inactivityNudges flags clients past the threshold", () => {
  const nudges = inactivityNudges(
    [
      { id: "a", name: "Active", lastLoggedAt: "2026-08-21T10:00:00Z" },
      { id: "b", name: "Stale", lastLoggedAt: "2026-08-15T10:00:00Z" },
      { id: "c", name: "Never", lastLoggedAt: null },
    ],
    3,
    NOW,
  );
  assert.deepEqual(
    nudges.map((n) => n.clientId),
    ["b", "c"],
  );
  assert.equal(nudges[0]!.daysInactive, 6);
});

test("inactivityNudges respects a custom threshold", () => {
  const nudges = inactivityNudges(
    [{ id: "a", name: "X", lastLoggedAt: "2026-08-20T10:00:00Z" }],
    5,
    NOW,
  );
  assert.equal(nudges.length, 0);
});

test("inactivity nudges are emitted once per unchanged inactivity episode", () => {
  const nudge = {
    clientId: "a",
    name: "Demo Athlete",
    daysInactive: 8,
    lastLoggedAt: "2026-08-13T12:00:00Z",
  };
  assert.equal(newInactivityNudges([nudge], {}).length, 1);
  assert.equal(newInactivityNudges([nudge], { a: nudge.lastLoggedAt }).length, 0);
  assert.equal(
    newInactivityNudges([{ ...nudge, lastLoggedAt: "2026-08-20T12:00:00Z" }], {
      a: nudge.lastLoggedAt,
    }).length,
    1,
  );
});

test("weeklySummaryDue is true when never sent", () => {
  assert.equal(weeklySummaryDue(null, NOW), true);
});

test("weeklySummaryDue respects the interval", () => {
  assert.equal(weeklySummaryDue("2026-08-21T12:00:00Z", NOW), false);
  assert.equal(weeklySummaryDue("2026-08-14T12:00:00Z", NOW), true);
});

test("checkInMessage reflects never-logged vs stale", () => {
  assert.match(checkInMessage("Sofia", Number.POSITIVE_INFINITY), /hasn't logged anything/);
  assert.match(checkInMessage("Sofia", 5), /5 days/);
  assert.match(checkInMessage("Sofia", 1), /1 day/);
});
