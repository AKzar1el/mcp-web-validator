// Copyright (c) 2026 AKzar1el and Web Validator contributors
// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import test from "node:test";
import { generateValidationReport } from "../dist/index.js";
import { reportContent } from "../dist/presentation.js";

const html = "<!doctype html><html><head><title>Test</title></head><body><h1>Test</h1></body></html>";
const htmlMessages = [{ type: "error", message: "Missing language attribute" }];
const cssMessages = [{ type: "error", line: 1, message: "Unexpected token" }];
const seoIssues = [{ severity: "warning", category: "SEO", message: "Missing description" }];
const schemaIssues = [{ severity: "error", category: "Schema", message: "Invalid JSON-LD" }];
const links = [{ url: "https://example.com/", status: 200, ok: true }];

function reportDependencies(overrides = {}) {
  return {
    readTextFile: async (filePath) => filePath.endsWith(".css") ? "body {}" : html,
    validateHtmlContent: async () => htmlMessages,
    validateCssContent: async () => cssMessages,
    auditSeoMetadata: () => seoIssues,
    validateSchemaMarkup: () => schemaIssues,
    checkBrokenLinks: async () => links,
    ...overrides,
  };
}

async function runReport(overrides, options = {}) {
  return generateValidationReport(
    { htmlFilePath: "page.html", ...options },
    reportDependencies(overrides),
  );
}

test("validation report keeps all-success results and treats omitted CSS as not audited", async () => {
  const withoutCss = await runReport({});
  assert.deepEqual(withoutCss.failedChecks, []);
  assert.equal(withoutCss.summary.cssScore, null);
  assert.equal(typeof withoutCss.summary.overallScore, "number");

  const withCss = await runReport({}, { cssFilePath: "page.css" });
  assert.deepEqual(withCss.failedChecks, []);
  assert.deepEqual(withCss.htmlMessages, htmlMessages);
  assert.deepEqual(withCss.cssMessages, cssMessages);
  assert.deepEqual(withCss.seoIssues, seoIssues);
  assert.deepEqual(withCss.schemaIssues, schemaIssues);
  assert.deepEqual(withCss.links, links);
  assert.equal(typeof withCss.summary.overallScore, "number");
});

