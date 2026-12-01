# Tool selection and cross-surface reference

[Handbook index](README.md) · [Audit playbooks](audit-playbooks.md)

This is a navigation map for the **39 local** and **27 hosted** tools registered at the handbook's source revision. It complements the detailed [README tool tables](../../README.md#tools). The live schema is authoritative for input shapes. A dash means no standalone counterpart in the other runtime; it does not imply a feature should be implemented remotely.

**Mode vocabulary:** supplied = analyzes caller-provided observations or markup; live = contacts an authorized public endpoint; local file = accesses the local machine; browser = launches a local Chromium instance; archive = reads or writes local state. Even an offline analyzer running in the hosted Worker receives its input over HTTP.

## Markup, page and content review

| Need | Local stdio | Hosted HTTP | Select when |
| --- | --- | --- | --- |
| HTML conformance of a file | `html.local` | — | A selected local HTML/XHTML file; Nu remote or explicitly configured local mode |
| HTML conformance of a URL | `html.url` | `validate_html` | Authorized public HTML or, hosted, supplied markup; may submit to external Nu |
| CSS validation or lint | `css.local` | `validate_css` | Selected local CSS with Jigsaw or Stylelint; hosted supplied CSS parsing is different |
| SEO metadata | `seo.metadata` | `audit_seo_metadata` | Supplied static markup, no target page fetch |
| JSON-LD syntax | `schema.markup` | `validate_schema_markup` | JSON parsing only |
| Supported JSON-LD profiles | `schema.supported` | `validate_supported_schema` | Selected types/properties, not full vocabulary semantics |
| Broken public links | `links.broken` | `check_broken_links` | Bounded public requests to extracted links; redirects are reported |
| Combined validation | `report.validation` | `generate_validation_report` | Local selected files versus hosted supplied markup; understand external requests |
| Public webpage audit | — | `audit_public_webpage` | One authorized public HTML response; optional focused links |
| Sitemap-first page audit | — | `audit_public_site` | Bounded discovery and up to eight same-origin selected HTML pages |
| Main-content duplicates | `content.duplicates` | — | Supplied same-language pages; hosted site audit includes related sampled findings |
| Content quality leads | `content.quality` | — | Supplied static main text; hosted site audit includes sampled signals |
| Locale clusters | `site.hreflang` | — | Supplied localized pages; hosted site audit includes bounded cluster evidence |
| Citation and methodology | `content.provenance` | `verify_content_provenance` | Supplied source evidence and declarations; no source retrieval or fact-check claim |
| Metadata consistency | `content.metadata` | `review_metadata_consistency` | Repeated and conflicting metadata across supplied pages |
| Intent comparison | `content.competitors` | `compare_competitor_intent` | Supplied primary and competitor pages; no search-result scraping or ranking claim |
| Capability promises | `product.claims` | `verify_product_claims` | Supplied HTML or one public page versus the respective runtime registry |

For deeper rules and limitations, see [duplicate evidence](../p1-01-same-language-duplicates.md), [hreflang](../p1-02-multilingual-clusters.md), [content quality](../p1-03-empty-boilerplate-content.md), [product claims](../p1-04-verified-product-claims.md), [provenance](../p1-05-citation-methodology-consistency.md), [intent](../p1-06-competitor-intent-comparison.md), [schema profiles](../p1-07-supported-structured-data.md), and [metadata](../p1-09-metadata-consistency.md).

## HTTP delivery and site architecture

| Need | Local stdio | Hosted HTTP | Select when |
| --- | --- | --- | --- |
| HTTP delivery | `http.delivery` | `diagnose_http_delivery` | Live one bounded chain or supplied response hops; no body analysis |
| Sampled availability | `http.availability` | `review_availability_history` | Supplied observations or small live repeated sample, not continuous uptime |
| Saved availability | `availability.history` | — | Explicit local capture, read/list or comparison of local archive |
| Robots/crawler access | `crawler.access` | `review_crawler_access` | Supplied or live bounded robots/directive evidence, not actual bot identity |
| Redirect/canonical chain | `http.redirect_chain` | `review_redirect_canonical_chains` | Supplied chain or bounded same-origin live evidence |
| Sitemap inventory | `site.sitemaps` | `review_sitemap_inventory` | Supplied documents/observations or bounded live sample |
| Internal-link graph | `site.link_graph` | `review_internal_link_graph` | Supplied or bounded live sampled graph; potential, not confirmed orphan leads |
| Internal-link labels | `site.links` | `review_internal_links` | Supplied pages; no destination fetch or semantic relevance verdict |
| Non-HTML directives | `http.directives` | `review_http_directives` | Supplied response observations for MIME, robots and Link headers |
| HTTPS/security signals | `http.security` | `review_https_security` | Supplied response headers/optional HTML; not a TLS scan |
| URL variants | `http.variants` | `review_url_variants` | Supplied candidate variants, redirects, canonicals and fingerprints |

