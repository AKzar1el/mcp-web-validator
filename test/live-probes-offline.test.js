// Copyright (c) 2026 AKzar1el and Web Validator contributors
// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import test from "node:test";
import dns from "node:dns";
import { syncBuiltinESMExports } from "node:module";
import { gzipSync } from "node:zlib";
import { probeSitemapInventory } from "../dist/modules/http-crawl/sitemap-inventory-probe.js";
import { probeRedirectCanonicalChain } from "../dist/modules/http-crawl/redirect-canonical-probe.js";
import { probeInternalLinkGraph } from "../dist/modules/site-architecture/internal-link-graph-probe.js";
import { MAX_CHAIN_HTML_BYTES } from "../dist/modules/http-crawl/redirect-canonical-chains.js";

const site = "https://example.com/";
const url = (path) => new URL(path, site).href;
const response = (body, type = "text/html", extra = {}) => new Response(body, {
  ...extra, headers: { "content-type": type, ...extra.headers },
});
const xml = (path) => `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${url(path)}</loc></url></urlset>`;
const index = (...children) => `<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${children.map(path => `<sitemap><loc>${url(path)}</loc></sitemap>`).join("")}</sitemapindex>`;

// Exercise the real DNS-pinning and response-processing code with strictly
// offline transport. Any unplanned request or DNS host is an assertion failure.
async function withFixture(routes, run) {
  const originalFetch = globalThis.fetch;
  const originalLookup = dns.promises.lookup;
  const requests = [];
  const unexpected = [];
  dns.promises.lookup = async (host, options) => {
    if (host !== "example.com") { unexpected.push("DNS " + host); throw new Error("unexpected DNS host"); }
    const entry = { address: "1.1.1.1", family: 4 };
    return options?.all ? [entry] : entry;
  };
  syncBuiltinESMExports();
  globalThis.fetch = async (input, init) => {
    const target = String(input);
    requests.push(target);
    const next = routes.get(target);
    if (!next) { unexpected.push(target); throw new Error("unexpected fixture request"); }
    assert.equal(init.redirect, "manual");
    assert.ok(init.dispatcher, "public DNS result must be pinned");
    return next();
  };
  try {
    await run(requests);
    assert.deepEqual(unexpected, [], "no unexpected outbound target may be attempted");
  } finally {
    globalThis.fetch = originalFetch;
    dns.promises.lookup = originalLookup;
    syncBuiltinESMExports();
  }
}

test("live sitemap follows only bounded same-origin XML and gzip child inventory", async () => {
  await withFixture(new Map([
    [url("robots.txt"), () => response(`Sitemap: ${url("index.xml")}\n`, "text/plain")],
    [url("index.xml"), () => response(index("a.xml.gz", "b.xml", "c.xml"), "application/xml")],
    [url("a.xml.gz"), () => response(gzipSync(Buffer.from(xml("page-a"))), "application/gzip")],
    [url("b.xml"), () => response(xml("page-b"), "text/xml")],
  ]), async (requests) => {
    const result = await probeSitemapInventory(site);
    assert.equal(result.scope, "live_public_sitemap_sample");
    assert.equal(result.documents_observed, 3);
    assert.equal(result.distinct_page_urls, 2);
    assert.equal(result.missing_child_documents, 1);
    assert.equal(result.coverage_limited, true);
    assert.deepEqual(requests, [url("robots.txt"), url("index.xml"), url("a.xml.gz"), url("b.xml")]);
  });
});

test("live sitemap reports unreadable child representation and fails on an unavailable root", async () => {
  await withFixture(new Map([
    [url("sitemap.xml"), () => response(index("child.xml"), "application/xml")],
    [url("child.xml"), () => response("not XML", "text/html")],
  ]), async (requests) => {
    const result = await probeSitemapInventory(site, url("sitemap.xml"));
    assert.match(result.error, /representation limits/);
    assert.equal(result.documents_observed, 2);
    assert.deepEqual(requests, [url("sitemap.xml"), url("child.xml")]);
  });
  await withFixture(new Map([[url("sitemap.xml"), () => { throw new Error("fixture network failure"); }]]), async () => {
    await assert.rejects(probeSitemapInventory(site, url("sitemap.xml")), /cannot be sampled/);
  });
  await withFixture(new Map(), async (requests) => {
    await assert.rejects(probeSitemapInventory(site, "https://outside.example.org/sitemap.xml"), /same-origin/);
    await assert.rejects(probeSitemapInventory(site + "?secret=fixture"), /safe query-free/);
    assert.deepEqual(requests, []);
  });
});

