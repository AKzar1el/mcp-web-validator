# Security and data handling

[Handbook index](README.md) · [Getting started](getting-started.md) · [Security policy](../../SECURITY.md)

This page describes operational trust boundaries. It is not a security certification or permission to test a third party. An MCP tool being marked read-only does not imply it makes no network requests or that its input may be disclosed without consent.

## Before invoking a tool

Ask three questions: what data will be read, where will it be sent, and what state might change? Confirm that you have permission to inspect the target and that any external data recipient is acceptable. For sensitive material, prefer a minimal synthetic fixture in a local offline analyzer.

| Operation | Data recipient or effect |
| --- | --- |
| Local supplied-markup metadata/JSON-LD analyzers | Local Node process; no page fetch |
| Local HTML validation in default auto or remote mode | W3C Nu at validator.w3.org; auto can fall back to configured local Nu after eligible transient failures |
| Local HTML validation with explicit local mode | Configured loopback Nu service or on-demand local Java checker; no remote HTML submission |
| Local CSS validation with default W3C mode | External W3C Jigsaw service |
| Local CSS validation with Stylelint mode | Local quality analysis, different from W3C conformance |
| Local or hosted live page/HTTP/link checks | Authorized public target endpoints, subject to runtime network and request bounds |
| Hosted HTML validation and combined page/site audits | Hosted Worker and external Nu at html5.validator.nu for HTML validation |
| Hosted CSS syntax and supplied metadata/schema analyzers | Hosted Worker receives the supplied input; analysis does not fetch the page |
| Local browser operations | Local pinned Chromium; exact script, navigation and resource policy depends on the selected tool |
| Local screenshot capture | PNG output in selected directory; matching filenames may be replaced |
| Local history save/capture | Bounded local JSON archive; oldest entry may be evicted |
| Optional CrUX live lookup | Fixed Google CrUX API endpoint using existing local key; authorized query, not arbitrary page crawling |
| Optional Google crawler-IP evidence | Fixed official Google range-list download; comparison of supplied log observations is local |

The combined local `report.validation` tool can read selected HTML and CSS and make external validation and public link requests. Its `htmlChecker: "local"` option controls the HTML validation path only; it does not make the entire report offline. For genuinely offline analysis, choose the individual supplied-markup or local-only tools instead.

## Local filesystem permissions

The stdio process inherits its launching client's operating-system identity. Unscoped local operation deliberately supports user-selected local paths. Restrict its file boundary by setting `MCP_WEB_VALIDATOR_WORKSPACE_ROOT` to an existing absolute directory in the server process environment. Keep real credentials, browser profiles, system files and unrelated repositories outside that directory.

Workspace scoping resolves paths and rejects escapes, including relevant symbolic-link escapes. It also checks scoped screenshot destinations before creating directories. Scoped screenshots use exclusive temporary siblings and atomic replacement to avoid writing through existing output links. A caller should still control which target/output paths are supplied. Do not give the process elevated OS permissions merely to solve a denied path.

