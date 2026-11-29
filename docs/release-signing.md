# Release signing and verification

Status: documented process for future signed releases and signed attestations of existing releases. The current v1.3.57 release has not been verified as signed under this process. npm provenance and a verified Git commit are complementary evidence, not a substitute for independently signing the source and all distributed deliverables.

## Maintainer procedure

Use an offline or separately controlled trusted workstation with OpenSSL 3.x and GNU coreutils. Keep the dedicated private signing key off GitHub, npm, distribution servers, and CI. Do not reuse personal login or SSH keys. Generate it locally in a private directory with restrictive permissions; the following commands prompt for an encryption passphrase:

```sh
umask 077
openssl genpkey -algorithm ED25519 -aes-256-cbc -out release-private.pem
openssl pkey -in release-private.pem -pubout -out release-public.pem
openssl pkey -pubin -in release-public.pem -outform DER | openssl dgst -sha256
```

Back up the encrypted private key under the authorized private recovery arrangement. Publish only the public key and its SHA-256 fingerprint via an independently authenticated project channel. Never upload the private key, passphrase or recovery instructions.

For each public release, first complete the normal release qualification. Record the exact version and source commit in a plain-text `RELEASE-IDENTITY` file. Include the precise download URLs and names of all distributed deliverables. Prepare an exact source archive of that commit, the exact published npm tarball, the distributed MCPB bundle if applicable, and the exact VSIX or other generated deliverable if one is published. Verify the artifact bytes against the intended release and provenance before signing. Do not sign arbitrary downloads, mutable latest URLs, or a bundle built from a different commit. Use versioned filenames in one clean directory; keep the private key outside that directory.

For example, for a release with source, npm and MCPB deliverables:

```sh
sha256sum RELEASE-IDENTITY mcp-web-validator-VERSION-source.tar.gz mcp-web-validator-VERSION.tgz mcp-web-validator-VERSION.mcpb > SHA256SUMS
openssl pkeyutl -sign -rawin -inkey /private/offline/release-private.pem -in SHA256SUMS -out SHA256SUMS.sig
```

Replace VERSION with the actual release version and include every applicable published artifact, including the VSIX if released. Publish the exact source archive, `RELEASE-IDENTITY`, `SHA256SUMS`, `SHA256SUMS.sig` and authenticated public-key location with the release. Existing unsigned releases may receive a correctly dated detached signed manifest after the exact original artifacts have been recovered and verified; do not rewrite existing tags or pretend a retrospective signature was made at the original publication date. Future releases should not be represented as signed until their signed manifest and public verification material are actually available.

## User verification

Obtain the public key from the project's authenticated release-signing location; compare its DER SHA-256 fingerprint against a separately trusted maintainer announcement. Do not trust a key solely because it is supplied alongside an untrusted signature.

```sh
openssl pkey -pubin -in release-public.pem -outform DER | openssl dgst -sha256
openssl pkeyutl -verify -rawin -pubin -inkey release-public.pem -in SHA256SUMS -sigfile SHA256SUMS.sig
sha256sum --check SHA256SUMS
```

Verify the manifest signature before interpreting its listed paths. Run the checksum command in a clean directory containing the expected release files, review the authenticated `RELEASE-IDENTITY`, and reject missing files, incorrect versions, unexpected paths, or any checksum failure. A successful signature and hash check establishes authenticity relative to the trusted public key and integrity of the listed bytes; it is not an independent audit of the code.

The commands were qualified with disposable synthetic artifacts and an ephemeral test key: the valid signature and all three hashes verified, a changed artifact failed its hash check, and a changed manifest failed signature verification. No production signing key or actual release signature was created during that qualification.
