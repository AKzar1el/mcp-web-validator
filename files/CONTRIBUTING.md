# Contributing

Thank you for improving Web Validator by DigestSEO. Keep changes focused, testable, and explicit about network and filesystem behavior.

## Before you start

- Use Node.js 22.12.0 or newer.
- Search existing issues and pull requests before starting duplicate work.
- Report suspected vulnerabilities privately according to [SECURITY.md](SECURITY.md).
- Never commit credentials, tokens, `.env` files, captured private pages, or user data.

## Developer Certificate of Origin

Every newly proposed commit must carry the author's genuine sign-off under the [Developer Certificate of Origin 1.1](DCO). Read it before contributing. After personally establishing that you have the right to submit the exact changes, use `git commit -s -m "Describe the change"`. The terminal Signed-off-by trailer must match the actual commit author's name and email, and every declared co-author must provide their own matching sign-off. GitHub's web sign-off setting is required as well. Sign-off is a legal contribution assertion, not a cryptographic signature.

AI assistance and automated dependency proposals do not themselves have legal capacity to certify rights. A real contributor must review the proposed changes and personally authorize/sign their contribution; do not auto-add their sign-off, impersonate a contributor, or sign on behalf of another author. Bot proposals without genuine human authorization cannot merge. If an existing unmerged PR has unsigned commits, its actual author may repair their own branch after reviewing the exact changes, or submit a new properly authorized PR. Never rewrite published main or release history. Split PRs larger than 250 commits so every commit can be checked. The trusted base workflow checks metadata only and publishes its result on the exact PR head; it does not run proposed code.

## Small tasks for new contributors

