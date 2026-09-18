import assert from "node:assert/strict";
import { test } from "node:test";
import {
  completionPercent,
  complianceStatus,
  computeCompliance,
} from "../src/services/adherence.js";

test("completionPercent is completed / planned rounded to whole number", () => {
  assert.equal(completionPercent(4, 3), 75);
  assert.equal(completionPercent(3, 1), 33);
  assert.equal(completionPercent(2, 1), 50);
});

test("completionPercent clamps out-of-range completed values", () => {
  assert.equal(completionPercent(2, 5), 100);
  assert.equal(completionPercent(2, -1), 0);
});

test("completionPercent returns null when there is no plan", () => {
  assert.equal(completionPercent(0, 0), null);
  assert.equal(completionPercent(0, 3), null);
});

test("complianceStatus maps bands", () => {
  assert.equal(complianceStatus(75), "on_track");
  assert.equal(complianceStatus(50), "on_track"); // inclusive boundary
  assert.equal(complianceStatus(49), "at_risk");
  assert.equal(complianceStatus(25), "at_risk"); // inclusive boundary
  assert.equal(complianceStatus(24), "behind");
  assert.equal(complianceStatus(null), "no_plan");
});

test("computeCompliance returns the full object", () => {
  assert.deepEqual(computeCompliance(4, 2), {
    planned: 4,
    completed: 2,
    percent: 50,
    status: "on_track",
  });
  assert.deepEqual(computeCompliance(0, 0), {
    planned: 0,
    completed: 0,
    percent: null,
    status: "no_plan",
  });
});
