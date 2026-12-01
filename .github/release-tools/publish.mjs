// Copyright (c) 2026 AKzar1el and Web Validator contributors
// SPDX-License-Identifier: MIT
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";
import core from "@actions/core";
import npmPublish from "libnpmpublish";
import { Parser } from "tar";

const registry = "https://registry.npmjs.org/";
const repository = "AKzar1el/mcp-web-validator";
const packageName = "mcp-web-validator";
const audience = "npm:registry.npmjs.org";
const maxArchiveBytes = 32 * 1024 * 1024;
const maxUnpackedBytes = 64 * 1024 * 1024;
const maxManifestBytes = 128 * 1024;
const fail = (message) => { throw new Error(message); };
const hash = (bytes) => createHash("sha512").update(bytes).digest("hex");

export async function inspectArtifact(bytes, version, expectedDigest) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 1 || bytes.length > maxArchiveBytes) fail("Invalid archive size");
  if (!/^\d+\.\d+\.\d+$/.test(version) || !/^[a-f0-9]{128}$/.test(expectedDigest)) fail("Invalid release version or digest");
  if (hash(bytes) !== expectedDigest) fail("Artifact digest mismatch");
  const unpacked = gunzipSync(bytes, { maxOutputLength: maxUnpackedBytes });
  const paths = new Set();
  let manifest;
  let problem;
  await new Promise((resolve, reject) => {
    const parser = new Parser({ strict: true, onReadEntry(entry) {
      try {
        const name = entry.path;
        if (typeof name !== "string" || !name.startsWith("package/") || name.includes("\\") || name.split("/").some((part) => part === ".." || part === ".")) fail("Unsafe archive path");
        if (paths.has(name) || paths.size >= 4096) fail("Duplicate or excessive archive entries");
        paths.add(name);
        if (!["File", "Directory", "OldFile"].includes(entry.type)) fail("Unsupported archive entry type");
        if (name === "package/package.json") {
          if (entry.type !== "File" || entry.size > maxManifestBytes) fail("Invalid package manifest entry");
          const chunks = [];
          entry.on("data", (chunk) => chunks.push(chunk));
          entry.on("end", () => {
            try { manifest = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
            catch { problem = new Error("Invalid package manifest JSON"); }
          });
        }
      } catch (error) { problem = error; }
      entry.resume();
    } });
    parser.once("error", reject);
    parser.once("end", resolve);
    parser.end(unpacked);
  });
  if (problem) throw problem;
  if (!manifest || manifest.name !== packageName || manifest.version !== version || manifest.repository?.url !== "git+https://github.com/" + repository + ".git") fail("Unexpected package identity");
  if (manifest.private || ["publishConfig", "tag", "dist", "packageExtensions", "patchedDependencies"].some((key) => Object.hasOwn(manifest, key))) fail("Unexpected manifest publishing configuration");
  return { manifest, entries: paths.size, sha512: expectedDigest };
}

export function validatePublishContext(env, version, sourceSha) {
  if (!/^[a-f0-9]{40}$/.test(sourceSha) || !/^\d+\.\d+\.\d+$/.test(version)) fail("Invalid release identity");
  const ref = "refs/tags/v" + version;
  if (env.GITHUB_ACTIONS !== "true" || env.RUNNER_ENVIRONMENT !== "github-hosted" || env.GITHUB_SERVER_URL !== "https://github.com" || env.GITHUB_REPOSITORY !== repository || env.GITHUB_EVENT_NAME !== "push" || env.GITHUB_REF !== ref || env.GITHUB_SHA !== sourceSha || env.GITHUB_WORKFLOW_REF !== repository + "/.github/workflows/publish-npm.yml@" + ref) fail("Publication requires the exact trusted tagged GitHub workflow");
  if (env.NPM_TOKEN || env.NODE_AUTH_TOKEN || env.NPM_ID_TOKEN || env.SIGSTORE_ID_TOKEN) fail("Static or pre-supplied publishing credentials are not allowed");
  if (!env.ACTIONS_ID_TOKEN_REQUEST_URL || !env.ACTIONS_ID_TOKEN_REQUEST_TOKEN) fail("Missing GitHub OIDC permission");
}

// Same package-scoped exchange as npm CLI; reject redirects and never use a
// fallback credential. libnpmpublish creates the registry metadata and provenance.
async function exchangeToken(idToken) {
  const response = await fetch(registry + "-/npm/v1/oidc/token/exchange/package/" + packageName, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(30000),
    headers: { Accept: "application/json", Authorization: "Bearer " + idToken },
  });
  if (!response.ok) fail("Registry OIDC exchange rejected");
  const body = await response.text();
  if (body.length > 65536) fail("Unexpected OIDC exchange response size");
  return JSON.parse(body)?.token;
}

const production = { getIDToken: (aud) => core.getIDToken(aud), exchangeToken, mask: (value) => core.setSecret(value), publish: npmPublish.publish };

export async function publishArtifact(bytes, version, digest, sourceSha, env = process.env, services = production) {
  validatePublishContext(env, version, sourceSha);
  const artifact = await inspectArtifact(bytes, version, digest);
  const idToken = await services.getIDToken(audience);
  if (typeof idToken !== "string" || idToken.length < 1 || idToken.length > 65536) fail("Invalid GitHub OIDC token");
  services.mask(idToken);
  const token = await services.exchangeToken(idToken);
  if (typeof token !== "string" || token.length < 1 || token.length > 8192) fail("Missing scoped registry token");
  services.mask(token);
  const result = await services.publish(artifact.manifest, bytes, {
    registry, "//registry.npmjs.org/:_authToken": token, access: "public", defaultTag: "latest",
    algorithms: ["sha512"], provenance: true, strictSSL: true, fetchRetries: 0, timeout: 300000,
  });
  if (!result?.ok) fail("Registry did not confirm publication");
  return { version, sha512: artifact.sha512, entries: artifact.entries };
}

export async function readArtifactFile(file) {
  // Validate and read the same opened file, not a pathname checked earlier.
  // On platforms supporting these flags, reject symlinks and avoid blocking on FIFOs.
  const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
  const handle = await open(file, flags);
  try {
    const info = await handle.stat();
    if (!info.isFile() || !Number.isSafeInteger(info.size) || info.size < 1 || info.size > maxArchiveBytes) fail("Invalid artifact file");
    const bytes = Buffer.alloc(info.size + 1);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
      if (bytesRead === 0) break;
      offset += bytesRead;
    }
    if (offset !== info.size) fail("Artifact size changed while reading");
    return bytes.subarray(0, offset);
  } finally { await handle.close(); }
}

async function main() {
  const [mode, file, version, digest, sourceSha, ...extra] = process.argv.slice(2);
  if (extra.length || !file || !version || !digest || !["--inspect", "--publish"].includes(mode) || (mode === "--inspect" && sourceSha !== undefined)) fail("Usage: publish.mjs --inspect FILE VERSION SHA512 | --publish FILE VERSION SHA512 SOURCE_SHA");
  const bytes = await readArtifactFile(file);
  if (mode === "--inspect") {
    const artifact = await inspectArtifact(bytes, version, digest);
    console.log(JSON.stringify({ mode: "inspection-only", version, sha512: artifact.sha512, entries: artifact.entries }));
  } else {
    const result = await publishArtifact(bytes, version, digest, sourceSha);
    console.log(JSON.stringify({ mode: "published", ...result }));
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(() => {
    // Never print registry responses, URLs, credentials or exception stacks.
    console.error("Release publisher failed closed; inspect non-secret qualification evidence before retrying.");
    process.exitCode = 1;
  });
}
