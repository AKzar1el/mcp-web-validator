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
  assert.match(source, /npm publish --provenance --access public/);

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
