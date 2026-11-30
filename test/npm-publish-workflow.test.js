// Copyright (c) 2026 AKzar1el and Web Validator contributors
// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(fileURLToPath(new URL("..", import.meta.url)));

test("npm release gate provisions the same pinned browser sandbox as local CI before publishing", () => {
  const source = readFileSync(path.join(root, ".github", "workflows", "publish-npm.yml"), "utf8");
  const ci = readFileSync(path.join(root, ".github", "workflows", "ci.yml"), "utf8");

  const stages = [
    "name: Install locked dependencies",
    "name: Build screenshot runtime",
    "name: Install pinned screenshot browser",
    "name: Allow only the pinned browser binary to create sandbox user namespaces",
    "name: Run package qualification",
    "name: Publish with npm trusted publishing",
  ];
  let previousIndex = -1;
  for (const stage of stages) {
    const index = source.indexOf(stage);
    assert(index > previousIndex, `Release step missing or out of order: ${stage}`);
    previousIndex = index;
  }

  assert.match(source, /runs-on:\s*ubuntu-24\.04/);
  assert.match(source, /resolveScreenshotBrowserExecutable/);
  assert.match(source, /chrome-headless-shell-linux64\/chrome-headless-shell/);
  assert.match(source, /sysctl -n kernel\.apparmor_restrict_unprivileged_userns/);
  assert.match(source, /app[a]?rmor_parser -r/);
  assert.match(source, /run: npm run check/);
  assert.match(source, /--publish "\$RUNNER_TEMP\/qualified-release\/package\.tgz"/);

  assert.match(ci, /name: Install pinned screenshot browser/);
  assert.match(ci, /name: Allow only the pinned browser binary to create sandbox user namespaces/);
});

test("hosted coverage tooling uses the committed integrity lock", () => {
  const read = (...parts) => readFileSync(path.join(root, ...parts), "utf8");
  const evidence = read(".github", "workflows", "silver-evidence.yml");
  const hosted = JSON.parse(read("chatgpt-plugin", "package-lock.json"));
  const hostedManifest = JSON.parse(read("chatgpt-plugin", "package.json"));
  const coverage = hosted.packages["node_modules/@vitest/coverage-istanbul"];
  assert.equal(coverage.dev, true);
  assert.equal(coverage.version, hosted.packages["node_modules/vitest"].version);
  assert.equal(coverage.version, hostedManifest.devDependencies["@vitest/coverage-istanbul"]);
  assert.match(coverage.integrity, /^sha512-[A-Za-z0-9+/]+={0,2}$/);
  assert.doesNotMatch(evidence, /npm install --package-lock-only/);
  assert.match(evidence, /@vitest\/coverage-istanbul\/package\.json/);
  assert.match(evidence, /name: Install locked hosted dependencies\s+run: npm ci/);
});