Start with the [good first issue list](https://github.com/AKzar1el/mcp-web-validator/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22). Each scoped task identifies the relevant source or test file, expected behavior, and a local acceptance command. Comment on an issue before beginning to avoid duplicate work. A useful first contribution may be an offline regression test, a reproducible example, or a documentation correction; no production credentials or paid service are needed. Ask for feedback early rather than expanding scope.

If the issue list is empty, choose a bounded investigation from the [documentation review assignments](docs/handbook/documentation-review.md), propose the scope and report actual independent findings. The [handbook](docs/handbook/README.md) connects user tasks to the feature guides, runtime source and tests. Credit genuine authorship and review separately, and identify any AI assistance without fabricating another person's contribution or sign-off.

## Repository structure

- `src/` contains the local npm/stdio MCP server. It can work with user-selected workspace files and create screenshots.
- `chatgpt-plugin/` contains the independently deployed, public Streamable HTTP app. It must not gain local-file or screenshot access.
- `registry/` contains Official MCP Registry metadata.

Keep the two MCP surfaces separate. A tool, schema, or disclosure change on one surface does not automatically apply to the other.

## Set up the local server

```bash
git clone https://github.com/AKzar1el/mcp-web-validator.git
cd mcp-web-validator
npm ci
npm run check
npm test
npm run build
```

Before submitting a package-related change, also inspect the package contents:

```bash
npm pack --dry-run
```

## Set up the hosted Worker

```bash
cd chatgpt-plugin
npm ci
npm run check
npm test
npm run deploy:dry-run
```

Do not deploy from a contribution branch. A maintainer is responsible for production deployment and marketplace metadata updates.

## Development expectations

### Dependency selection and tracking

Prefer existing shared implementation and the platform standard library over additional dependencies. Before adding or changing a dependency, establish the need, upstream maintenance and release activity, license compatibility, supported Node versions, security advisories, transitive footprint, and any install scripts or native binaries. Obtain npm packages through the HTTPS npm registry using npm, commit the exact resolved versions and integrity hashes in the appropriate lockfile (root, `chatgpt-plugin/`, or `extensions/vscode/`), and use `npm ci` for reproducible installs. Keep build-only packages in development dependencies. Review Dependabot alerts and update PRs, inspect lockfile differences, run the affected tests and audit production dependencies before acceptance. A major-version override outside the upstream dependency range needs explicit compatibility evidence; do not merely suppress alerts. GitHub Actions are pinned by full commit SHA and updated through reviewed PRs. Document separately downloaded build tools and their version in the relevant workflow; check authenticated upstream checksums where available.


- Validate tool inputs at runtime, not only in TypeScript types or advertised JSON Schema.
- Keep `inputSchema`, `outputSchema`, `structuredContent`, tool descriptions, annotations, and implementation behavior consistent.
- Add or update tests for success, invalid input, upstream failure, timeout, and boundary cases.
- Treat URLs as hostile input. Preserve public-address checks, redirect restrictions, request limits, timeouts, and concurrency limits.
- Keep stdio protocol output on stdout and send diagnostic logging to stderr.
- Do not log raw HTML, CSS, credentials, personal data, or complete tool payloads.
- Update README and submission disclosures whenever data recipients, retention, tool behavior, or permissions change.
- Use clear, non-promotional tool names and descriptions. Tool names are public API contracts and should not change without a migration reason.

## Coding standard

Use the repository's JS/TypeScript conventions: block-scoped `const`/`let` instead of `var`, strict equality (`===`/`!==`) except deliberate `== null` or `!= null` checks, and no committed `debugger` statements. Keep TypeScript strict mode enabled and use explicit input validation at trust boundaries. Follow the [TypeScript handbook](https://www.typescriptlang.org/docs/handbook/variable-declarations.html) for variable declarations and the existing source conventions for naming and layout. These conventions are required for contributed source, tests and scripts. Run `node scripts/check-coding-style.mjs`; CI runs the same AST-based check and its fixture self-test using the locked open-source Oxc JavaScript/TypeScript parser. Formatting preferences not encoded in this check are reviewed in pull requests.

Keep the per-file copyright and SPDX MIT notice at the top of first-party source files (immediately after a shebang, where present). Preserve upstream copyright and licenses in separately licensed generated or third-party files; do not relabel them. Run `node scripts/check-source-headers.mjs` on the staged source inventory. Strict JSON metadata and lockfiles retain the repository license or their own package metadata instead of invalid JSON comments.

## Pull requests

In the pull request description:

1. Explain the user-visible behavior and why it is needed.
2. Identify whether the local server, hosted app, or both are affected.
3. Describe network, filesystem, privacy, and compatibility implications.
4. List the commands you ran and their results.
5. Include real screenshots only when the UI changed.

Keep unrelated refactors out of the same pull request. Use a concise conventional commit-style title such as `fix: block private link targets` or `docs: clarify hosted data flow`.

## Code review requirements

Review the exact proposed commit through its pull request before accepting changes. The active main ruleset requires one eligible non-author approval and approval of the most recent push by someone other than its pusher. Stale approvals are dismissed, unresolved review threads block merging, required CI must be current with main, and there are no bypass actors. Automated tests, bots, and AI review are useful supporting checks but do not count as independent human review. The owner attested on 29 November 2026 that the project satisfies the OpenSSF Gold historical non-author human review criterion; underlying review records have not been independently audited here. Maintain dated review records. Do not merge when an eligible reviewer is unavailable.

Reviewers must check that the change is necessary and scoped, its implementation and public interfaces are correct, expected failures and trust boundaries are handled, dependencies and licensing are appropriate, and new behavior or fixed defects have meaningful regression tests. Check for sensitive data exposure, unsafe network/file access, input validation, timeout/resource limits, backwards compatibility, and documentation accuracy. For security-sensitive changes inspect the [security assurance case](docs/security-assurance-case.md) and relevant threat boundaries. Record concrete findings on the PR; request changes if a correctness, security, or compatibility issue remains. Approval requires the relevant tests and required CI checks on the reviewed head, no unresolved blocking findings, and a clear rationale that the change is worthwhile. Re-review material changes to the head; release sign-off and deployment are separate decisions. See [release requirements](docs/activation-and-release.md).

Maintainers who can change the central repository or view private reports must keep GitHub 2FA enabled; use passkeys/security keys or authenticator-app TOTP rather than SMS-only authentication. Keep access scoped to the relevant role. Never disclose second-factor or recovery material in review comments.

By contributing, you agree that your contribution is licensed under the repository's [MIT License](LICENSE).
