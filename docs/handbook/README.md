# Web Validator handbook

**Source reference:** `fec4ff4ff2ce7600d7cd16aa34576fa91e1cf442`, 1 December 2026. This handbook describes the repository at that revision, not a promise that every source change is available in every distribution. The local package version is 1.3.58; the hosted source version is 0.6.0; the VS Code extension source version is 0.1.0. Check the installed or deployed surface before relying on a capability.

## Start here

| If you need to… | Read |
| --- | --- |
| Install the MCP, select the correct runtime, and perform a safe first check | [Getting started](getting-started.md) |
| Find an exact tool name, equivalent tool, or runtime restriction | [Tool selection](tool-selection.md) |
| Diagnose an authorized site, compare releases, or collect offline evidence | [Audit playbooks](audit-playbooks.md) |
| Decide what data may leave your computer or what files may be accessed | [Security and data handling](security-and-data-handling.md) |
| Interpret failures, investigate missing tools, and reproduce a bug | [Troubleshooting](troubleshooting.md) |
| Develop, test, review, package, and qualify a release | [Maintainer runbook](maintainer-runbook.md) |
| Improve this documentation and reproduce its audit | [Documentation review and maintenance](documentation-review.md) |

Use the [repository README](../../README.md) for supported client configurations and the full tool descriptions. This handbook answers operational questions that cut across the individual feature guides; it does not replace them. The [module map](../architecture/seo-modules.md) identifies source ownership and feature-specific acceptance criteria. The [roadmap](../roadmap.md) distinguishes future work from implemented capabilities.

## Three implementation surfaces, two MCP transports

The local Node.js server exposes stdio MCP. The hosted Cloudflare Worker exposes Streamable HTTP MCP. The editor extension offers local Problems-panel diagnostics, not another MCP transport. The optional CLI crawler is a separate, opt-in local diagnostic, not a hosted tool. Select the least capable surface that can answer the question. A pure markup comparison should not require a live crawl or browser.

There are 39 local MCP registrations and 27 hosted registrations at the source revision above. The names are not interchangeable: a local dotted name generally has a different hosted name, and several local capabilities have no hosted counterpart. Discover the actual runtime catalog with `tools/list`; a client listing a cached catalog is not sufficient proof of what a newly released runtime supports.

## Reading evidence responsibly

A finding is an observation within a declared input, sample, and method. A bounded sitemap sample is not an exhaustive site crawl. A parser warning is not a comprehensive standards verdict. A failed check is not a successful check with zero findings. An advisory or unavailable capability must not be presented as a verified repair.

For security issues, use the [private reporting policy](../../SECURITY.md), not a public documentation issue. For changes to the handbook, use the [contribution process](../../CONTRIBUTING.md) and record actual verification evidence. A reviewer should inspect the precise revision and test the claims that matter for their changes.
