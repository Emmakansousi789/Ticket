import assert from "node:assert/strict";
import { test } from "node:test";
import type { Role } from "../api/types";
import { isSignupValid, validateSignup } from "./signupValidation.js";

const base = {
  firstName: "Ada",
  lastName: "Lovelace",
  email: "ada@example.com",
  phone: "",
  password: "password123",
  confirmPassword: "password123",
  role: "personal" as Role,
  termsAccepted: true,
};

test("valid form has no errors", () => {
  const errors = validateSignup(base);
  assert.equal(isSignupValid(errors), true);
});

test("password confirmation mismatch is flagged", () => {
  const errors = validateSignup({ ...base, confirmPassword: "different" });
  assert.equal(errors.confirmPassword, "Passwords do not match");
});

test("missing role is flagged", () => {
  const errors = validateSignup({ ...base, role: "admin" as unknown as Role });
  assert.equal(errors.role, "Choose a role");
});

test("terms must be accepted", () => {
  const errors = validateSignup({ ...base, termsAccepted: false });
  assert.equal(errors.terms, "You must accept the Terms of Service");
});

test("short password is flagged", () => {
  const errors = validateSignup({ ...base, password: "short", confirmPassword: "short" });
  assert.equal(errors.password, "At least 8 characters");
});

test("invalid email is flagged", () => {
  const errors = validateSignup({ ...base, email: "not-an-email" });
  assert.equal(errors.email, "Enter a valid email");
});
