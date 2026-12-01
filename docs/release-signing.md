# Release signing and verification

Status: the current [v1.3.58 release](https://github.com/AKzar1el/mcp-web-validator/releases/tag/v1.3.58) has an independently verified Ed25519-signed checksum manifest covering the exact tagged source archive, the original npm tarball, the original MCPB bundle, and the release identity. The previous v1.3.57 release received a retrospectively dated signature on 29 November 2026 without changing the original tag, publication date, or MCPB asset. npm provenance and a verified Git commit remain complementary evidence, not a substitute for independently signing the source and all distributed deliverables.

## Current signing identity

The npm tarballs for v1.3.57 and v1.3.58 also have their original SLSA v1 provenance published alongside the release assets as versioned `*.tgz.intoto.jsonl` DSSE envelopes and `*.tgz.sigstore.json` verification bundles. These are copies of the original npm registry attestation, verified on 29 November 2026 against the exact released tarball SHA-512, the tagged source commit, the GitHub Actions publishing-workflow identity, the GitHub OIDC issuer and Sigstore transparency-log evidence. The envelope and bundle contain the same signed payload and signature. This provenance covers the npm tarball only, not the separately built MCPB or other artifacts. For each future release, obtain the original npm provenance from the version's registry attestation URL, verify the full Sigstore bundle and its artifact digest and source/workflow identity, and attach the verified envelope and bundle without changing their signed payload. Continue to sign and verify all distributed artifacts using the release checksum procedure below.

Release-tool qualification remains open. On 29 November 2026, an isolated integrity lock of the existing npm 11.15.0 publishing executable was rejected by dependency review because its bundled tar 7.5.15 is affected by six advisories, including GHSA-23hp-3jrh-7fpw (critical). npm 11.21.3 contains patched tar 7.5.22 but its bundled glob and minimatch remain affected by GHSA-3g3m-2fjr-6pw4 and GHSA-g3hv-75wg-m249; npm 12.2.3 also contains affected glob/minimatch versions. Do not treat the original version-only publishing pin as an integrity lock or a clean tool audit. Qualify a patched publisher with a committed lock and passing dependency policy before the next release; no release was initiated during this investigation. The hosted Istanbul provider is separately integrity-locked at the matching Vitest version.
The proposed replacement keeps the npm CLI in the unprivileged qualification job only. The publishing job receives the exact package tarball and a publisher archive built from the committed `.github/release-tools/package-lock.json`. A dedicated unprivileged runner, separate from the application build, installs the locked publisher without lifecycle scripts, audits and tests it, and archives it. Each unprivileged job records its artifact digest and source SHA. The third, GitHub-hosted publishing job verifies both digests and both source SHAs before requesting a short-lived package-scoped npm token via OIDC. Application build scripts cannot modify the separately assembled publisher bundle. It runs the official `libnpmpublish` library with mandatory provenance and does not install dependencies, run package lifecycle scripts, or use static npm credentials. The ordinary CI job also audits and tests the locked publisher without OIDC permission. This isolates the credential-bearing job; it does not assert the bootstrap npm CLI is free of advisories. Local qualification on 30 November 2026 found zero advisories in the locked publisher's dependency graph and passed synthetic authentication, tarball integrity and loopback publication tests. A real tagged GitHub run with npm/Sigstore OIDC and subsequent registry attestation verification is still required to establish live publishing behavior. No release or tag was created by this qualification. The sole new license allowance is the exact `spdx-exceptions@2.5.0` package (CC-BY-3.0 SPDX identifier data, pulled in by npm manifest validation); the publisher archive retains its original attribution README. No vulnerability advisory is allowlisted.

Obtain the active Ed25519 [public signing key](release-public.pem) from the authenticated project repository. Its SHA-256 fingerprint, calculated over the DER-encoded SubjectPublicKeyInfo, is:

```text
479e04e0946c5d3b7664ad7741909ce828bf191dec5b9381dcd38f3430c2fa64
```

The same public key is attached to v1.3.57 and v1.3.58 for convenience. Verify its fingerprint against this independently retrieved repository copy before trusting any signature. The dedicated private signing key is encrypted under the maintainer's Windows user account with CurrentUser DPAPI and held in an owner-only local directory, separate from the public distribution infrastructure. No private key is stored in the repository, CI, GitHub releases, or npm.

## Maintainer procedure

Use an offline or separately controlled trusted workstation with OpenSSL 3.x and GNU coreutils, or a local signer that produces compatible raw Ed25519 signatures. Keep the dedicated private signing key off GitHub, npm, distribution servers, and CI. Do not reuse personal login or SSH keys. Reuse the current signing identity until an authenticated key rotation is documented. If creating a new identity under an authorized rotation, generate it locally in a private directory with restrictive permissions; the following commands prompt for an encryption passphrase:

```sh
umask 077
openssl genpkey -algorithm ED25519 -aes-256-cbc -out release-private.pem
openssl pkey -in release-private.pem -pubout -out release-public.pem
openssl pkey -pubin -in release-public.pem -outform DER | openssl dgst -sha256
```

Back up the encrypted private key under the authorized private recovery arrangement. Publish only the public key and its SHA-256 fingerprint via an independently authenticated project channel. Never upload the private key, passphrase or recovery instructions.

For the current Windows-protected key, the maintainer's local signing procedure unprotects the PKCS#8 key only in process memory using Windows CurrentUser DPAPI, derives the Ed25519 public key, checks the published fingerprint, and uses Node.js `crypto.sign(null, manifestBytes, privateKey)` to produce the raw 64-byte detached signature. Never pass private key material as a command-line argument or write a decrypted key to disk. Use an independently encrypted recovery copy under the private continuity arrangement; a DPAPI blob alone is not a portable recovery backup.

For each public release, first complete the normal release qualification. Record the exact version and source commit in a plain-text `RELEASE-IDENTITY` file. Include the precise download URLs and names of all distributed deliverables. Prepare an exact source archive of that commit, the exact published npm tarball, the distributed MCPB bundle if applicable, and the exact VSIX or other generated deliverable if one is published. Verify the artifact bytes against the intended release and provenance before signing. Do not sign arbitrary downloads, mutable latest URLs, or a bundle built from a different commit. Use versioned filenames in one clean directory; keep the private key outside that directory.

For example, for a release with source, npm and MCPB deliverables:

```sh
sha256sum RELEASE-IDENTITY mcp-web-validator-VERSION-source.tar.gz mcp-web-validator-VERSION.tgz mcp-web-validator-VERSION.mcpb > SHA256SUMS
openssl pkeyutl -sign -rawin -inkey /private/offline/release-private.pem -in SHA256SUMS -out SHA256SUMS.sig
```

Replace VERSION with the actual release version and include every applicable published artifact, including the VSIX if released. Publish the exact source archive, `RELEASE-IDENTITY`, `SHA256SUMS`, `SHA256SUMS.sig` and authenticated public-key location with the release. Existing unsigned releases may receive a correctly dated detached signed manifest after the exact original artifacts have been recovered and verified; do not rewrite existing tags or pretend a retrospective signature was made at the original publication date. Future releases should not be represented as signed until their signed manifest and public verification material are actually available.

## Software bills of materials

Generate versioned CycloneDX inventories for the actual npm tarball and MCPB using `python scripts/release-sbom.py --release-dir RELEASE_DIRECTORY --version VERSION --source-commit COMMIT --output-dir EMPTY_DIRECTORY` after verifying the existing signed manifest and exact release artifacts. The npm inventory uses reachable dependency candidates in the exact tagged production lock; the MCPB inventory uses all physically bundled package manifests and validates names/versions against that same lock. Neither inventory implies that a consumer's later npm resolution is identical to the build lock. The script deliberately rejects unexpected bundled npm dependencies or unmatched MCPB packages. Add the SBOMs to the release and signed checksums; if supplementing an already signed release, retain its original signature and use a separate signed, dated SBOM checksum manifest identifying the original artifact hashes. If other compiled assets (such as a published VSIX) are distributed, generate and verify a corresponding artifact-specific SBOM before publication. Do not claim that a CI-only artifact or unverified hosted revision is covered.

## User verification

Obtain `release-public.pem` from the authenticated project repository as described above, and download `RELEASE-IDENTITY`, `SHA256SUMS`, `SHA256SUMS.sig`, and the expected release artifacts from the versioned release. Compare the public key's DER SHA-256 fingerprint against the trusted project fingerprint. Do not trust a key solely because it is supplied alongside an untrusted signature. For v1.3.57 use the attached signed `mcp-web-validator-1.3.57-source.tar.gz`, not the automatically generated GitHub source archive links.

```sh
openssl pkey -pubin -in release-public.pem -outform DER | openssl dgst -sha256
openssl pkeyutl -verify -rawin -pubin -inkey release-public.pem -in SHA256SUMS -sigfile SHA256SUMS.sig
sha256sum --check SHA256SUMS
```

Verify the manifest signature before interpreting its listed paths. Run the checksum command in a clean directory containing the expected release files, review the authenticated `RELEASE-IDENTITY`, and reject missing files, incorrect versions, unexpected paths, or any checksum failure. A successful signature and hash check establishes authenticity relative to the trusted public key and integrity of the listed bytes; it is not an independent audit of the code.

Initial qualification used disposable synthetic artifacts and an ephemeral test key. On 29 November 2026 the actual v1.3.57 manifest was signed on the separately controlled maintainer workstation; independent public-key verification succeeded for the signature and all four checksums, and a modified manifest was rejected. The original npm tarball was checked against the registry's SHA-512 integrity and its source commit matched the annotated release tag. All 67 executable JavaScript files and the optional CLI script matched byte-for-byte between the npm tarball and MCPB bundle. The original MCPB SHA-256 and all seven remote release asset digests were verified after upload. The detached signature is dated honestly as retrospective; the pre-existing Git tag itself remains unsigned.
