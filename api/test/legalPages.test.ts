import assert from "node:assert/strict";
import { test } from "node:test";
import { escapeHtml, LEGAL_ROUTES, renderLegalHtml } from "../src/modules/legal/legalPages.js";

// The legal routes serve a rendered HTML document; there is no DB or app
// instance involved, so these pin the pure rendering layer. The live URLs are
// verified against production by the deployment smoke test.

test("both legal documents are routed and render non-empty HTML", () => {
  for (const doc of ["privacy", "terms"] as const) {
    const html = renderLegalHtml(doc);
    assert.ok(LEGAL_ROUTES[doc].startsWith("/legal/"));
    assert.match(html, /^<!DOCTYPE html>/);
    assert.match(html, /<h1>/);
    assert.ok(html.includes("support@ticket.app"), `${doc} carries the support email`);
    assert.ok(html.includes("September 18, 2026"), `${doc} carries the effective date`);
  }
});

test("privacy page carries the TDPSA rights and data-collection claims", () => {
  const html = renderLegalHtml("privacy");
  assert.match(html, /Texas Data Privacy and Security Act/);
  assert.match(html, /Right to Delete/);
  assert.match(html, /Apple Health and Google Health Connect/);
  assert.match(html, /row-level security/);
});

test("terms page carries jurisdiction and account-deletion terms", () => {
  const html = renderLegalHtml("terms");
  assert.match(html, /State of Texas/);
  assert.match(html, /permanently delete your account/);
});

test("markdown source renders as headings, lists, and meta lines", () => {
  const html = renderLegalHtml("privacy");
  // Italic meta lines render as em text...
  assert.match(html, /<em>Effective Date: September 18, 2026<\/em>/);
  // ...bullet lines become list items...
  assert.match(html, /<li>Right to Access:/);
  // ...and "## 1. Overview" becomes an h2.
  assert.match(html, /<h2>1\. Overview<\/h2>/);
});

test("all interpolated content is HTML-escaped before rendering", () => {
  assert.equal(escapeHtml("<script>&\"'"), "&lt;script&gt;&amp;&quot;&#39;");
  // The renderer escapes the copy, so angle brackets in the source could never
  // reach the browser as markup.
  assert.ok(!renderLegalHtml("terms").includes("<script"));
});
