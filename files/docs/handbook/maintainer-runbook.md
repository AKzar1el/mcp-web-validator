# Maintainer runbook

[Handbook index](README.md) · [Documentation review](documentation-review.md) · [Contribution policy](../../CONTRIBUTING.md)

This runbook connects the source, test, review and distribution procedures. It deliberately separates development work from production release authorization. No contributor needs production credentials to make or independently review documentation, tests, or ordinary source changes.

## 1. Establish an exact working baseline

Start with a clean clone or dedicated worktree of the canonical repository. Record the base commit and check the working tree for unrelated changes. Do not reset another contributor's branch, remove active worker workspaces, or edit the contents of an activation cache.

```sh
git fetch origin
git switch main
git pull --ff-only origin main
git status --short --branch
git rev-parse HEAD
git switch -c docs/my-documentation-improvement
```

These commands assume your checkout is already clean and tracks the intended repository. If it is not, preserve your work and use a separate clone or worktree. Choose a narrowly scoped branch name. If working in a fork, use the canonical repository as a separate upstream remote; do not overwrite the fork's origin.

Node, npm and the checked-in lockfiles define the dependency baseline. Run locked installation commands rather than opportunistically upgrading dependencies while investigating a documentation problem. Keep the optional browser download distinct from dependency installation. CI uses its own qualified browser installation and smoke-test process.

## 2. Know which surface owns a behavior

| Surface | Principal sources | Verification |
| --- | --- | --- |
| Local MCP | [src/index.ts](../../src/index.ts), [network.ts](../../src/network.ts), [module map](../architecture/seo-modules.md) | Node tests, real stdio client, package smoke, Windows/Linux browser checks |
| Hosted MCP | [worker.ts](../../chatgpt-plugin/src/worker.ts), [network.ts](../../chatgpt-plugin/src/network.ts), [site-audit.ts](../../chatgpt-plugin/src/site-audit.ts) | Worker TypeScript check, Vitest, Wrangler dry run, separately authorized hosted smoke |
| Local editor | [extension.cjs](../../extensions/vscode/src/extension.cjs), [review.ts](../../extensions/vscode/src/review.ts) | Editor tests, bundled VSIX, disposable installed-host check |
| Shared analysis | [SEO module ownership](../architecture/seo-modules.md) | Pure analyzer fixtures, paired surface tests where behavior is shared |
| CLI and activation | [scripts](../../scripts), [activation guide](../activation-and-release.md), [optional engines](../reliability-engines-20261123.md) | Targeted CLI/activation tests and offline dry run |
| Releases and metadata | [workflows](../../.github/workflows), [registry](../../registry/README.md), [signing](../release-signing.md) | Manifest consistency, locked publisher qualification, exact artifact verification |

Do not copy an analyzer into the hosted implementation without checking whether a shared source module already provides it. Conversely, do not move a local filesystem, browser or process-launch dependency into the Worker merely to eliminate apparent duplication. Source ownership must preserve platform capabilities and the local/hosted boundary.

When adding a tool or changing an argument, inspect its registration, schema, annotations, output bounds, presentation mapping and tests. Update the appropriate source and hosted catalogs, the public documentation, and smoke-test expectations. A name appearing in README is not registration evidence.

## 3. Reproduce the smallest failure

Use a synthetic input that fails for the same reason as the reported issue. Keep target URLs, markup, credentials, cookies and local customer paths out of fixtures. A focused negative test is especially important when changing a network, filesystem, parser, resource-limit or authorization boundary.

For local source work, install the locked dependencies and run the complete local gate:

```sh
npm ci
npm run check
```

For focused tests after a TypeScript change, build first and select the test that covers the affected boundary. For example, the bounded-reader and screenshot-regression tests are separate from the standard metadata analyzers:

```sh
npm run build
node --test test/bounded-file.test.js test/optional-screenshot-runtime.test.js
```

Use these commands from the repository root. Read the actual test names and skip reasons. A process exit code of zero with skipped tests is not proof the skipped environment was exercised. The source-header and coding-style gates are also part of the repository's quality policy:

```sh
node scripts/check-source-headers.mjs
node scripts/check-coding-style.mjs
npm run check:manifests
git diff --check
```

For hosted source changes:

```sh
cd chatgpt-plugin
npm ci
npm run check
npm test
npm run deploy:dry-run
```

The dry run verifies a local build; it does not deploy. Do not substitute `npm run deploy` in a contributor's acceptance instructions. Use separate dependencies for the root and Worker package. See the [editor development instructions](../../extensions/vscode/README.md) for VSIX tests, and [the CI workflow](../../.github/workflows/ci.yml) for the actual platform and package smoke steps.

