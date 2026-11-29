# Six-month regression-test evidence

Assessment date: 29 November 2026. Scope: 29 May through 29 November 2026, pinned to the verified [main commit](https://github.com/AKzar1el/mcp-web-validator/commit/66834578eb4f1c98c9ba006a4b7c909a09008a9c).

| Measure | Count |
| --- | ---: |
| First-parent commits inspected | 554 |
| Fix-worded changesets, excluding release-related titles | 300 |
| Fix-worded changesets with added test lines | 282 |
| Fix-worded changesets with new assertion lines | 256 |
| All first-parent changesets with test additions | 392 |
| Candidate PRs independently inspected through their file patches | 356 |
| Candidate PRs with added test assertions | 310 |

The strict assertion-addition rate in the fix-worded history is 256/300 (85.33%); the test-addition rate is 282/300 (94%). These are changeset-based measures, not an exact unique-defect census: repeated fixes, multi-defect changes, earlier test-only commits, fixture changes, and release or dependency work can affect the counts. The independent PR patch review and defect-linked examples corroborate a substantial margin above the OpenSSF Silver 50% regression-test threshold.

## Reproduction method

Use the pinned commit above with `git log --first-parent --since-as-filter=2026-05-29T00:00:00Z --format=%H` to inventory the complete first-parent history, including direct commits and merged PRs. For merge messages of the form `Merge pull request #...`, use the first nonempty commit-body line as the title. Match case-insensitive whole-word `fix`, `fixes`, `fixed`, or `fixing`; exclude titles containing `release` or version preparation wording. Inspect first-parent diffs with `git log --first-parent --full-history --diff-merges=first-parent --no-renames -p --unified=0` on the same range and automated-test paths (`test/`, `tests/`, nested test directories, `__tests__/`, `*.test.*`, `*.spec.*`). Count added test lines and the stricter subset of added lines matching `assert` or `expect` followed by a period or opening parenthesis. A test-file touch alone is not treated as new assertion evidence.

Examples with verified defect-linked regressions include [#549](https://github.com/AKzar1el/mcp-web-validator/pull/549), [#548](https://github.com/AKzar1el/mcp-web-validator/pull/548), [#545](https://github.com/AKzar1el/mcp-web-validator/pull/545), [#544](https://github.com/AKzar1el/mcp-web-validator/pull/544), and [#35](https://github.com/AKzar1el/mcp-web-validator/pull/35).
