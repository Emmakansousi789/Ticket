import assert from "node:assert/strict";
import { test } from "node:test";
import { DEV_AUTO_LOGIN, resolveDevAutoLogin } from "./devBypass";

// The auto-login credential is the one piece of dev scaffolding that could
// reach a store build: if it resolved in release, every install would silently
// sign in as the seeded demo coach account.

// The literal credentials are deliberately NOT written here. Test files are not
// bundled, but keeping a real password in source is how it ends up in a shipped
// artifact later. A clearly-fake stand-in exercises the same code path.
const TEST_CREDENTIALS = { email: "dev@example.invalid", password: "not-a-real-password" };

test("returns the supplied credentials in a dev build", () => {
  assert.deepEqual(resolveDevAutoLogin(true, TEST_CREDENTIALS), TEST_CREDENTIALS);
});

test("returns null in a release build, discarding the credentials", () => {
  assert.equal(resolveDevAutoLogin(false, TEST_CREDENTIALS), null);
});

test("does not leak the credential object back when disabled", () => {
  // The release path must not merely copy the reference somewhere reachable.
  assert.equal(Object.values(resolveDevAutoLogin(false, TEST_CREDENTIALS) ?? {}).length, 0);
});

test("is null outside a dev build, because the check fails closed", () => {
  // This module is imported here under plain node, where __DEV__ is undefined.
  // Failing closed means a release build can never pick up the credentials even
  // if the build flag is missing or misdetected.
  assert.equal(DEV_AUTO_LOGIN, null);
});