The 1 December source correction in [PR #572](https://github.com/AKzar1el/mcp-web-validator/pull/572) strengthens bounded reads in local audit history, availability history, visual comparisons and the standalone SiteOne report reader. It checks the opened regular file, file identity, permitted size and relevant link conditions and reads through the same file handle. Tests cover invalid files, links and resource caps. This reduces specific check/use races; it does not turn the workspace boundary into isolation from an actively malicious local process that can concurrently modify the filesystem.

These changes are verified on the merged source revision. Do not assume the published 1.3.58 package contains them; a later authorized release must be verified.

## Local history and screenshot retention

Local history is opt-in. The compact audit archive retains at most ten total versions at `~/.mcp-validator/audit-history.json`, or under the configured workspace root. Each saved source snapshot is limited to 60 KB, and the archive to 660 KB. The availability archive is separate, retains at most ten observations and has a 24 KB file limit. Both use bounded JSON rather than a cloud database.

Use a separate workspace root for independent clients when they may write concurrently. In-process serialization is not a distributed lock across all processes. Do not overwrite an invalid archive to "repair" it automatically: preserve a private backup, identify the schema or link problem, and recover only authorized data. Do not paste raw stored snapshots into public tickets.

Screenshots are local files. They may visually contain sensitive page information even when a structured result is redacted. Keep their output directory out of version control and public artifacts. Pixel comparison emits numeric results rather than new diff images; asset-incomplete or invalid comparisons are inconclusive.

The hosted runtime has no local history API, filesystem screenshot capability or caller-selectable persistent archive. Application-level statelessness is distinct from platform-level operational logging, rate-limit state or client-side conversation history. The checked-in Worker configuration enables operational observability; never infer that every intermediary or external validator has zero retention. Consult the published privacy policy for the deployed service and avoid submitting confidential material.

## Network policy

Live public operations default to HTTPS. The local guarded transport validates public destinations and pins the resolved address for supported network paths; the hosted implementation uses its own public-fetch guards and runtime constraints. Credentialed URLs, forbidden address ranges and unsupported custom ports are rejected in the relevant guarded paths. Redirects are validated, and protected paths reject HTTPS-to-HTTP downgrades even when initial HTTP diagnostics are deliberately enabled.

`MCP_WEB_VALIDATOR_ALLOW_INSECURE_HTTP=1` is an explicit operator opt-in to a diagnostic environment, not a normal setup prerequisite. Leave it unset for regular use. Offline supplied observations may contain HTTP labels without making a network request. Do not use the opt-in to transmit confidential data or relax the protections for unrelated applications.

The SiteOne CLI is exceptional: it launches a separately installed native crawler whose internal transport is not fully controlled by the MCP network policy. Its actual execution requires the explicit HTTP opt-in and an owned public HTTPS origin; dry run is the safer initial action. Its preflight is not a guarantee against crawler-controlled redirects or DNS changes. Read the [reliability engines guide](../reliability-engines-20261123.md) before considering it.

A challenge, forbidden destination, invalid redirect, rate limit or unavailable validator is a reason to stop or narrow the request. Do not configure the service to fetch private endpoints or retry indefinitely. When debugging a link check, remember that displayed URLs can be redacted while actual requests may still use the original supplied URL. Remove secret query parameters before supplying markup.

## Environment configuration reference

| Variable | Purpose and safe scope |
| --- | --- |
| `MCP_WEB_VALIDATOR_WORKSPACE_ROOT` | Absolute local file/output/history scope; dedicated per-client directory |
| `MCP_WEB_VALIDATOR_ALLOW_INSECURE_HTTP` | Explicit diagnostic opt-in, not default |
| `MCP_WEB_VALIDATOR_NU_LOCAL_URL` | User-configured HTTP loopback Nu endpoint; no public host or credentials |
| `MCP_WEB_VALIDATOR_NU_JAVA_PATH` | Configured Java executable for on-demand local Nu checking; see reliability guide |
| `PUPPETEER_CACHE_DIR` | Optional local pinned-browser cache location |
| `MCP_WEB_VALIDATOR_SITEONE_BIN` | Optional locally installed native SiteOne binary, not a shell command |
| `CRUX_API_KEY` | Existing local API credential, required only for explicitly selected live CrUX calls |
| `MCP_WEB_VALIDATOR_UPDATE_POLICY` | Source activation launcher policy, including offline operation |
| `MCP_WEB_VALIDATOR_ACTIVATION_HOME` | Dedicated activation cache, not workspace file scope |
| `MCP_WEB_VALIDATOR_HOSTED_URL` | Explicit hosted smoke target; HTTPS without URL credentials or query |
| `MCP_AUDIT_TARGET_URL` | Explicit authorized live target for interop smoke |
| `MCP_WEB_VALIDATOR_LOCAL_ENTRYPOINT` | Alternate absolute built stdio entrypoint for interop testing |

Configure only variables needed for the selected operation. A local configuration example is not a reason to add the same settings to the public Worker. Keep secrets in the operator's approved local or service secret store. Never copy key values into documentation, client prompts, issue bodies, screenshots or shell transcripts.

## Report and assess security findings

Use private vulnerability reporting as described in [SECURITY.md](../../SECURITY.md). Provide a minimal isolated reproduction, the affected version/surface and the documented boundary crossed. Avoid destructive tests or production denial-of-service checks.

The project's [assurance case](../security-assurance-case.md) documents controls and limitations. A successful CodeQL workflow does not mean every existing alert is closed. Review actual alert state, affected code, dependencies, and release context. A VEX statement about one exact dependency path is not a global suppression of an advisory. A signed package, clean CI run, or OpenSSF badge is not a substitute for threat modeling, permissions review and safe input selection.
