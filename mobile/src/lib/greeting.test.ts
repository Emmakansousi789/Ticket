import assert from "node:assert/strict";
import { test } from "node:test";
import { timeOfDayGreeting } from "./greeting";

test("greetings cover the day in training-voice buckets", () => {
  assert.equal(timeOfDayGreeting(5).title, "Morning grind");
  assert.equal(timeOfDayGreeting(11).title, "Morning grind");
  assert.equal(timeOfDayGreeting(12).title, "Midday session");
  assert.equal(timeOfDayGreeting(16).title, "Midday session");
  assert.equal(timeOfDayGreeting(17).title, "Evening session");
  assert.equal(timeOfDayGreeting(21).title, "Evening session");
  assert.equal(timeOfDayGreeting(22).title, "Night lift");
  assert.equal(timeOfDayGreeting(3).title, "Night lift");
});

test("every greeting has a title and supporting line", () => {
  for (const hour of [0, 5, 12, 17, 22, 23]) {
    const g = timeOfDayGreeting(hour);
    assert.ok(g.title.length > 0);
    assert.ok(g.sub.length > 0);
  }
});

test("out-of-range hours wrap instead of crashing", () => {
  assert.equal(timeOfDayGreeting(-1).title, timeOfDayGreeting(23).title);
  assert.equal(timeOfDayGreeting(24).title, timeOfDayGreeting(0).title);
});
