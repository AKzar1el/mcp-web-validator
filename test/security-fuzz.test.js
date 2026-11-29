// Copyright (c) 2026 AKzar1el and Web Validator contributors
// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import test from "node:test";
import fc from "fast-check";
import { assertPublicHttpUrl } from "../dist/network.js";
import { safeProvenanceUrl } from "../dist/modules/content-schema/citation-methodology-consistency.js";
import {
  MAX_SUPPORTED_SCHEMA_FINDINGS,
  MAX_SUPPORTED_SCHEMA_NODES,
  MAX_SUPPORTED_SCHEMA_SCRIPTS,
  reviewSupportedJsonLd,
} from "../dist/modules/content-schema/structured-data-validation.js";

const options = { numRuns: 250 };
const octet = fc.integer({ min: 0, max: 255 });
const label = fc.array(octet, { minLength: 1, maxLength: 24 })
  .map((bytes) => Buffer.from(bytes).toString("hex"));

test("fuzz provenance URLs: accepted references have no credentials, custom ports or query/fragment data", () => {
  const candidate = fc.oneof(
    fc.string({ maxLength: 540 }),
    label.map((value) => "https://example.invalid/" + value),
    label.map((value) => "https://" + value + "@example.invalid/"),
    label.map((value) => "https://example.invalid/?token=" + value),
    label.map((value) => "https://example.invalid/#" + value),
    label.map((value) => "https://example.invalid:8443/" + value),
    label.map((value) => "javascript:" + value),
  );
  fc.assert(fc.property(candidate, (raw) => {
    const result = safeProvenanceUrl(raw);
    if (result === undefined) return;
    const parsed = new URL(result);
    assert.ok(["http:", "https:"].includes(parsed.protocol));
    assert.ok(parsed.hostname);
    assert.equal(parsed.username + parsed.password + parsed.port + parsed.search + parsed.hash, "");
  }), options);
  fc.assert(fc.property(label, (value) => {
    assert.equal(safeProvenanceUrl("https://example.invalid/" + value), "https://example.invalid/" + value);
    for (const raw of [
      "https://" + value + "@example.invalid/",
      "https://example.invalid/?token=" + value,
      "https://example.invalid/#" + value,
      "https://example.invalid:8443/" + value,
      "javascript:" + value,
    ]) {
      assert.equal(safeProvenanceUrl(raw), undefined);
    }
  }), options);
});

test("fuzz private IP literals: public URL resolution fails closed before DNS or HTTP", async () => {
  const address = fc.oneof(
    fc.tuple(octet, octet, octet).map((parts) => ["10", ...parts].join(".")),
    fc.tuple(octet, octet, octet).map((parts) => ["127", ...parts].join(".")),
    fc.tuple(octet, octet).map((parts) => ["192", "168", ...parts].join(".")),
    fc.tuple(fc.integer({ min: 16, max: 31 }), octet, octet)
      .map((parts) => ["172", ...parts].join(".")),
  );
  await fc.assert(fc.asyncProperty(address, async (host) => {
    // Literal private addresses exercise the guard without resolving a hostname.
    await assert.rejects(assertPublicHttpUrl("https://" + host + "/"), /non-public/);
  }), options);
});

test("fuzz bounded JSON-LD: malformed and structured input preserves report limits and counts", () => {
  const value = fc.jsonValue({ maxDepth: 2, maxKeys: 5 });
  const schema = fc.record({
    "@context": fc.constant("https://schema.org"),
    "@type": fc.constantFrom("Article", "Product", "FAQPage", "BreadcrumbList", "Organization"),
    name: value,
    offers: value,
    mainEntity: value,
    itemListElement: value,
    datePublished: value,
  }).map((record) => JSON.stringify(record));
  const block = fc.oneof(fc.string({ maxLength: 200 }), value.map((item) => JSON.stringify(item)), schema);
  fc.assert(fc.property(fc.array(block, { maxLength: MAX_SUPPORTED_SCHEMA_SCRIPTS }), (blocks) => {
    const result = reviewSupportedJsonLd(blocks);
    assert.equal(result.blocks_seen, blocks.length);
    assert.equal(result.blocks_checked + result.blocks_skipped, blocks.length);
    assert.ok(result.nodes_examined >= 0 && result.nodes_examined <= MAX_SUPPORTED_SCHEMA_NODES);
    assert.equal(result.total_findings, result.errors + result.warnings + result.unverified);
    assert.equal(result.findings.length, Math.min(result.total_findings, MAX_SUPPORTED_SCHEMA_FINDINGS));
    assert.equal(result.findings_truncated, result.total_findings > MAX_SUPPORTED_SCHEMA_FINDINGS);
  }), options);
});
