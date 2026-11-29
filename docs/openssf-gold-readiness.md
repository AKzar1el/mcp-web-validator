# OpenSSF Gold readiness

Gold is the next target after [Silver](https://www.bestpractices.dev/en/projects/17270/silver). The [official Gold criteria](https://www.bestpractices.dev/en/criteria/2) require all mandatory criteria; this document is an evidence and work register, not a claim that Gold has been earned.

## Technical baseline

The [successful quality evidence run](https://github.com/AKzar1el/mcp-web-validator/actions/runs/46226539890) on 29 November 2026 measured the local server and shipped optional CLI, the hosted Worker, and the editor. It compared two clean compiled outputs for each component using locked dependencies and pinned Node versions; all deployable outputs compared byte-identical. The public [evidence workflow](../.github/workflows/silver-evidence.yml) specifies the build commands and environments (local Node 22.12.0 / Ubuntu 24.04; Worker Node 22.18.0 / Ubuntu; editor Node 22.22.2 / Ubuntu).

Independent clean-run reproducibility was subsequently verified in [PR evidence run](https://github.com/AKzar1el/mcp-web-validator/actions/runs/46282473428) and [main evidence run](https://github.com/AKzar1el/mcp-web-validator/actions/runs/46282710929), both successful. The PR head `f541b76e01e1fa927c021c0d60af0efd6fe99405` and merged main `4028b9f072d8fac675f937bdf06aae06ace7ac8c` have identical Git source trees. Each workflow run built each surface twice on fresh runners, compared the full deployable output byte-for-byte, and emitted a SHA-256 digest of the sorted relative-path/file-checksum inventory. All three tree digests matched across the independent runs:

| Surface | Reproducible build tree SHA-256 |
| --- | --- |
| Local | `56b623e57dccedec49855cf8f48cd73765c0fa7e58a1231a5322cf56e79db57a` |
| Worker | `918095482c73c2f2fd4348f55170f466a06b58afa9745a845ca7f697d0dc4753` |
| Editor | `d5a7c70b1c755ba716658f155648b5a3af250a217af46b85a51d1d23469be30e` |

This evidence covers the compiled deployable outputs in the declared environments, including source maps, not arbitrary cross-platform builds or independent reconstruction of every previously published archive. The Worker dry-run instruction README is excluded because it is not a deployment artifact; all actual output files are included.

| Surface | Statement coverage | Branch coverage |
| --- | ---: | ---: |
| Local server plus optional CLI | 20,598/23,022 (89.47%) | 6,776/7,764 (87.27%) |
| Hosted Worker, first-party executable files | 2,942/3,274 (89.86%) | 2,559/3,129 (81.78%) |
| Editor, authored entry points | 134/143 (93.71%) | 57/63 (90.48%, subsequent scoped run) |

The local optional CLI alone was 63/191 statements. The editor's raw bundled report includes third-party code and cannot establish its first-party branch percentage, so the later run uses a first-party scope validator. All three surfaces now have verified branch coverage above 80%; the 90% statement requirement still needs behavioral test evidence. Copyright/license-only comments may change a line-oriented coverage denominator and must not be represented as new tested behavior. Use the scope validator to verify every authored executable file and disclose any pure re-export adapter rather than silently excluding it.

## Contributor and review requirements

The [contribution process](../CONTRIBUTING.md) documents acceptance requirements, review standards and [small tasks](https://github.com/AKzar1el/mcp-web-validator/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22). The initial [CLI test issue](https://github.com/AKzar1el/mcp-web-validator/issues/555) is open to new contributors. A separate [release review issue](https://github.com/AKzar1el/mcp-web-validator/issues/460) requests independent review.

At the 29 November 2026 inventory, GitHub attributed 832 commits to the primary maintainer, 25 to Dependabot, and one to a separate external contributor. One documentation commit does not establish significant contribution or a bus factor of two. Multiple agents, bots, alternate author names, and recovery access do not establish independent human contributors, operational expertise, or human code review. Invite a genuine external contributor to take real work, onboard a second knowledgeable maintainer, and track the actual proportion of modifications reviewed by non-authors before release. Do not create fake contributions, retrospective self-approvals, or grant broad access for a badge.

The [security assurance case](security-assurance-case.md) and [quality review](five-phase-software-quality-validation-20261122.md) provide a starting point for a human security review of requirements, architecture and trust boundaries. The documented test/analysis results do not substitute for the human security review required by Gold.

## Remaining engineering work

- Verify all source notices in CI and preserve upstream generated-file licenses.
- Measure scoped statement and branch coverage on current source; add tests for real gaps and establish the actual Gold thresholds.
- Retain reproducible output hashes from independent clean builds of the same source when the build inputs or production code change.
- Review secure-by-default network behavior. This diagnostic product intentionally supports HTTP targets; verify whether explicit insecure-target configuration is enforced across the local, hosted, redirect and auxiliary network paths before changing the criterion. Do not silently remove the HTTP diagnostic capability or claim it is disabled by default when it is not.
- Confirm the actual 2FA methods used by maintainers without disclosing authentication or recovery material.
- Obtain and retain the genuine human contribution, continuity and review evidence described above. No new release or deployment is needed solely for the badge.
