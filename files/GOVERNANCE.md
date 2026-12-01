# Project governance

Web Validator by DigestSEO is an owner-led open-source project maintained in [AKzar1el/mcp-web-validator](https://github.com/AKzar1el/mcp-web-validator). The project owner, [AKzar1el](https://github.com/AKzar1el), is responsible for final decisions, repository administration, security triage, release approval and hosted deployment decisions. Contributors may propose changes through issues and pull requests; this does not itself grant repository access or release authority.

## Roles and responsibilities

| Role | Responsibility |
| --- | --- |
| Project owner / lead maintainer (AKzar1el) | Set scope, resolve disagreements, accept or decline contributions, review release and security evidence, maintain reporting channels, authorize publishing. |
| Contributors | Follow [contribution requirements](CONTRIBUTING.md), keep changes scoped, add tests and explain compatibility/security effects. Report suspected vulnerabilities privately under [SECURITY.md](SECURITY.md). |
| Reviewers and automation | Provide reproducible review findings and CI evidence; no automated check is a substitute for maintainership responsibility or an independent human maintainer. |

Discuss proposed changes in the relevant GitHub issue or pull request. Seek technical consensus and document the reasoning for material decisions; if a disagreement persists, the project owner makes the final decision. Security disclosures are coordinated privately. Publication and deployment are separate from merging; use the [release checklist](docs/activation-and-release.md).

## Sensitive-resource access roster

As of 1 December 2026, the authenticated repository inventory identifies [AKzar1el](https://github.com/AKzar1el) as the sole administrator and one additional accepted collaborator with Write access, without admin or maintain permissions. The owner remains responsible for private vulnerability reports, release authorization, the owner-controlled signing key and hosted deployment. Repository Write access permits contribution and eligible review under the protected branch policy; it does not establish reviewer independence, substantive contribution history, secure 2FA, or access to external publishing and deployment systems. Retain the role, access justification and applicable security checks in the private access register. Contributors and reviewers do not receive sensitive external-system access merely by contributing. The automated npm and Registry publishers use scoped GitHub OIDC identities; the Scorecard job has its own narrowly scoped publication permissions. These identities are not project members. The private succession arrangement is separate from day-to-day access; this public roster does not expose recovery details or assert that private external service account memberships were independently audited. Review this roster when access changes.

## Continuity

Before granting escalated permissions to any contributor, a maintainer must review their identity and substantive contribution history, reason for access, required scope, security practices (including secure 2FA), and conflicts or risks. Record the decision and scoped role in the private access register, update the public sensitive-resource roster, and require explicit owner approval. Grant no unnecessary privileges; review access quarterly and revoke promptly when no longer needed. Reviewers and contributors do not automatically receive sensitive-resource access.

The owner confirmed on 29 November 2026 that a private recovery/succession arrangement exists to allow authorized continuation of issue management, acceptance of changes and software releases within one week of confirmed loss of support. Keep the recovery instructions, successor identities, credentials and legal documents private. Review recovery access when project infrastructure or maintainership changes; use appropriately scoped access and never publish personal account passwords or secret keys.

In a subsequent owner confirmation on 29 November 2026, the owner attested that the project satisfies the OpenSSF Gold bus-factor requirement (at least two people with sufficient project knowledge and competence to avoid a single-person dependency). This is an owner self-assessment, not an independently observed succession drill or a claim that a second account currently has repository write permission. The owner is responsible for maintaining the arrangement. This attestation does not establish the separate significant, unassociated contributor criterion.
