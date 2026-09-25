import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

/**
 * Guards the shipped JavaScript bundle against leaked secrets.
 *
 * Why this exists: the seeded demo account's email and password were once
 * compiled into the release bundle. Setting DEV_AUTO_LOGIN = null did NOT fix
 * it, because resolveDevAutoLogin was an *exported* function returning a module
 * constant -- a minifier cannot prove the value unreachable, so the literal
 * survived into the .hbc artifact. A code review missed it; grepping the real
 * artifact found it immediately. This test makes that the default.
 *
 * It builds a genuine release bundle (`expo export`) rather than scanning
 * source, because minification and tree-shaking are exactly what decide
 * whether a string ships. A source-level grep gives false confidence.
 *
 * The scan includes a positive control: if the control string is not found in
 * the bundle, the scan itself is broken and every other assertion below is
 * vacuous. That is the failure mode this test most needs to avoid.
 */

/** Strings that must never appear in a shippable artifact. */
const FORBIDDEN: { label: string; needle: string }[] = [
  { label: "seeded demo account email", needle: "coach@ticket.app" },
  { label: "seeded demo account password", needle: "password123" },
  { label: "dev bypass user id", needle: "dev-bypass-user" },
  { label: "dev bypass display name", needle: "Dev Tester" },
];

/**
 * A string that genuinely ships. If this is missing from the bundle the scan
 * is not working, so its absence fails the test rather than passing it.
 */
const CONTROL = "Ticket";

/** Release bundles are emitted as Hermes bytecode (.hbc) on native platforms. */
const BUNDLE_EXTENSIONS = [".hbc", ".js", ".bundle"];

function collectFiles(dir: string, found: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) collectFiles(full, found);
    else if (BUNDLE_EXTENSIONS.some((ext) => entry.endsWith(ext))) found.push(full);
  }
  return found;
}

test("the release bundle contains no dev credentials or dev-only identities", () => {
  const outDir = ".bundle-secret-scan";
  rmSync(outDir, { recursive: true, force: true });

  try {
    // A real release export: minified, tree-shaken, Hermes-compiled.
    execFileSync("npx", ["expo", "export", "--platform", "ios", "--output-dir", outDir], {
      stdio: "pipe",
      timeout: 15 * 60 * 1000,
    });

    assert.ok(existsSync(outDir), `expo export produced no ${outDir}`);

    const bundles = collectFiles(outDir);
    assert.ok(
      bundles.length > 0,
      "no .hbc/.js bundle was emitted, so nothing was actually scanned",
    );

    // Read every bundle as latin1 so a byte match in binary bytecode is caught.
    const contents = bundles.map((file) => readFileSync(file, "latin1")).join("\n");

    // The control first: a scan that cannot find a known-present string would
    // report every forbidden string as absent, which is a false pass.
    assert.ok(
      contents.includes(CONTROL),
      `control string "${CONTROL}" is missing from the bundle, so this scan ` +
        `cannot detect anything and the assertions below are meaningless`,
    );

    const leaked = FORBIDDEN.filter(({ needle }) => contents.includes(needle)).map(
      ({ label, needle }) => `  - ${label}: "${needle}"`,
    );

    assert.deepEqual(
      leaked,
      [],
      `dev-only strings reached the shipped bundle:\n${leaked.join("\n")}\n\n` +
        `A string reaches a release bundle if any exported binding references it, ` +
        `even behind a false __DEV__ branch. Keep such values out of src entirely, ` +
        `not behind a runtime guard.`,
    );
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
});
