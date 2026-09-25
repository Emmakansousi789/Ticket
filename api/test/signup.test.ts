import assert from "node:assert/strict";
import { test } from "node:test";
import { buildDisplayName, signupSchema } from "../src/services/signup.js";
import { coachCodeSchema, normalizeCoachCode } from "../src/services/coachLink.js";

const validInput = {
  email: "athlete@ticket.app",
  password: "correct-horse-9",
  confirmPassword: "correct-horse-9",
  firstName: "Ada",
  lastName: "Lovelace",
  role: "personal" as const,
  timezone: "UTC",
  newsletterOptIn: true,
  termsAccepted: true,
};

test("signup accepts a valid athlete payload", () => {
  const result = signupSchema.safeParse(validInput);
  assert.equal(result.success, true);
});

test("signup accepts the coach role", () => {
  const result = signupSchema.safeParse({ ...validInput, role: "coach" });
  assert.equal(result.success, true);
  if (result.success) assert.equal(result.data.role, "coach");
});

test("role assignment rejects unknown roles", () => {
  const result = signupSchema.safeParse({ ...validInput, role: "admin" });
  assert.equal(result.success, false);
});

test("password confirmation mismatch is rejected", () => {
  const result = signupSchema.safeParse({
    ...validInput,
    confirmPassword: "different-horse-9",
  });
  assert.equal(result.success, false);
  if (!result.success) {
    const issues = result.error.issues.map((i) => i.path.join("."));
    assert.ok(issues.includes("confirmPassword"));
  }
});

test("missing terms acceptance is rejected", () => {
  const result = signupSchema.safeParse({ ...validInput, termsAccepted: false });
  assert.equal(result.success, false);
  if (!result.success) {
    const issues = result.error.issues.map((i) => i.path.join("."));
    assert.ok(issues.includes("termsAccepted"));
  }
});

test("missing first or last name is rejected", () => {
  assert.equal(signupSchema.safeParse({ ...validInput, firstName: "  " }).success, false);
  assert.equal(signupSchema.safeParse({ ...validInput, lastName: "" }).success, false);
});

test("short password is rejected", () => {
  const result = signupSchema.safeParse({
    ...validInput,
    password: "short",
    confirmPassword: "short",
  });
  assert.equal(result.success, false);
});

test("buildDisplayName joins first and last name", () => {
  assert.equal(buildDisplayName("Ada", "Lovelace"), "Ada Lovelace");
  assert.equal(buildDisplayName("  Ada ", " Lovelace "), "Ada Lovelace");
});

test("coach code is normalized to uppercase", () => {
  assert.equal(normalizeCoachCode("  abcd12 "), "ABCD12");
  assert.equal(normalizeCoachCode("kq7z-2m"), "KQ7Z-2M");
});

test("coach code schema rejects too-short and too-long codes", () => {
  assert.equal(coachCodeSchema.safeParse("abc").success, false);
  assert.equal(coachCodeSchema.safeParse("A".repeat(25)).success, false);
});

test("coach code schema accepts a valid generated-style code", () => {
  const result = coachCodeSchema.safeParse("kq7z2m");
  assert.equal(result.success, true);
  if (result.success) assert.equal(result.data, "KQ7Z2M");
});

test("the product word 'athlete' is not an accepted role wire value", () => {
  // "athlete" is how the product talks about the personal role, but the API
  // enum is "personal". Accepting "athlete" would fork the enum, so it is
  // rejected — and the error must name the values that are actually accepted.
  const result = signupSchema.safeParse({ ...validInput, role: "athlete" });
  assert.equal(result.success, false);
  if (!result.success) {
    const message = result.error.issues.find((i) => i.path.join(".") === "role")?.message;
    assert.match(message ?? "", /personal/);
    assert.match(message ?? "", /coach/);
  }
});