test("Registry publication uses the trusted successful npm job instead of an event-supplied checkout", () => {
  const npm = readFileSync(path.join(root, ".github", "workflows", "publish-npm.yml"), "utf8");
  const registry = readFileSync(path.join(root, ".github", "workflows", "publish-mcp-registry.yml"), "utf8");
  assert.match(npm, /publish-registry:\s*\n\s*name:[^\n]*\n\s*needs: publish\b/);
  assert.match(npm, /uses: \.\/\.github\/workflows\/publish-mcp-registry\.yml/);
  assert.match(registry, /workflow_dispatch:\s*\n\s*workflow_call:/);
  assert.doesNotMatch(registry, /workflow_run|pull_request_target|github\.event\.pull_request/);
  assert.doesNotMatch(registry, /^\s+ref:\s*\$\{\{/m);
  assert.match(registry, /github\.repository == 'AKzar1el\/mcp-web-validator'/);
  assert.match(registry, /github\.event_name == 'push' && startsWith\(github\.ref, 'refs\/tags\/v'\)/);
  assert.match(registry, /persist-credentials: false/);
  assert.match(registry, /npm view "\$package_ref" version --json/);
  assert.match(registry, /login github-oidc/);
});

test("trusted publisher is integrity locked and isolated from builds and package installation", () => {
  const read = (...parts) => readFileSync(path.join(root, ...parts), "utf8");
  const workflow = read(".github", "workflows", "publish-npm.yml");
  const ci = read(".github", "workflows", "ci.yml");
  const manifest = JSON.parse(read(".github", "release-tools", "package.json"));
  const lock = JSON.parse(read(".github", "release-tools", "package-lock.json"));
  const qualify = workflow.slice(workflow.indexOf("  qualify:"), workflow.indexOf("  prepare-publisher:"));
  const prepare = workflow.slice(workflow.indexOf("  prepare-publisher:"), workflow.indexOf("  publish:"));
  const publish = workflow.slice(workflow.indexOf("  publish:"), workflow.indexOf("  publish-registry:"));
  assert.ok(qualify.length > 0 && prepare.length > 0 && publish.length > 0);
  assert.doesNotMatch(qualify, /id-token: write|npm publish|publisher\.tgz|release-tools/);
  assert.doesNotMatch(prepare, /id-token: write|npm publish|npm run build|npm pack|package\.tgz/);
  assert.match(prepare, /npm ci --ignore-scripts --no-audit --no-fund/);
  assert.match(prepare, /npm audit --audit-level=low/);
  assert.match(prepare, /node --test publish\.test\.mjs/);
  assert.match(qualify, /npm pack --ignore-scripts --json/);
  assert.match(qualify, /actions\/upload-artifact@[0-9a-f]{40}/);
  assert.match(publish, /needs: \[qualify, prepare-publisher\]/);
  assert.match(publish, /id-token: write/);
  assert.match(publish, /actions\/download-artifact@[0-9a-f]{40}/);
  assert.match(publish, /artifact-ids: \$\{\{ needs\.qualify\.outputs\.artifact-id \}\}/);
  assert.match(publish, /artifact-ids: \$\{\{ needs\.prepare-publisher\.outputs\.artifact-id \}\}/);
  assert.equal((publish.match(/sha512sum --check --strict/g) || []).length, 2);
  assert.match(publish, /test "\$TOOLS_SOURCE_SHA" = "\$SOURCE_SHA"/);
  assert.match(publish, /test "\$SOURCE_SHA" = "\$GITHUB_SHA"/);
  assert.doesNotMatch(publish, /npm (?:ci|install|run|pack|publish)|registry-url:|actions\/checkout@|NPM_TOKEN|NODE_AUTH_TOKEN/);
  assert.match(ci, /name: Audit and test release publisher\s+working-directory: \.github\/release-tools\s+run: \|\s+npm audit --audit-level=low\s+node --test publish\.test\.mjs/);
  assert.deepEqual(lock.packages[""].dependencies, manifest.dependencies);
  for (const [name, version] of Object.entries(manifest.dependencies)) {
    assert.match(version, /^\d+\.\d+\.\d+$/);
    assert.equal(lock.packages["node_modules/" + name].version, version);
  }
  for (const [key, entry] of Object.entries(lock.packages)) {
    if (!key) continue;
    assert.match(entry.resolved, /^https:\/\/registry\.npmjs\.org\//);
    assert.match(entry.integrity, /^sha512-[A-Za-z0-9+/]+={0,2}$/);
    assert.equal(Boolean(entry.link || entry.inBundle), false);
  }
});

test("release publisher license allowance is exact and does not waive vulnerability policy", () => {
  const policy = readFileSync(path.join(root, ".github", "workflows", "dependency-review.yml"), "utf8");
  const lock = JSON.parse(readFileSync(path.join(root, ".github", "release-tools", "package-lock.json"), "utf8"));
  assert.match(policy, /fail-on-severity: moderate/);
  assert.match(policy, /fail-on-scopes: runtime, development, unknown/);
  assert.doesNotMatch(policy, /allow-ghsas:/);
  assert.match(policy, /allow-dependencies-licenses: pkg:npm\/spdx-exceptions@2\.5\.0\s*$/);
  assert.equal(lock.packages["node_modules/spdx-exceptions"].version, "2.5.0");
  assert.equal(lock.packages["node_modules/spdx-exceptions"].license, "CC-BY-3.0");
});
