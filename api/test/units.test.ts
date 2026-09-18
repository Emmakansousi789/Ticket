import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cmToIn,
  distanceUnit,
  heightUnit,
  kgToLb,
  lbToKg,
  mToFt,
  mToMi,
  miToM,
  round1,
  toDisplayDistance,
  toDisplayHeight,
  toDisplayWeight,
  weightUnit,
} from "../src/lib/units.js";
import { systemInstruction } from "../src/services/gemini.js";

test("kg <-> lb round-trips", () => {
  assert.ok(Math.abs(lbToKg(kgToLb(140)) - 140) < 1e-9);
  assert.ok(Math.abs(kgToLb(100) - 220.462) < 0.01);
});

test("m <-> mi round-trips", () => {
  assert.ok(Math.abs(miToM(mToMi(5000)) - 5000) < 1e-6);
  assert.ok(Math.abs(mToMi(1609.344) - 1) < 1e-9);
  assert.ok(Math.abs(mToFt(0.3048) - 1) < 1e-9);
});

test("cm -> in conversion", () => {
  assert.ok(Math.abs(cmToIn(2.54) - 1) < 1e-9);
  assert.ok(Math.abs(cmToIn(178) - 70.08) < 0.01);
});

test("toDisplayWeight keeps kg for metric and converts for imperial", () => {
  assert.equal(toDisplayWeight(140, "metric"), 140);
  assert.ok(Math.abs(toDisplayWeight(140, "imperial") - 308.65) < 0.01);
});

test("toDisplayDistance keeps meters for metric and converts for imperial", () => {
  assert.equal(toDisplayDistance(5000, "metric"), 5000);
  assert.ok(Math.abs(toDisplayDistance(5000, "imperial") - 3.107) < 0.001);
});

test("toDisplayHeight keeps cm for metric and converts for imperial", () => {
  assert.equal(toDisplayHeight(178, "metric"), 178);
  assert.ok(Math.abs(toDisplayHeight(178, "imperial") - 70.08) < 0.01);
});

test("unit labels follow the preference", () => {
  assert.equal(weightUnit("metric"), "kg");
  assert.equal(weightUnit("imperial"), "lb");
  assert.equal(distanceUnit("metric"), "m");
  assert.equal(distanceUnit("imperial"), "mi");
  assert.equal(heightUnit("metric"), "cm");
  assert.equal(heightUnit("imperial"), "in");
});

test("round1 rounds to one decimal", () => {
  assert.equal(round1(308.647), 308.6);
  assert.equal(round1(140), 140);
});

test("parse prompt enforces imperial interpretation for imperial users", () => {
  const prompt = systemInstruction("Back Squat", "imperial");
  assert.match(prompt, /IMPERIAL/);
  assert.match(prompt, /pounds/);
  assert.match(prompt, /0\.453592 kg/);
  assert.match(prompt, /1609\.344 m/);
});

test("parse prompt enforces metric interpretation for metric users", () => {
  const prompt = systemInstruction("Back Squat", "metric");
  assert.match(prompt, /METRIC/);
  assert.match(prompt, /kilograms/);
  assert.match(prompt, /0\.453592 kg/);
});
