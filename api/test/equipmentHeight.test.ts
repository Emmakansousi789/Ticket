import assert from "node:assert/strict";
import { test } from "node:test";
import { extractEquipmentHeight, heightInches } from "../src/services/prEngine.js";

// End-to-end-ish trace of the equipment-change rule, without a database:
// a box-jump set logged at 20in on day 1 and 24in on day 2 must satisfy
// heightInches(new) > heightInches(prev) so the engine records an
// equipment_change progression event with detail '20in → 24in'.

test("equipment-change detection trace: 20in box jump then 24in", () => {
  const day1 = extractEquipmentHeight("box jump 20in");
  const day2 = extractEquipmentHeight('box jump 24"');

  assert.ok(day1 && day2, "both logs carry height tokens");
  assert.ok(heightInches(day2) > heightInches(day1), "24in is a higher box");
  assert.equal(`${day1} → ${day2}`, "20in → 24in");
});

test("equal or lower equipment heights do NOT trigger the rule", () => {
  const prev = extractEquipmentHeight("box jump 24in");
  const same = extractEquipmentHeight("box jump 24in");
  const lower = extractEquipmentHeight("box jump 20in");

  assert.ok(prev && same && lower);
  assert.ok(!(heightInches(same) > heightInches(prev)), "no event for same box");
  assert.ok(!(heightInches(lower) > heightInches(prev)), "no event for lower box");
});

test("logs without height tokens never trigger the rule", () => {
  assert.equal(extractEquipmentHeight("box jump"), null);
  assert.equal(extractEquipmentHeight("jump onto the box"), null);
});