For documentation-only changes, check local links, exact registered tool names, example syntax, version requirements and the execution of representative examples. Run relevant focused tests where claims are affected. Explain any unrun live, browser or publication checks.

## 4. Review the exact candidate

Use a normal pull request with the correct base. Inspect the complete diff rather than just the last commit. Document the source commit, changed behavior, test results, affected surfaces, input/output implications and any unresolved risk. Keep changes to security-sensitive paths private until appropriate disclosure is authorized.

Every commit requires the actual contributor's genuine DCO 1.1 sign-off. See [DCO](../../DCO) and [contribution requirements](../../CONTRIBUTING.md#developer-certificate-of-origin). The person certifying the contribution must have reviewed it and established their right to submit it. Do not attach someone else's sign-off, manufacture a co-author, impersonate a reviewer or rewrite published history.

The main ruleset requires an eligible independent human approval and approval of the latest push by someone other than that push's author. A reviewer's decision should identify the exact head, relevant files or behavior, reproduced evidence and any requested correction. GitHub may invalidate approvals when new changes are pushed. Re-review material changes; do not treat a viewed-files marker, automated comment, or successful CI as independent human approval.

Check all mandatory CI and security results on the actual candidate, not just the previous green commit. Review new and existing security findings separately. An analysis job can succeed while the aggregate code-scanning gate blocks new findings. Do not dismiss an alert merely to reach a green dashboard. If a credible risk remains, leave the change open or request changes.

The owner controls invitations and permissions according to [GOVERNANCE.md](../../GOVERNANCE.md). An independent reviewer should use their own account and appropriate secure 2FA; grant only the required repository access after reviewing their scope. No documentation task requires admin permissions, signing keys, deployment secrets, or npm publishing access.

## 5. Separate merge, package and deployment state

The following states require different evidence:

| State | Evidence to retain |
| --- | --- |
| Merged source | Exact main commit, merged PR, completed review and CI |
| Qualified local package | Exact built revision, tarball file inventory and smoke result |
| Published npm package | Actual registry version, downloaded artifact, integrity/provenance checks |
| Registry listing | Published MCP Registry metadata matching npm version |
| Hosted service | Actual deployed Worker identity and read-only endpoint canary |
| Editor distribution | Exact packaged VSIX and installed-host evidence; marketplace status separately |
| OpenAI app update | Separate authorized platform submission and resulting approval/state |

A merge alone does not publish an npm version or deploy a Worker. A release tag matching the version is a consequential action: the [npm workflow](../../.github/workflows/publish-npm.yml) qualifies the tagged source and can publish. Never push a tag as an ordinary documentation test.

Use `npm pack --dry-run --ignore-scripts` to inspect the package file inventory without running release scripts. This is not a full package qualification. Follow [activation and release](../activation-and-release.md) for version synchronization, and [release signing](../release-signing.md) for artifact manifests, SBOMs and detached signatures.

The current source separates npm qualification, locked publisher preparation and credentialed publication. The release workflow binds the qualified artifact and independently prepared publisher to the tagged source and recorded digests before obtaining a scoped OIDC token. The live trusted-publishing path must be verified on an actual separately authorized release; a synthetic local test or dry run cannot establish live registry and provenance success.

For post-release verification, obtain the actual distributed package rather than reusing the checkout's dist directory. Compare artifact identity, run installation smoke tests in a disposable location, and record any difference. Verify hosted deployment separately with the documented read-only smoke. Do not claim marketplace or app approval from a successful build.

## 6. Maintain evidence and recover conservatively

Record the evidence at the commit or artifact version it describes. Historical coverage, reproducibility hashes and security checkpoints are useful records, but they are not current measurements after production source changes. Re-run the scoped evidence workflow where required, and retain actual results rather than copying old percentages.

For a bad source change, use a reviewed revert or follow-up PR. Do not rewrite published main or release history. For a failed deployment or release, follow that distribution channel's own recovery process and verify the restored artifact or endpoint. Preserve working user data and do not clear shared caches or worker worktrees without establishing ownership.

Keep the [OSPS Baseline evidence register](../osps-baseline-evidence.md) and [Gold readiness register](../openssf-gold-readiness.md) factual. Record actual human contribution, review, and access evidence; keep private identity/security records private. A badge should reflect the current official assessment, not an aspiration, a locally edited graphic, or an unsupported historical claim.
