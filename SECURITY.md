# Security policy

## Supported versions

Security fixes are applied to the current npm release of `mcp-web-validator` and the currently deployed hosted endpoint at `https://web-validator-mcp.digestseo.com/mcp`. Older npm versions are not supported; upgrade to the latest published version before reporting a problem that may already be fixed.

### Release support and end of security support

The supported local, desktop-bundle and hosted surfaces receive security fixes for the current supported release only. Support starts at publication and ends when a newer stable release supersedes it, with no guaranteed fixed calendar duration or long-term maintenance branch. For the 29 November 2026 release, v1.3.58 is current; v1.3.57 and earlier have reached end of security support. The hosted service is supported at its current deployed revision. The editor source/build is maintained at main; do not infer marketplace availability from CI artifacts. If a distribution is retired or support scope changes, update this policy and the corresponding release notes with the date and replacement, if any. Report vulnerabilities in unsupported versions if they also affect the current version; upgrade before relying on a fix.

### Security gates and remediation thresholds

Before accepting a change or releasing software, review dependency changes for known vulnerabilities, malicious packages and license compatibility. The dependency-review check rejects newly introduced moderate-or-higher advisories in runtime, development and unknown scopes and licenses outside its documented allowed list; unknown license results require explicit review. Socket's project report and locked production npm audits complement dependency review. Production high/critical audit findings block builds and release qualification. Investigate every identified malicious dependency, regardless of severity; do not accept one that is confirmed malicious. A scoped non-exploitable finding requires a dated VEX statement or equivalent evidence, reviewed against exact version and usage, and reconsidered when inputs change. No blanket suppression or hiding alerts. Reassess outstanding findings before release; defer release rather than ship a policy violation.

CodeQL analyzes JavaScript/TypeScript and workflow code. Block newly introduced high/critical security alerts and non-security errors before merging; triage all lower-severity findings and require remediation before release if they are exploitable in supported paths. Dismissals require evidence and scope; failed or missing scans must not be treated as clean. Review and retain the actual results on the release commit. See the [security assurance case](docs/security-assurance-case.md) and [Baseline evidence register](docs/osps-baseline-evidence.md).

### Project credential policy

Prefer short-lived scoped OIDC for npm, MCP Registry and Scorecard publication. CI uses GitHub-hosted runners, job-scoped minimum permissions, and no persistent checkout credentials. Store necessary private material only in the designated owner-controlled credential store or restricted service secret manager, never in tracked files, logs, issue bodies, browser URLs or build artifacts. The release signing key is dedicated, encrypted locally with owner-only access, and not available to CI or distribution services. Do not reuse account credentials as signing keys. Limit access to the current [sensitive-resource roster](GOVERNANCE.md#sensitive-resource-access-roster); use secure 2FA. Review access and credential scope on role/service changes and at least quarterly. Rotate/revoke immediately upon suspected exposure or departure, and follow provider expiry schedules for scoped credentials. Document public signing-key rotation and revoke obsolete credentials without publishing recovery material. Recovery requires the authorized private arrangement and a separately encrypted recovery copy; no portable recovery drill is claimed. If a credential is exposed, revoke it, assess affected systems and logs, replace it with least privilege, and coordinate disclosure when appropriate.

## Report a vulnerability privately

Do not open a public GitHub issue for a suspected vulnerability.

Use [GitHub private vulnerability reporting](https://github.com/AKzar1el/mcp-web-validator/security/advisories/new). If that form is unavailable, email `tomi.seregi99@gmail.com` with the subject `Security report: mcp-web-validator`. Do not include secrets or unrelated personal data.

Include, where possible:

- the affected surface (local npm server, hosted Worker, website, or packaging metadata);
- the affected version, commit, endpoint, and tool name;
- reproducible steps or a minimal proof of concept;
- the expected and observed impact;
- any suggested mitigation; and
- whether the issue has been disclosed elsewhere.

Please avoid accessing data that is not yours, disrupting the public service, or including credentials or personal data in the report. We aim to acknowledge complete reports within three business days and will coordinate remediation and disclosure with the reporter.

## Security boundaries

The local stdio server runs with the permissions of the MCP client that launches it. Its documented features can read user-selected files, make outbound validation and link-check requests, open local files or public URLs in a headless browser, and write screenshot files. Users should review every sensitive tool call and run MCP clients with least privilege.

The hosted app cannot access local files. It can process raw HTML or CSS supplied by the user, fetch one authorized public HTML webpage for a focused audit, and perform a bounded sitemap-first same-origin public-site audit. That audit first fetches the seed page to lock the final public origin, then may retrieve `robots.txt`, eligible same-origin XML sitemap documents, and up to eight eligible same-origin public HTML pages per request. It rejects private or reserved addresses, credentialed URLs, custom ports, external sitemap entries, subdomains, and cross-origin redirects for the site audit. It does not authenticate, execute webpage JavaScript, recursively follow arbitrary HTML links, fetch arbitrary linked assets or stylesheets, or perform site-wide broken-link crawling. Supplied or fetched HTML validation payloads may be sent to the external [Nu HTML Checker](https://html5.validator.nu/); focused authorized broken-link checks may contact eligible public link URLs. See the [privacy policy](https://digestseo.com/privacy/) for data-handling details.

The following are normally outside this project's vulnerability scope unless they expose a project-specific weakness:

- availability or behavior of third-party validation services;
- social-engineering reports without a technical vulnerability;
- automated scanner output without a reproducible impact; and
- denial-of-service testing against the production endpoint without prior written permission.

## Vulnerability handling process

1. Report suspected vulnerabilities privately using the channels above. Do not include secrets, private data, or live exploit traffic.
2. The maintainer acknowledges the report, records the affected version and surface, and establishes whether the behavior crosses a documented trust boundary. Reproduce using authorized, isolated fixtures where feasible; do not require public exploit demonstrations.
3. Prioritize confirmed findings by severity, exposure, and available mitigations. Coordinate a focused fix and regression test, run the relevant CI and static-analysis checks, and verify the actual outcome before closing the report.
4. Keep the reporter informed, coordinate disclosure and release when appropriate, and document affected and fixed versions. Credit the reporter with their consent; respect requests for anonymity. Do not treat a merged source fix as a published release until the distribution channel is verified.
5. Reopen or privately investigate any credible report of an incomplete fix or bypass. Keep records of non-exploitable findings and their reasoning rather than concealing or suppressing them.

See the [security assurance case](docs/security-assurance-case.md) for the project's intended protections, evidence, and limitations.
