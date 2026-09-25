import assert from "node:assert/strict";
import { test } from "node:test";
import { DEV_AUTO_LOGIN, devBypassUser, resolveDevAutoLogin } from "./devBypass";

// The auto-login credential is the one piece of dev scaffolding that could
// reach a store build: if it resolved in release, every install would silently
// sign in as the seeded demo coach account.

test("resolves the demo credentials in a dev build", () => {
  assert.deepEqual(resolveDevAutoLogin(true), {
    email: "coach@ticket.app",
    password: "password123",
  });
});

test("resolves to null in a release build", () => {
  assert.equal(resolveDevAutoLogin(false), null);
});

test("is null outside a dev build, because the check fails closed", () => {
  // This module is imported here under plain node, where __DEV__ is undefined.
  // Failing closed means a release build can never pick up the credentials even
  // if the build flag is missing or misdetected.
  assert.equal(DEV_AUTO_LOGIN, null);
});

test("the bypass user carries a real Role value", () => {
  // The placeholder user is typed as User, so an out-of-domain role would need
  // a cast to compile. "athlete" is the product word for the personal role but
  // is not a Role — assert the value is genuinely in the enum, not cast into it.
  const roles: readonly string[] = ["personal", "coach"];
  assert.ok(roles.includes(devBypassUser().role), `unexpected role: ${devBypassUser().role}`);
});
