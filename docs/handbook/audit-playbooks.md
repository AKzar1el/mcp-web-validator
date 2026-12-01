# Repeatable audit playbooks

[Handbook index](README.md) · [Tool selection](tool-selection.md) · [Data handling](security-and-data-handling.md)

These playbooks are decision sequences, not an instruction to run every tool against every site. Start with the narrowest input and stop when the evidence answers the question. Live requests in examples are illustrative: replace example.com only with an authorized, non-confidential target. The supplied-input examples can be tested without contacting that hostname.

## A. Validate markup before publication

1. Obtain the actual final HTML for one representative template. Prefer a synthetic fixture when diagnosing the validator itself.
2. Run local `seo.metadata` and `schema.markup` on that HTML. Both receive `htmlContent` and do not fetch page assets.
3. For an explicit conformance check, choose the local Nu checker if already configured, or authorize submission of non-confidential HTML to the external W3C validator. For XHTML, use the actual .xhtml file path; changing the file suffix merely to silence a parsing problem is not a valid correction.
4. Review selected JSON-LD structure using `schema.supported` where the schema type is covered. A syntactically valid JSON object may still have missing or unsuitable properties.
5. Where CSS is relevant, run `css.local` with `checker: "stylelint"` for local quality checks or the W3C mode for a standards-service check. Do not equate their output.
6. Re-run the same tools with the same fixture after the fix. Record changed findings, whether each check completed, and whether diagnostic previews were truncated.

A useful deliberately broken JSON-LD regression fixture is:

```json
{
  "htmlContent": "<script type=\"application/ld+json\">{\"@type\":\"WebSite\",}</script>"
}
```

The local syntax checker should identify a JSON syntax issue. Repair the trailing comma and compare the completed results. The example is not intended to exercise full Schema.org semantics or search-engine eligibility.

Do not upload an entire private repository to investigate one markup warning. Extract a minimal representative fragment that preserves the failure.

## B. Triage public HTTP delivery before judging SEO

If a page audit shows an HTTP failure, determine whether the document was actually available. A useful offline first check is `http.delivery` (hosted: `diagnose_http_delivery`):

```json
{
  "observations": [
    {
      "url": "https://example.com/",
      "status_code": 503,
      "headers": {"Retry-After": "120"}
    }
  ]
}
```

The supplied response illustrates a server-error status and an advertised retry delay. There is no live request. Preserve the observation's real acquisition time in your own notes; the tool did not acquire the response.

When a live diagnostic is justified, supply only the authorized query-free URL instead of observations. If the result shows an explicit challenge, rate limit, forbidden response or a redirect boundary, record that before launching other analyzers. Do not bypass the challenge, impersonate a search crawler, or claim that a normal service GET represents Googlebot's actual response.

For intermittent availability, use repeated observations rather than treating one request as uptime. `http.availability` accepts a bounded caller-supplied sequence or a small live sample. For an explicit local archive use `availability.history` with action `capture`; it performs a live GET and writes a local observation, possibly evicting an old one. A `list` operation reads existing observations and is a better first action when an archive already exists.

Use `crawler.access` for robots/directive evidence and `http.redirect_chain` for same-origin redirect/canonical evidence. These tools answer different questions. A blocked or unavailable document has not undergone a meaningful static markup quality check.

## C. Establish a bounded site baseline

The hosted `audit_public_site` provides a sitemap-first public audit. Begin small:

```json
{
  "site_url": "https://example.com/",
  "max_pages": 2,
  "page_offset": 0
}
```

This example is a **live** site-audit call. It can fetch the seed, robots rules, sitemap documents and selected pages. The returned HTML may be submitted to the external Nu service. Do not execute it against a site you are not authorized to inspect.

Keep the structured result, not only the human-readable overview. Record the discovery fingerprint, selected and completed page counts, partial and failed checks, and page identifiers. The source defaults to five pages and caps the selected batch at eight. Discovery can be limited independently of that batch, so do not equate pages selected with total site size.

