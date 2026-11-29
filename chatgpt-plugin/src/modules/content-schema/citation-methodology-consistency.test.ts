// Copyright (c) 2026 AKzar1el and Web Validator contributors
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { analyzeProvenance, observeProvenancePage } from "./citation-methodology-consistency";

const page = "https://example.com/report";
const source = "https://doi.org/10.1000/sample";
const method = "https://example.com/methodology";
const evidence = {
  as_of: "2026-11-19",
  sources: [{ id: "study_26", url: source }],
  datasets: [{ id: "query_sample", version: "v2", as_of: "2026-11-10",
    methodology_id: "method_one", max_age_days: 20 }],
  methodologies: [{ id: "method_one", url: method }],
};
const html = (body: string, head = "") =>
  '<html lang=en><head>' + head + '</head><body><nav><a rel=cite href="https://example.com/nav">Nav</a></nav>'
  + '<main>' + body + '</main><footer><a rel=cite href="https://example.com/footer">Footer</a></footer></body></html>';
const body = '<a rel=cite data-citation-id=study_26 href="' + source + '">Reference</a>'
  + '<div data-dataset-id=query_sample data-dataset-version=v2 data-dataset-as-of=2026-11-10 data-methodology-id=method_one></div>'
  + '<a data-methodology-id=method_one href="' + method + '">Methods</a>';

describe("P1-05 hosted citation/dataset/method provenance analysis", () => {
  it("agrees only with explicit caller supplied metadata", () => {
    const obs = observeProvenancePage(html(body,
      '<meta property=article:published_time content=2026-11-01>'
      + '<meta property=article:modified_time content=2026-11-10>'), page);
    const r = analyzeProvenance([obs], evidence);
    expect(r).toMatchObject({
      scope: "supplied_static_html_and_evidence", pages_sampled: 1,
      pages_eligible: 1, citations_observed: 1, datasets_observed: 1,
      methodologies_observed: 1, conflicting_declarations: 0,
      unverified_declarations: 0, coverage_limited: false, total_findings: 0,
    });
    expect(r.consistent_declarations).toBeGreaterThanOrEqual(6);
  });
  it("flags version, reference, methodology and snapshot-date mismatches", () => {
    const altered = body.replace(source, "https://example.com/other")
      .replace("data-dataset-version=v2", "data-dataset-version=v8")
      .replace("2026-11-10", "2026-11-08").replace(method, "https://example.com/other-method");
    const r = analyzeProvenance([observeProvenancePage(html(altered), page)], evidence);
    expect(r.conflicting_declarations).toBeGreaterThanOrEqual(4);
    expect(r.findings.map((f) => f.code)).toEqual(expect.arrayContaining([
      "citation_target_differs_from_supplied_evidence", "dataset_version_conflict",
      "dataset_as_of_conflict", "methodology_link_conflict",
    ]));
  });
  it("does not fetch missing evidence, create bad claims or expose private reference URLs", () => {
    const observed = observeProvenancePage(html(
      '<a rel=cite data-citation-id=private_ref href="https://user:FAKE_TOKEN@example.com/a">A</a>'
      + '<a rel=cite href="https://example.com/unknown">B</a>'
      + '<div hidden><a rel=cite href="https://example.com/hidden">Hidden</a></div>'), page);
    const r = analyzeProvenance([observed]);
    expect(r.evidence_supplied).toBe(false);
    expect(r.conflicting_declarations).toBe(0);
    expect(r.citations_observed).toBe(2);
    expect(r.coverage_limited).toBe(true);
    expect(JSON.stringify(r)).not.toContain("FAKE_TOKEN");
  });
  it("only reports stale snapshots when a maximum age and reference date were supplied", () => {
    const stale = analyzeProvenance([observeProvenancePage(html(body), page)], {
      ...evidence, datasets: [{ ...evidence.datasets[0], max_age_days: 3 }],
    });
    expect(stale.findings.map((f) => f.code)).toContain("dataset_freshness_window_exceeded");
    const noAsOf = analyzeProvenance([observeProvenancePage(html(body), page)], {
      datasets: [{ ...evidence.datasets[0], max_age_days: 3 }],
    });
    expect(noAsOf.findings.map((f) => f.code)).not.toContain("dataset_freshness_window_exceeded");
  });
  it("honors page limits and truncated, deterministic findings", () => {
    const many = Array.from({ length: 80 }, (_, i) =>
      '<a rel=cite href="https://example.com/ref/' + i + '">Reference</a>').join("");
    const pages = Array.from({ length: 8 }, (_, i) =>
      observeProvenancePage(html(many), "https://example.com/report/" + i));
    const r = analyzeProvenance(pages);
    expect(r.coverage_limited).toBe(true);
    expect(r.findings.length).toBe(12);
    expect(r.findings_truncated).toBe(true);
    expect(JSON.stringify(r).length).toBeLessThan(14_000);
    expect(r).toEqual(analyzeProvenance(pages));
  });

  it("extracts bounded JSON-LD citations and datasets, without dereferencing sources", () => {
    const graph = { "@graph": [
      { "@type": ["https://schema.org/ScholarlyArticle", 7], datePublished: "2026-11-01", dateModified: "not-a-date", citation: [source, { identifier: "study_26", "@id": source }, { identifier: "unsafe", url: "https://user:FAKE_TOKEN@example.com/" }] },
      { "@type": "Dataset", identifier: "query_sample", version: "v2", dateModified: "2026-11-10", measurementTechnique: "Unverified prose" },
      { "@type": "Organization", citation: "https://example.com/ignored" },
      null,
    ] };
    const observed = observeProvenancePage(html('<time itemprop="dateModified" datetime="2026-11-12">Updated</time>',
      '<script type="application/ld+json">' + JSON.stringify(graph) + '</script>'), page);
    expect(observed.citations).toEqual([{ url: source }, { id: "study_26", url: source }, { id: "unsafe" }]);
    expect(observed.datasets).toEqual([{ id: "query_sample", version: "v2", as_of: "2026-11-10" }]);
    expect(observed.published_dates).toEqual(["2026-11-01"]);
    expect(observed.modified_dates).toEqual(["2026-11-12"]);
    expect(observed.invalid_dates).toBe(1);
    expect(observed.methodologies).toEqual([]);
    expect(JSON.stringify(observed)).not.toContain("FAKE_TOKEN");
  });

  it("reports malformed or oversized JSON-LD evidence as truncated rather than trusted", () => {
    const tooManyCitations = { "@type": "Article", citation: Array.from({ length: 18 }, (_, i) => `https://example.com/source/${i}`) };
    const head = '<script type="application/ld+json">{invalid</script>'
      + '<script type="application/ld+json">' + "x".repeat(20_001) + '</script>'
      + '<script type="application/ld+json">' + JSON.stringify(tooManyCitations) + '</script>';
    const observed = observeProvenancePage(html("<p>Report</p>", head), page);
    expect(observed.declarations_truncated).toBe(true);
    expect(observed.citations).toHaveLength(16);
    expect(observed.eligible).toBe(true);
    expect(observeProvenancePage("", page).eligible).toBe(false);
    expect(observeProvenancePage(html(body), "https://user:FAKE_TOKEN@example.com/").eligible).toBe(false);
  });
});
