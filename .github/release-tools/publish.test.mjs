// Copyright (c) 2026 AKzar1el and Web Validator contributors
// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { mkdtemp, mkdir, writeFile, readFile, rm, truncate, symlink } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { c as pack } from "tar";
import npmPublish from "libnpmpublish";
import { inspectArtifact, publishArtifact, readArtifactFile, validatePublishContext } from "./publish.mjs";

const version = "1.3.58";
const source = "a".repeat(40);
const manifest = { name: "mcp-web-validator", version, repository: { type: "git", url: "git+https://github.com/AKzar1el/mcp-web-validator.git" } };
const env = { GITHUB_ACTIONS: "true", RUNNER_ENVIRONMENT: "github-hosted", GITHUB_SERVER_URL: "https://github.com", GITHUB_REPOSITORY: "AKzar1el/mcp-web-validator", GITHUB_EVENT_NAME: "push", GITHUB_REF: "refs/tags/v" + version, GITHUB_SHA: source, GITHUB_WORKFLOW_REF: "AKzar1el/mcp-web-validator/.github/workflows/publish-npm.yml@refs/tags/v" + version, ACTIONS_ID_TOKEN_REQUEST_URL: "https://fixture.invalid/token", ACTIONS_ID_TOKEN_REQUEST_TOKEN: "fixture-only" };
const sha512 = (bytes) => createHash("sha512").update(bytes).digest("hex");
async function fixture(value = manifest, files = ["package/package.json", "package/README.md"]) {
  const dir = await mkdtemp(join(tmpdir(), "wv-publisher-test-"));
  try {
    await mkdir(join(dir, "package"));
    await writeFile(join(dir, "package", "package.json"), JSON.stringify(value));
    await writeFile(join(dir, "package", "README.md"), "Synthetic qualification fixture\n");
    const file = join(dir, "fixture.tgz");
    await pack({ cwd: dir, file, gzip: true, portable: true }, files);
    return await readFile(file);
  } finally { await rm(dir, { recursive: true, force: true }); }
}

test("reads bounded regular artifacts through one file handle", async () => {
  const dir = await mkdtemp(join(tmpdir(), "wv-publisher-read-"));
  try {
    const file = join(dir, "package.tgz");
    const bytes = await fixture();
    await writeFile(file, bytes);
    assert.deepEqual(await readArtifactFile(file), bytes);
    await assert.rejects(readArtifactFile(dir));
    if (constants.O_NOFOLLOW !== undefined) {
      const link = join(dir, "linked.tgz");
      await symlink(file, link);
      await assert.rejects(readArtifactFile(link));
    }
    await truncate(file, 0);
    await assert.rejects(readArtifactFile(file), /Invalid artifact file/);
    await truncate(file, 32 * 1024 * 1024 + 1);
    await assert.rejects(readArtifactFile(file), /Invalid artifact file/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("inspects exact tarball identity and checksum", async () => {
  const bytes = await fixture();
  const result = await inspectArtifact(bytes, version, sha512(bytes));
  assert.deepEqual(result.manifest, manifest);
  assert.equal(result.entries, 2);
  await assert.rejects(inspectArtifact(bytes, version, "0".repeat(128)), /digest mismatch/);
  await assert.rejects(inspectArtifact(bytes, "1.3.59", sha512(bytes)), /identity/);
});
test("rejects unexpected manifest and duplicate entries", async () => {
  for (const change of [{ name: "other-package" }, { repository: { url: "https://example.invalid" } }, { private: true }, { publishConfig: { registry: "https://example.invalid" } }, { tag: "other" }]) {
    const bytes = await fixture({ ...manifest, ...change });
    await assert.rejects(inspectArtifact(bytes, version, sha512(bytes)));
  }
  const duplicate = await fixture(manifest, ["package/package.json", "package/package.json"]);
  await assert.rejects(inspectArtifact(duplicate, version, sha512(duplicate)), /Duplicate/);
  const invalid = Buffer.from("not a gzip archive");
  await assert.rejects(inspectArtifact(invalid, version, sha512(invalid)));
});
test("requires exact GitHub trusted tag and no fallback credentials", () => {
  validatePublishContext(env, version, source);
  for (const change of [{ GITHUB_EVENT_NAME: "pull_request" }, { GITHUB_SHA: "b".repeat(40) }, { GITHUB_REF: "refs/heads/main" }, { RUNNER_ENVIRONMENT: "self-hosted" }, { GITHUB_REPOSITORY: "other/repo" }, { GITHUB_WORKFLOW_REF: "other" }, { NODE_AUTH_TOKEN: "fake-static" }, { NPM_ID_TOKEN: "fake-static" }, { ACTIONS_ID_TOKEN_REQUEST_TOKEN: "" }]) {
    assert.throws(() => validatePublishContext({ ...env, ...change }, version, source));
  }
});
test("validates artifact before OIDC; uses scoped token and mandatory provenance", async () => {
  const bytes = await fixture();
  const calls = [];
  const services = {
    getIDToken: async (aud) => { calls.push("oidc"); assert.equal(aud, "npm:registry.npmjs.org"); return "synthetic-id-token"; },
    mask: (value) => { calls.push("mask"); assert.match(value, /^synthetic-/); },
    exchangeToken: async (id) => { calls.push("exchange"); assert.equal(id, "synthetic-id-token"); return "synthetic-npm-token"; },
    publish: async (pkg, data, opts) => { calls.push("publish"); assert.deepEqual(pkg, manifest); assert.equal(data, bytes); assert.equal(opts.registry, "https://registry.npmjs.org/"); assert.equal(opts["//registry.npmjs.org/:_authToken"], "synthetic-npm-token"); assert.equal(opts.provenance, true); assert.equal(opts.access, "public"); assert.equal(opts.strictSSL, true); return { ok: true }; },
  };
  await assert.rejects(publishArtifact(bytes, version, "0".repeat(128), source, env, services));
  assert.deepEqual(calls, []);
  const result = await publishArtifact(bytes, version, sha512(bytes), source, env, services);
  assert.equal(result.sha512, sha512(bytes));
  assert.deepEqual(calls, ["oidc", "mask", "exchange", "mask", "publish"]);
  calls.length = 0;
  await assert.rejects(publishArtifact(bytes, version, sha512(bytes), source, env, { ...services, exchangeToken: async () => null }), /Missing scoped/);
  assert.equal(calls.includes("publish"), false);
});
test("real official publish library sends exact archive and SHA512 to synthetic loopback registry", async () => {
  const bytes = await fixture();
  let received;
  const server = createServer((req, res) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      received = { method: req.method, url: req.url, auth: req.headers.authorization, payload: JSON.parse(Buffer.concat(chunks).toString("utf8")) };
      res.writeHead(201, { "Content-Type": "application/json" });
      res.end('{"ok":true}');
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const host = "127.0.0.1:" + server.address().port;
    const result = await npmPublish.publish(manifest, bytes, { registry: "http://" + host + "/", ["//" + host + "/:_authToken"]: "fixture-token", access: "public", provenance: false, fetchRetries: 0, timeout: 10000 });
    assert.equal(result.ok, true);
    assert.equal(received.method, "PUT");
    assert.equal(received.url, "/mcp-web-validator");
    assert.equal(received.auth, "Bearer fixture-token");
    const p = received.payload;
    assert.equal(p["dist-tags"].latest, version);
    assert.equal(p.versions[version].dist.integrity, "sha512-" + createHash("sha512").update(bytes).digest("base64"));
    assert.deepEqual(Buffer.from(p._attachments["mcp-web-validator-" + version + ".tgz"].data, "base64"), bytes);
  } finally { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); }
});