If the response supports continuation, pass its next offset and the discovery fingerprint to the next call. The continuation must match the earlier discovery state. If discovery has changed, restart at offset zero instead of forcing an invalid comparison. Do not concatenate pages from different discovery fingerprints into a purportedly complete crawl.

After reviewing delivery and markup findings, investigate the sampled indexability graph and any duplicate, hreflang, or content-quality signals. For a suspected issue outside the sample, gather evidence for the relevant pages explicitly. The site audit does not recursively follow links or prove orphan status, full index coverage, or the ranking effect of any finding.

A useful report separates:

- observed defects on completed checks;
- incomplete checks and transport failures;
- advisory leads from static evidence;
- unvisited or unverified targets;
- recommended owner-side verification, including Search Console when relevant.

## D. Compare a deployment without inventing causal evidence

For the most focused offline before/after comparison, call local `audit.production_change` or hosted `compare_production_snapshots` with two captured responses from the same exact page:

```json
{
  "page_url": "https://example.com/",
  "baseline": {
    "observed_at": "2026-11-30T10:00:00Z",
    "http_status": 200,
    "html": "<html><head><title>Before</title></head><body><main><h1>Before</h1></main></body></html>"
  },
  "current": {
    "observed_at": "2026-12-01T10:00:00Z",
    "http_status": 200,
    "html": "<html><head><title>After</title></head><body><main><h1>After</h1></main></body></html>"
  }
}
```

The timestamps and content are synthetic. Expect title/H1 and content-change evidence, not a judgment that one version is better. If the second capture is a 503 with an empty body, the tool must not conclude that missing page content represents an improvement.

For broader release review, use `compare_site_audits` on original structured results from two equivalent site-audit batches. Inspect per-page completion and sample equivalence before comparing aggregate issues. A health score computed by Web Validator is a diagnostic heuristic, not a search ranking score.

If you maintain local history, save authorized compact results explicitly using `audit.history`, retrieve the needed versions, and use `audit.trends` for multiple saved IDs. Pass IDs in oldest-first order. The oldest of ten versions may have been evicted; never substitute a different version to make a chart look complete. The hosted equivalent receives caller-supplied timestamped snapshots instead of local IDs.

Use `audit.monitor` or `preview_regression_alerts` only for manual dry-run threshold experiments. No notification was sent, no scheduled check created, and no webhook configured. Treat a preview as a request for a human investigation, not an automatically confirmed regression incident.

## E. Investigate browser-dependent issues

For a responsive issue in a local fixture, choose explicit viewports and a fresh output directory under the configured workspace root. Example local `screenshot.capture` arguments, assuming the fixture and authorized workspace already exist:

```json
{
  "targetPath": "C:/work/validator-fixtures/page.html",
  "outputDir": "C:/work/validator-fixtures/new-captures",
  "viewports": [
    {"name": "mobile", "width": 375, "height": 812},
    {"name": "desktop", "width": 1440, "height": 900}
  ]
}
```

This launches a browser and writes PNGs. Existing matching output filenames can be replaced; use a separate baseline directory if comparing. An initial pinned browser installation may require network access. A missing baseline, mismatched dimensions, incomplete assets or resource-budget error is not zero visual change.

Select `browser.viewport_parity` for bounded static mobile/desktop evidence; it does not load a full production hydration environment. Select `browser.wcag` for sampled keyboard and accessibility review leads, not a WCAG conformance certificate. Select `browser.dom_diff` for differences between source and rendered DOM under the feature's declared script/network restrictions. Consult the corresponding [tool reference](tool-selection.md) and feature guide before interpreting results.

Distinguish lab performance from real-user field measurements. The isolated Lighthouse lab does not replace CrUX or actual production asset loading. CrUX aggregates field observations over a rolling interval; a missing field result is missing evidence, not zero latency.

## F. Handoff a finding

Write a short issue record with the exact tool, runtime/version, input mode, observation time, sanitized expected and actual output, completeness, and one proposed next check. Keep original input private if it contains customer data. A fix should be verified by the same reproduction and a negative fixture where feasible. Do not file raw vulnerability reproductions publicly; use the [security policy](../../SECURITY.md).