test("validation report presentation treats Nu info+warning diagnostics as warnings", async () => {
  const report = await runReport({
    validateHtmlContent: async () => [
      { type: "info", subType: "warning", message: "Consider adding a lang attribute." },
      { type: "info", message: "Trailing slash on void elements has no effect." },
    ],
    auditSeoMetadata: () => [],
    validateSchemaMarkup: () => [],
    checkBrokenLinks: async () => [],
  });
  const content = reportContent(report);

  assert.match(content, /^### Validation report: attention needed/m);
  assert.match(content, /\*\*Warning\*\*: HTML: Consider adding a lang attribute/);
  assert.match(content, /\*\*Check\*\*: HTML: Trailing slash on void elements has no effect/);
});

test("validation report preserves full HTML counts when returned diagnostics are capped", async () => {
  const cappedMessages = Array.from({ length: 200 }, (_, index) => ({
    type: "error",
    message: `Issue ${index + 1}`,
  }));
  const report = await runReport({
    validateHtmlContent: async () => cappedMessages,
    validateHtmlContentDetailed: async () => ({
      messages: cappedMessages,
      total: 205,
      truncated: true,
      counts: { error: 205, warning: 0, info: 0 },
    }),
    auditSeoMetadata: () => [],
    validateSchemaMarkup: () => [],
    checkBrokenLinks: async () => [],
  });

  assert.equal(report.htmlMessages.length, 200);
  assert.equal(report.htmlTotalMessages, 205);
  assert.equal(report.htmlTruncated, true);
  assert.equal(report.summary.htmlErrors, 205);
  assert.match(report.report, /200 shown of 205/);
  assert.match(reportContent(report), /first 200 of 205 HTML diagnostics/i);
});

test("validation report validates local .xhtml and .xht files with XHTML media-type semantics", async () => {
  const readMediaTypes = [];
  const validationMediaTypes = [];
  const overrides = {
    readTextFile: async (filePath, _maxBytes, mediaType) => {
      readMediaTypes.push([filePath, mediaType]);
      return html;
    },
    validateHtmlContentDetailed: async (_markup, mediaType) => {
      validationMediaTypes.push(mediaType);
      return {
        messages: [],
        total: 0,
        truncated: false,
        counts: { error: 0, warning: 0, info: 0 },
      };
    },
    auditSeoMetadata: () => [],
    validateSchemaMarkup: () => [],
    checkBrokenLinks: async () => [],
  };
  const xhtmlReport = await runReport(overrides, { htmlFilePath: "page.XHTML" });
  const xhtReport = await runReport(overrides, { htmlFilePath: "page.XhT" });
  const htmlReport = await runReport(overrides, { htmlFilePath: "page.html" });

  assert.deepEqual(readMediaTypes, [
    ["page.XHTML", "application/xhtml+xml"],
    ["page.XhT", "application/xhtml+xml"],
    ["page.html", "text/html"],
  ]);
  assert.deepEqual(validationMediaTypes, ["application/xhtml+xml", "application/xhtml+xml", "text/html"]);
  assert.deepEqual(xhtmlReport.failedChecks, []);
  assert.deepEqual(xhtReport.failedChecks, []);
  assert.deepEqual(htmlReport.failedChecks, []);
});

test("validation report reads local CSS using stylesheet byte-decoding semantics", async () => {
  const readMediaTypes = [];
  const report = await runReport({
    readTextFile: async (filePath, _maxBytes, mediaType) => {
      readMediaTypes.push([filePath, mediaType]);
      return filePath.endsWith(".css") ? "body {}" : html;
    },
    validateCssContent: async () => [],
    auditSeoMetadata: () => [],
    validateSchemaMarkup: () => [],
    checkBrokenLinks: async () => [],
  }, { htmlFilePath: "page.html", cssFilePath: "page.css" });

  assert.deepEqual(readMediaTypes, [
    ["page.html", "text/html"],
    ["page.css", "text/css"],
  ]);
  assert.deepEqual(report.failedChecks, []);
});

test("validation report preserves full CSS counts when returned diagnostics are capped", async () => {
  const cappedMessages = Array.from({ length: 200 }, (_, index) => ({
    type: "error",
    line: index + 1,
    message: `CSS issue ${index + 1}`,
  }));
  const report = await runReport({
    validateCssContent: async () => cappedMessages,
    validateCssContentDetailed: async () => ({
      messages: cappedMessages,
      total: 205,
      truncated: true,
      counts: { error: 205, warning: 0, compatibilityLimitation: 0 },
    }),
    auditSeoMetadata: () => [],
    validateSchemaMarkup: () => [],
    checkBrokenLinks: async () => [],
  }, { cssFilePath: "page.css" });

  assert.equal(report.cssMessages.length, 200);
  assert.equal(report.cssTotalMessages, 205);
  assert.equal(report.cssTruncated, true);
  assert.equal(report.summary.cssErrors, 205);
  assert.match(report.report, /200 shown of 205/);
  assert.match(reportContent(report), /first 200 of 205 CSS diagnostics/i);
});

test("validation report preserves full SEO and schema counts when returned findings are capped", async () => {
  const cappedSeo = Array.from({ length: 200 }, (_, index) => ({
    severity: "warning",
    category: "SEO",
    message: `SEO issue ${index + 1}`,
  }));
  const cappedSchema = Array.from({ length: 200 }, (_, index) => ({
    severity: "error",
    category: "Schema",
    message: `Schema issue ${index + 1}`,
  }));
  const report = await runReport({
    auditSeoMetadata: () => cappedSeo,
    auditSeoMetadataDetailed: () => ({
      issues: cappedSeo,
      totalIssues: 205,
      truncated: true,
      counts: { error: 0, warning: 205, info: 0 },
    }),
    validateSchemaMarkup: () => cappedSchema,
    validateSchemaMarkupDetailed: () => ({
      issues: cappedSchema,
      totalIssues: 205,
      truncated: true,
      counts: { error: 205, warning: 0, info: 0 },
    }),
    checkBrokenLinks: async () => [],
  });

  assert.equal(report.seoIssues.length, 200);
  assert.equal(report.seoTotalIssues, 205);
  assert.equal(report.seoTruncated, true);
  assert.equal(report.schemaIssues.length, 200);
  assert.equal(report.schemaTotalIssues, 205);
  assert.equal(report.schemaTruncated, true);
  assert.equal(report.summary.seoWarnings, 205);
  assert.equal(report.summary.schemaErrors, 205);
  assert.match(report.report, /400 shown of 410/);
  assert.match(reportContent(report), /first 200 of 205 SEO findings/i);
  assert.match(reportContent(report), /first 200 of 205 JSON-LD findings/i);
});

test("validation report renders untrusted HTML-like diagnostics as literal Markdown text", async () => {
  const report = await runReport({
    validateHtmlContent: async () => [{
      type: "error",
      message: "Bad <script>alert(1)</script> & markup",
      extract: '<img src=x onerror="alert(1)">',
    }],
    auditSeoMetadata: () => [{
      severity: "warning",
      category: "SEO",
      message: "Review <meta> & metadata",
      element: '<meta name="description" content="unsafe">',
    }],
    validateSchemaMarkup: () => [],
    checkBrokenLinks: async () => [],
  });

  assert.doesNotMatch(report.report, /<script>|<img|<meta/);
  assert.match(report.report, /Bad &lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; markup/);
  assert.match(report.report, /&lt;img src=x onerror="alert\(1\)"&gt;/);
  assert.match(report.report, /Review &lt;meta&gt; &amp; metadata/);
  assert.match(report.report, /&lt;meta name="description" content="unsafe"&gt;/);
});

test("validation report renders untrusted Markdown syntax as literal table text", async () => {
  const report = await runReport({
    validateHtmlContent: async () => [{
      type: "error",
      message: "Bad ![pixel](https://tracker.example/pixel) **bold** [link](https://example.test)",
      extract: "# heading _emphasis_",
    }],
    auditSeoMetadata: () => [{
      severity: "warning",
      category: "SEO",
      message: "Review [metadata](https://example.test/meta)",
      element: "![preview](https://tracker.example/image)",
    }],
    validateSchemaMarkup: () => [],
    checkBrokenLinks: async () => [],
  });

  assert.doesNotMatch(report.report, /!\[pixel\]\(|\*\*bold\*\*|\[link\]\(/);
  assert.ok(report.report.includes("Bad !\\[pixel\\](https://tracker.example/pixel) \\*\\*bold\\*\\* \\[link\\](https://example.test)"));
  assert.ok(report.report.includes("# heading \\_emphasis\\_"));
  assert.ok(report.report.includes("Review \\[metadata\\](https://example.test/meta)"));
  assert.ok(report.report.includes("!\\[preview\\](https://tracker.example/image)"));
});
test("validation report keeps local and link results when HTML validation fails", async () => {
  const report = await runReport({
    validateHtmlContent: async () => { throw new Error("Nu HTML Checker unavailable"); },
  });

  assert.deepEqual(report.failedChecks, ["html"]);
  assert.equal(report.summary.htmlScore, null);
  assert.equal(report.summary.overallScore, null);
  assert.deepEqual(report.seoIssues, seoIssues);
  assert.deepEqual(report.schemaIssues, schemaIssues);
  assert.deepEqual(report.links, links);
  assert.match(report.errors?.[0] ?? "", /HTML validation was unavailable/);
  assert.match(reportContent(report), /Partial validation report: HTML validation was unavailable; remaining checks completed/);
});

test("validation report keeps independent results when CSS validation or CSS reading fails", async () => {
  const validationFailure = await runReport({
    validateCssContent: async () => { throw new Error("CSS validator unavailable"); },
  }, { cssFilePath: "page.css" });

  assert.deepEqual(validationFailure.failedChecks, ["css"]);
  assert.equal(validationFailure.summary.cssScore, null);
  assert.deepEqual(validationFailure.htmlMessages, htmlMessages);
  assert.deepEqual(validationFailure.seoIssues, seoIssues);
  assert.deepEqual(validationFailure.schemaIssues, schemaIssues);
  assert.deepEqual(validationFailure.links, links);

  let cssValidationCalled = false;
  const readFailure = await runReport({
    readTextFile: async (filePath) => {
      if (filePath.endsWith(".css")) throw new Error("CSS file is unreadable");
      return html;
    },
    validateCssContent: async () => {
      cssValidationCalled = true;
      return cssMessages;
    },
  }, { cssFilePath: "page.css" });

  assert.deepEqual(readFailure.failedChecks, ["css"]);
  assert.equal(cssValidationCalled, false);
  assert.deepEqual(readFailure.htmlMessages, htmlMessages);
  assert.match(readFailure.errors?.[0] ?? "", /CSS file is unreadable/);
});

test("validation report keeps successful checks when link checking fails", async () => {
  const report = await runReport({
    checkBrokenLinks: async () => { throw new Error("Link checker timed out"); },
  });

  assert.deepEqual(report.failedChecks, ["links"]);
  assert.equal(report.summary.linkScore, null);
  assert.deepEqual(report.htmlMessages, htmlMessages);
  assert.deepEqual(report.seoIssues, seoIssues);
  assert.deepEqual(report.schemaIssues, schemaIssues);
  assert.match(report.errors?.[0] ?? "", /Link checker timed out/);
});

test("validation report withholds SEO score when schema analysis fails", async () => {
  const report = await runReport({
    validateSchemaMarkup: () => { throw new Error("Schema analysis failed"); },
  });

  assert.deepEqual(report.failedChecks, ["schema"]);
  assert.equal(report.summary.seoScore, null);
  assert.equal(report.summary.overallScore, null);
  assert.deepEqual(report.seoIssues, seoIssues);
  assert.deepEqual(report.schemaIssues, []);
  assert.deepEqual(report.links, links);
  assert.match(report.errors?.[0] ?? "", /JSON-LD analysis was unavailable/);
});

test("validation report records unexpected local analysis failures without losing other checks", async () => {
  const report = await runReport({
    auditSeoMetadata: () => { throw new Error("SEO analysis failed"); },
    validateSchemaMarkup: () => { throw new Error("Schema analysis failed"); },
  });

  assert.deepEqual(report.failedChecks, ["seo", "schema"]);
  assert.equal(report.summary.seoScore, null);
  assert.equal(report.summary.overallScore, null);
  assert.deepEqual(report.htmlMessages, htmlMessages);
  assert.deepEqual(report.links, links);
  assert.equal(report.errors?.length, 2);
});

test("validation report preserves remaining results and discloses every failed check", async () => {
  const report = await runReport({
    validateHtmlContent: async () => { throw new Error("HTML unavailable"); },
    validateCssContent: async () => { throw new Error("CSS unavailable"); },
    checkBrokenLinks: async () => { throw new Error("Links unavailable"); },
  }, { cssFilePath: "page.css" });

  assert.deepEqual(report.failedChecks, ["html", "css", "links"]);
  assert.equal(report.summary.overallScore, null);
  assert.deepEqual(report.seoIssues, seoIssues);
  assert.deepEqual(report.schemaIssues, schemaIssues);
  assert.equal(report.errors?.length, 3);
  assert.match(report.report, /Partial validation report/);
  assert.match(reportContent(report), /HTML validation, CSS validation, link checking were unavailable/);
});

test("validation report still rejects a fatal HTML file read failure", async () => {
  await assert.rejects(
    runReport({ readTextFile: async () => { throw new Error("HTML file is unreadable"); } }),
    /HTML file is unreadable/,
  );
});
