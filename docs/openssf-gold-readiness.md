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
| Local server plus optional CLI | 21,004/23,158 (90.69%) | 6,904/7,907 (87.31%) |
| Hosted Worker, first-party executable files | 2,996/3,274 (91.51%) | 2,626/3,129 (83.92%) |
| Editor, authored entry points | 138/147 (93.88%) | 57/63 (90.48%) |

The [subsequent evidence run](https://github.com/AKzar1el/mcp-web-validator/actions/runs/46283097308) verified the eight additional behavioral tests in [PR #559](https://github.com/AKzar1el/mcp-web-validator/pull/559). All three first-party surfaces now exceed both Gold coverage thresholds. The local inventory includes the optional CLI; 13 pure shared re-export adapters in the hosted surface are accounted for by their separately measured local implementations. Copyright/license-only comments may change a line-oriented coverage denominator and must not be represented as new tested behavior. Keep the scope validator and full inventories in future measurements.

## Contributor and review requirements

The [contribution process](../CONTRIBUTING.md) documents acceptance requirements, review standards and [small tasks](https://github.com/AKzar1el/mcp-web-validator/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22). The earlier [CLI test issue](https://github.com/AKzar1el/mcp-web-validator/issues/555) and [release review issue](https://github.com/AKzar1el/mcp-web-validator/issues/460) are closed. Use the [documentation review assignments](handbook/documentation-review.md) or an independently proposed, useful project task rather than reopening completed work for badge credit.

At the 29 November 2026 inventory, GitHub attributed 832 commits to the primary maintainer, 25 to Dependabot, and one to a separate external contributor. One documentation commit does not establish a second significant unassociated contributor. Multiple agents, bots, alternate author names, and recovery access alone do not establish independent human contributors, operational expertise, or human code review. Invite genuine external contributors to take real work. Do not create fake contributions, retrospective self-approvals, or grant broad access for a badge.

At the 1 December authenticated inventory, GitHub attributed 849 commits to the owner, 25 to Dependabot, and one to the external documentation contributor. The previously credited [filesystem-boundary report](https://github.com/AKzar1el/mcp-web-validator/issues/390) is also part of the project's external feedback history; the available evidence does not establish another significant unassociated contributor. The public assessment was Silver at 100%, Gold at 91%, and the significant unassociated contributor criterion remained unmet. Review actual contribution scope and independence rather than counting account names. No new badge is claimed by this documentation refresh.

On 29 November 2026 the project owner subsequently confirmed satisfaction of the Gold bus-factor, non-author human code-review and human security-review requirements. The [governance attestation](../GOVERNANCE.md#continuity), [review policy](../CONTRIBUTING.md#code-review-requirements), [security assurance case](security-assurance-case.md) and [quality review](five-phase-software-quality-validation-20261122.md) document the associated scope and controls. This is owner-attested self-assessment, not independent verification of private review records or personnel arrangements. The security review criterion covers security requirements and security boundaries within the preceding five years. The owner should retain the underlying records, exact review dates, scope and reviewer identities privately. Automated analysis does not replace human review. The separate significant unassociated contributor criterion is not established by these confirmations.

## Remaining engineering work

- Maintain the CI source-notice checks and preserve upstream generated-file licenses.
- Maintain scoped statement and branch coverage above the Gold thresholds on current source.
- Retain reproducible output hashes from independent clean builds of the same source when the build inputs or production code change.
- Maintain secure-by-default network behavior established in [PR #561](https://github.com/AKzar1el/mcp-web-validator/pull/561) and [release v1.3.58](https://github.com/AKzar1el/mcp-web-validator/releases/tag/v1.3.58): live external HTTP requires explicit operator opt-in, guarded HTTPS downgrades are blocked, and offline HTTP observations remain supported. The release and deployed hosted endpoint were verified on 29 November 2026. Retain these transport regressions when changing network paths.
- Retain secure 2FA and verify it when maintainer access changes.
- Obtain and retain evidence of a second significant unassociated contributor, and retain the owner-attested continuity and human review records. No new release or deployment is needed solely for the badge.