See [delivery](../v01-http-delivery.md), [availability](../v02-availability-history.md), [crawler access](../v03-crawler-access.md), [redirect chains](../v04-redirect-canonical-chains.md), [sitemaps](../v05-sitemap-inventory.md), [link graph](../v06-internal-link-graph.md), [link labels](../p1-08-internal-link-quality.md), [directives](../p1-11-non-html-http-directives.md), [security signals](../p1-13-https-security.md), and [variants](../p1-14-url-variants.md).

## Rendering, performance and local investigations

| Need | Local stdio | Hosted HTTP | Select when |
| --- | --- | --- | --- |
| Responsive PNG | `screenshot.capture` | — | Local file or authorized public URL; writes PNGs, optional local baseline comparison |
| Static media signals | `media.diagnostics` | — | Supplied HTML, no media downloads |
| Keyboard/accessibility leads | `browser.wcag` | — | Sanitized local browser fixture, no page scripts/network; optional axe |
| Raw vs rendered DOM | `browser.dom_diff` | — | Supplied snapshots or bounded offline inline-script execution; optional initial public fetch |
| Resource failures | `browser.resource_failures` | — | Supplied outcomes or short guarded browser network sample |
| Viewport parity | `browser.viewport_parity` | — | Fixed mobile/desktop views with network and page scripts disabled; optional initial public fetch |
| Lighthouse laboratory | `browser.lighthouse_lab` | — | Isolated local static HTML lab; not field INP or production RUM |
| Chrome UX Report | `performance.crux_field` | — | Supplied CrUX JSON or explicitly authorized API call with existing local key |
| Crawler access logs | `crawler.logs` | — | Supplied log records; optional fixed Google IP-range evidence download |

The [browser module guide](../../src/modules/browser-ux/README.md) and [external metrics guide](../../src/modules/external-metrics/README.md) explain implementation ownership. Feature details: [media](../p1-10-media-diagnostics.md), [keyboard checks](../p1-12-browser-wcag-interactions.md), [DOM comparison](../v07-raw-rendered-dom.md), [resource failures](../v08-browser-resource-failures.md), [viewport parity](../v09-mobile-desktop-parity.md), [Lighthouse](../v11-lighthouse-lab.md), [CrUX](../v11-crux-field.md), [logs](../v12-crawler-log-correlation.md), and [Google IP ranges](../v13-googlebot-ip-evidence.md).

## Regression evidence and history

| Need | Local stdio | Hosted HTTP | Select when |
| --- | --- | --- | --- |
| Save/read compact site-audit version | `audit.history` | — | Explicit local archive, ten versions total |
| Compare two site audits | — | `compare_site_audits` | Two supplied structured site-audit results |
| Multi-version comparison | `audit.trends` | `compare_historical_audits` | Local saved IDs versus caller-supplied timestamped snapshots |
| Manual regression alert preview | `audit.monitor` | `preview_regression_alerts` | Dry run, never notification delivery |
| Compare production HTML | `audit.production_change` | `compare_production_snapshots` | Two captured versions of the exact page, no live fetch |

Read [historical comparisons](../p2-01-historical-comparisons.md), [manual alert previews](../p2-02-manual-regression-alert-preview.md), and [production change](../v10-production-change-comparison.md) before relying on regression decisions.

## Choose a narrower evidence method

If an issue can be reproduced from markup already available, prefer a supplied-input analyzer. For HTTP failures, establish delivery before judging HTML. For multiple pages, record precisely which pages were sampled, which were omitted, and which checks completed. For runtime issues, distinguish a missing tool registration from a correctly registered tool that failed on its input.

Do not map a hosted name to a local name by mechanical punctuation replacement. Some paired tools have different required fields, validation implementations, output schemas and limits. For example, local JSON-LD syntax uses `htmlContent`, hosted syntax uses `html`; local CSS uses a file path whereas hosted CSS accepts raw CSS. Inspect the registered input schema on the actual client before making the request.
