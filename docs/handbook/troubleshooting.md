# Troubleshooting and interpreting failures

[Handbook index](README.md) · [Getting started](getting-started.md) · [Maintainer runbook](maintainer-runbook.md)

Follow the order below: identify the runtime, establish transport connectivity, choose a minimal safe fixture, and only then investigate live website behavior. This avoids changing network and security settings to compensate for the wrong executable or an incorrect tool name.

## The client cannot connect or a tool is missing

| Symptom | First check | Safe resolution |
| --- | --- | --- |
| Local process exits immediately | Node version, executable path, package version, stderr | Use supported Node and correct client configuration; build if using source |
| Local terminal appears idle | Is it a stdio process waiting for MCP messages? | Connect an MCP client instead of expecting a web page |
| Duplicate tools or unexpected results | Multiple configured servers or cached catalogs | Identify the active transport and retain the intended source |
| Hosted connection fails | HTTPS endpoint, transport, response status | Use Streamable HTTP and the documented endpoint; do not make a local stdio process listen publicly |
| Tool listed in docs but absent | Source versus published/deployed revision | Inspect actual `tools/list`; verify the installed package or hosted canary |
| Tool rejects a field | Selected surface's input schema | Use the exact registered name and field casing |
| A source change is not visible after merge | Release and activation state | Restart a deliberate source configuration, or wait for an authorized published release; don't assume merge deploys |

Check the local environment without printing secrets:

```sh
node --version
npm --version
git rev-parse HEAD
git status --short --branch
```

The Git commands are for a source checkout, not a package installed through a client. Use the actual runtime's MCP initialization result and list of tools to identify its version. A cached client catalog or an unversioned package command is not a substitute for that evidence.

For a source build, run `npm run build` and confirm `dist/index.js` exists before pointing the client to it. Do not mix output from another branch. If you use the optional safe activation launcher, consult [activation and release](../activation-and-release.md): it may deliberately start the last verified revision when the newest revision cannot be qualified. That fallback is a safety feature, not proof the newest source is running.

## A public request fails

A rejected private target, custom port, unsafe redirect or non-HTTPS live target indicates a guarded network boundary. Do not disable the boundary to make a test green. Supplied HTTP observations can often answer the same diagnostic question without making a live connection.

A 403 may reflect access restrictions. A 429 indicates a request limit. A 5xx indicates a failure on the observed delivery path. None proves the cause of an indexing or traffic problem. When an explicit challenge signal exists, document it and contact the site owner; do not attempt to evade it. Retry only when appropriate, within the authorized diagnostic budget.

The hosted source config defines a general rate limit of 300 requests per 60 seconds and a narrower site-audit rate limit of 10 per 60 seconds. These are configuration values at the referenced source revision, not a service-level guarantee or a promise about platform quotas. Some bounded live diagnostic tools share the site-audit limiter. Respect service responses and avoid retry loops.

If markup reaches the external W3C validator but validation times out, preserve the distinction between incomplete validation and zero findings. For local HTML, an explicitly configured local checker can isolate remote service issues. Auto mode does not promise that remote submission is avoided. A local offline metadata or JSON-LD check can continue to provide narrower evidence without relying on the standards service.

## A result is partial or apparently contradictory

The most common mistake is to compare summaries without comparing coverage. Determine whether the HTML was fetched, whether the standards validator completed, whether the selected page list is identical, and whether some findings were omitted from the preview.

| Result situation | Correct interpretation |
| --- | --- |
| Zero returned preview findings, nonzero total | Output preview was bounded; investigate the total and counts |
| Check failed or unavailable | Unknown outcome, not a clean check |
| Incomplete site sample | Conclusions apply to the observed sample only |
| Different discovery fingerprint | Discovery changed; restart or label the comparisons non-equivalent |
| Static page noindex observed | Declared directive, not independent proof of index state |
| Canonical differs | Declared signal, not Google's selected canonical |
| Suspected orphan not sampled | Candidate lead, not confirmed orphan |
| Validator-policy-blocked browser asset | Diagnostic policy block, not necessarily a broken production asset |
| Empty CrUX result | Field evidence unavailable for the selected scope |

If a report score improved but validator coverage declined, do not report the score change as a confirmed repair. Compare completed checks and comparable page subsets. Keep the original structured results so a reviewer can reproduce the comparison.

## Browser launch, screenshots and file errors

Check the Node version, supported browser platform, pinned browser cache, and the actual error. The initial local browser download can fail because of offline access, disk space or permissions. Set a dedicated permitted cache directory if appropriate; do not change the pinned browser revision or disable Chromium's sandbox as a workaround. Linux sandbox failures may require a properly configured supported runtime, not a global relaxation of the operating system.

For screenshots, confirm the local target exists, that output is authorized inside the configured root, and that viewports and aggregate pixels fit the runtime bounds. Baseline images must have matching filenames and dimensions and be stored separately from new output. A browser navigation or resource failure may result in incomplete evidence; a partial set of captures does not represent every requested viewport.

When a file is denied under the workspace root, verify its real path rather than trusting its displayed path. Do not broaden the root to your whole home directory. For history corruption or link errors, stop writes and preserve the original bytes privately. If the version you need was evicted, report it as unavailable instead of creating a replacement version with a fabricated timestamp.

## VS Code extension diagnostics are not MCP calls

Check whether the extension is installed/enabled in the current editor profile and supports the editor version. Open an HTML file, use **DigestSEO: Review Active HTML**, and inspect the Problems panel. Editing clears stale diagnostics until the next review. For URL-dependent metadata comparisons, set the exact intended page URL via `digestseoWebValidator.pageUrl`; without it, those comparisons are skipped.

The editor does not crawl a workspace, run a standards-service check, or send content to the MCP server. Source templates can differ from delivered HTML. A Problems-panel finding is a lead to inspect, not proof of a production SEO problem. For extension developers, the [extension README](../../extensions/vscode/README.md) documents source tests, VSIX creation and disposable host verification.

## Prepare a useful bug report

Include the actual version, transport, tool name, sanitized input, expected result, observed result and a reproducible fixture. Specify whether the failure occurs offline or only with an authorized live request. Keep relevant stderr or a redacted diagnostic receipt. Do not share full environment dumps, account credentials, private markup or customer URLs.

For maintainers, reproduce with a focused test first, then run relevant surface CI. A failing example should become a regression fixture where possible. If the incident is security-sensitive, follow the private [reporting policy](../../SECURITY.md).