test("live redirect probe records actual same-origin hops and terminal HTML evidence", async () => {
  await withFixture(new Map([
    [site, () => response(null, "text/html", { status: 301, headers: { location: "/final" } })],
    [url("final"), () => response('<html><head><link rel="canonical" href="/final"></head><body>Page</body></html>')],
  ]), async (requests) => {
    const result = await probeRedirectCanonicalChain(site, url("final"));
    assert.equal(result.scope, "live_public_redirect_probe");
    assert.equal(result.hops_observed, 2);
    assert.equal(result.chain_complete, true);
    assert.equal(result.expected_destination_match, true);
    assert.equal(result.final_status_code, 200);
    assert.deepEqual(requests, [site, url("final")]);
  });
});

test("live redirect probe refuses off-origin redirects and preserves partial evidence", async () => {
  await withFixture(new Map([
    [site, () => response(null, "text/html", { status: 302, headers: { location: "http://example.com/final" } })],
  ]), async (requests) => {
    const result = await probeRedirectCanonicalChain(site);
    assert.equal(result.hops_observed, 1);
    assert.equal(result.chain_complete, false);
    assert.deepEqual(requests, [site]);
  });
  await withFixture(new Map([
    [site, () => response(null, "text/html", { status: 302, headers: { location: "/final" } })],
    [url("final"), () => { throw new Error("fixture failure"); }],
  ]), async () => {
    const result = await probeRedirectCanonicalChain(site, url("final"));
    assert.equal(result.chain_complete, false);
    assert.equal(result.final_status_code, undefined);
    assert.equal(result.expected_destination_match, undefined);
    assert.match(result.error, /could not be completed/);
  });
  await withFixture(new Map([[site, () => response("bounded fixture", "text/html", {
    headers: { "content-length": String(MAX_CHAIN_HTML_BYTES + 1) },
  })]]), async () => {
    const result = await probeRedirectCanonicalChain(site);
    assert.match(result.error, /1 MiB/);
  });
  await withFixture(new Map([[site, () => { throw new Error("no response"); }]]), async () => {
    await assert.rejects(probeRedirectCanonicalChain(site), /before any response/);
    await assert.rejects(probeRedirectCanonicalChain(site + "?secret=fixture"), /query-free/);
  });
});

test("live internal graph never requests robots-disallowed or off-origin links", async () => {
  await withFixture(new Map([
    [url("robots.txt"), () => response("User-agent: *\nDisallow: /blocked\n", "text/plain")],
    [site, () => response('<main><a href="/allowed">Allowed</a><a href="/blocked">Blocked</a><a href="https://outside.example.org/">Offsite</a></main>')],
    [url("allowed"), () => response('<main><a href="/">Back</a></main>', "text/html; charset=utf-8", { headers: { "x-robots-tag": "noindex" } })],
  ]), async (requests) => {
    const result = await probeInternalLinkGraph(site);
    assert.equal(result.scope, "live_bounded_public_link_graph");
    assert.equal(result.pages_observed, 3);
    assert.equal(result.html_pages_examined, 2);
    assert.equal(result.linked_robots_blocked_pages, 1);
    assert.equal(result.linked_declared_noindex_pages, 1);
    assert.deepEqual(requests, [url("robots.txt"), site, url("allowed")]);
  });
});

test("live internal graph fails closed when robots permission is unknown", async () => {
  await withFixture(new Map([[url("robots.txt"), () => response("unavailable", "text/plain", { status: 503 })]]), async (requests) => {
    const result = await probeInternalLinkGraph(site);
    assert.match(result.error, /permission could not be verified/);
    assert.equal(result.robots_unknown_pages, 1);
    assert.equal(result.html_pages_examined, 0);
    assert.deepEqual(requests, [url("robots.txt")]);
  });
  await withFixture(new Map([[url("robots.txt"), () => response(null, "text/plain", { status: 404 })],
    [site, () => { throw new Error("fixture failed request"); }]]), async (requests) => {
    const result = await probeInternalLinkGraph(site);
    assert.equal(result.status_unknown_pages, 1);
    assert.equal(result.html_pages_examined, 0);
    assert.deepEqual(requests, [url("robots.txt"), site]);
  });
});
