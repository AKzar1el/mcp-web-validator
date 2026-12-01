// Copyright (c) 2026 AKzar1el and Web Validator contributors
// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import test from "node:test";

test("trusted DCO workflow checks matching terminal author trailers and never checks out PR code", () => {
  const source = readFileSync(new URL("../.github/workflows/dco.yml", import.meta.url), "utf8");
  assert.match(source, /pull_request_target:/);
  assert.doesNotMatch(source, /^\s*(?:-\s*)?uses:/m);
  assert.doesNotMatch(source, /actions\/checkout|npm (?:ci|install)|\$\{\{\s*github\.event\./);
  const script = source.match(/node <<'DCO_CHECK'\r?\n([\s\S]*?)\r?\n\s*DCO_CHECK\s*$/)?.[1];
  assert.ok(script);
  const result = spawnSync(process.execPath, ["-"], {
    input: script, encoding: "utf8", timeout: 5000,
    env: { ...process.env, DCO_SELF_TEST: "1" },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /DCO fixture checks passed/);
});
