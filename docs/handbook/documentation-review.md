# Documentation review and maintenance

[Handbook index](README.md) · [Maintainer runbook](maintainer-runbook.md) · [Contribution policy](../../CONTRIBUTING.md)

This is the working guide for a genuine documentation contribution. It identifies reviewable problems, how to verify each proposed correction, and how to leave useful evidence for a maintainer. The objective is accurate, usable documentation rather than an arbitrary number of lines or pages.

## Review inventory and findings

At source commit `fec4ff4ff2ce7600d7cd16aa34576fa91e1cf442` on 1 December 2026, the tracked inventory contained 337 files, including 65 Markdown files, across the local server, hosted Worker, editor, installation manifests, workflows, scripts, examples and security evidence. A static scan of ordinary inline relative Markdown link destinations found 82 references and no missing target paths. This was not a comprehensive check of anchors, generated documentation, external sites, or all possible Markdown syntax.

Comparing the tool registrations in the two entrypoints against their README sections found all 39 local tool names, but six of the 27 hosted registrations were omitted from the hosted table: delivery, availability, crawler access, redirect chains, sitemap inventory and link graph. These are implemented source capabilities, not proposed new features. Check the actual deployed catalog separately.

Additional cross-checks identified outdated descriptions of the optional local HTML/CSS modes, closed contributor-task references in the Gold register, a historically dated assurance case and review exception history that needed an explicit current checkpoint. The README is already extensive, and individual feature guides cover detailed algorithms and schema limits. The missing layer was a task-oriented path from installation through evidence interpretation, security, troubleshooting and maintenance. This handbook addresses that navigation gap without replacing the feature guides.

## Independent review assignments

A contributor can take one or more of these genuine assignments and report their own findings. These are proposed tasks, not claims that someone has already completed them.

| Assignment | What to verify | Useful contribution |
| --- | --- | --- |
| Local quick start | Fresh supported Node setup, exact stdio initialization, supplied-markup calls and error handling | Correct platform-specific installation steps, test receipt, reproducible fixture |
| Tool map | Compare all local and hosted registrations and current schemas; inspect misleading one-to-one mappings | Missing/incorrect mappings, mode restrictions, source links |
| Public audit workflow | Inspect bounded discovery, continuation and coverage behavior in the source/test fixtures | Clarify when a sample can or cannot support a comparison |
| Privacy and permissions | Trace local/remote data recipients, optional checker selection and output/state boundaries | Correct inaccurate consent, storage or network claims; keep sensitive details private |
| Browser/editor behavior | Test an authorized synthetic fixture, verify screenshot and editor failure interpretations | Reproducible browser/editor instructions, useful negative examples |
| Release and onboarding | Read the exact workflows and review policy; test safe local qualification commands | Correct version/distribution steps and review checklist; no publication credentials |
| Feature-guide navigation | Compare guide links and status language against current implementation and test files | Remove dead references, preserve historical records, add useful cross-links |

Pick a bounded assignment that matches your own experience. First record the source revision and expected result, then execute or inspect it independently. Do not simply copy this draft into another account. Make your own substantive corrections and additions, record what you actually tested and distinguish personal findings from AI-assisted drafting. If you only perform a review, receive credit as a reviewer rather than claiming authorship of the entire document.

## Reproduce the documentation audit

Run the following from the repository root to inventory Markdown files and locate registrations without executing the MCP:

```sh
git ls-files '*.md' '*.mdx'
git grep -n 'server.registerTool(' -- src/index.ts
git grep -n 'registerAppTool(' -- chatgpt-plugin/src/worker.ts
git diff --check
```

Inspect the lines following each registration for the actual name and schema. Compare the corresponding documentation tables, smoke-test expected catalog and module guide. Check relative destinations against the actual tracked paths with case-sensitive spelling: Windows can conceal a link-casing defect that breaks on a Linux host or GitHub. Inspect heading anchors, reference-style links and external links separately. Do not infer publication or deployment availability from source links alone.

Test JSON argument examples as JSON, not pseudocode. For examples intentionally containing placeholders, label what must be substituted. Prefer synthetic content for a reproducible offline request. Confirm the runtime accepts the input and that the observed result matches the documented interpretation; a successful parse is not a comprehensive behavioral test.

When updating a feature guide, record the source and relevant tests rather than copying a remembered output limit. A trustworthy guide describes the feature's purpose, exact runtime and input, request/filesystem effects, evidence limitations, a useful example, and the verification path. Keep historical dates and commit hashes on old evidence reports. Add a new checkpoint when behavior changes instead of rewriting history to appear continuously compliant.

## Submit reviewable changes

Use your own GitHub account and fork, or a separately authorized contributor branch. Keep each PR coherent and readable. The independent contributor should review and own the exact content they contribute, make any corrections required for accuracy, and provide their own DCO certification in accordance with the project policy. Clearly disclose AI assistance where it was used; do not misrepresent who performed the work or the validation.

An example branch workflow is provided in the [maintainer runbook](maintainer-runbook.md). Include in the PR body:

- source revision and affected guides;
- concrete inaccuracies or usability gaps corrected;
- examples or evidence reproduced independently;
- checks run, with actual results and explicit untested areas;
- any remaining question, privacy or security limitation.

Reviewers can use GitHub's Files changed and Review changes interface. Approve only changes they actually reviewed; request corrections when evidence is inadequate. If the contributor authored the PR, a separate eligible person must review it under the active ruleset. An approval from the author, an alternate owner-controlled account, or an automated agent is not an independent human review.

## Maintain the documentation over time

For a tool contract change, update the affected guide and runtime catalog in the same PR. For a release, update version references and distinguish actual distribution evidence from current source. For a permission change, refresh the public access roster at the appropriate level without publishing private details. For an advisory or security fix, update the evidence register with exact versions and current state, not just a successful workflow link.

The OpenSSF assessments are separate from documentation size. Genuine significant contributions may include substantial documentation, but simply publishing a prepared draft under a different name does not establish an independent contributor. A future review that genuinely satisfies current policy does not prove that earlier exceptions had independent approval. Keep the public assessment synchronized with supported facts and retain any underlying private evidence legitimately required by the criteria.
