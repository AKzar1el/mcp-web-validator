// Copyright (c) 2026 AKzar1el and Web Validator contributors
// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildDeepAuditPlan, readSiteOneReport } from "../scripts/deep-audit-optional.mjs";

test("optional external crawler cannot execute without explicit insecure HTTP configuration", () => {
  const env = { ...process.env };
  delete env.MCP_WEB_VALIDATOR_ALLOW_INSECURE_HTTP;
  const script = fileURLToPath(new URL("../scripts/deep-audit-optional.mjs", import.meta.url));
  const result = spawnSync(process.execPath, [script, "--engine=siteone", "--url=https://example.com/", "--allow-host=example.com", "--execute"], { encoding: "utf8", timeout: 5000, env });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /MCP_WEB_VALIDATOR_ALLOW_INSECURE_HTTP=1/);
});

test("SiteOne integration is capped, single-threaded and free of LLM keys", () => {
  const result = buildDeepAuditPlan({
    engine: "siteone", url: "https://digestseo.com/",
    allowHost: "digestseo.com", maxPages: "4",
  });
  assert.equal(result.maxPages, 4);
  assert.ok(result.args.includes("--workers=1"));
  assert.ok(result.args.includes("--max-reqs-per-sec=1"));
  assert.ok(result.args.includes("--memory-limit=384M"));
  assert.ok(result.args.includes("--max-visited-urls=4"));
  assert.equal(result.args.some((arg) => arg.startsWith("--config-file=")), false);
  assert.equal(result.args.some((item) => /api-key|token|--ignore-robots/.test(item)), false);
});

test("unverified Unlighthouse is removed instead of pretending to run", () => {
  assert.throws(() => buildDeepAuditPlan({
    engine: "unlighthouse", url: "https://digestseo.com/",
    allowHost: "digestseo.com", maxPages: "2", paths: "/,/guide",
  }), /removed/);
});

test("deep audit rejects private origin, credentials, mixed hosts and unsafe paths", () => {
  const defaults = { engine: "siteone", allowHost: "digestseo.com", maxPages: 4 };
  for (const url of [
    "http://digestseo.com/", "https://127.0.0.1/", "https://example.local/",
    "https://digestseo.com/admin", "https://user:secret@digestseo.com/",
    "https://digestseo.com/?secret=1",
  ]) {
    assert.throws(() => buildDeepAuditPlan({ ...defaults, url }));
  }
  assert.throws(() => buildDeepAuditPlan({ ...defaults,
    url: "https://digestseo.com/", allowHost: "other.example" }), /allow-host/);
  assert.throws(() => buildDeepAuditPlan({ ...defaults,
    url: "https://digestseo.com/", maxPages: 100 }), /1..4/);
  for (const paths of ["/,/../../secret", "//evil.com", "/%2e%2e/", "/,/guide?token=1"]) {
    assert.throws(() => buildDeepAuditPlan({
      engine: "siteone", url: "https://digestseo.com/",
      allowHost: "digestseo.com", maxPages: 4, paths,
    }), /does not accept explicit paths/);
  }
});

function runDryCli(args, cwd) {
  const script = fileURLToPath(new URL("../scripts/deep-audit-optional.mjs", import.meta.url));
  const env = { ...process.env, MCP_WEB_VALIDATOR_SITEONE_BIN: join(cwd, "nonexistent-crawler") };
  delete env.MCP_WEB_VALIDATOR_ALLOW_INSECURE_HTTP;
  const result = spawnSync(process.execPath, [script, ...args], { cwd, env, encoding: "utf8", timeout: 5000 });
  assert.ifError(result.error);
  assert.equal(result.signal, null);
  return result;
}

const withDryDirectory = (callback) => {
  const cwd = mkdtempSync(join(tmpdir(), "wv-cli-test-"));
  try { callback(cwd); } finally { rmSync(cwd, { recursive: true, force: true }); }
};

const dryArgs = ["--engine=siteone", "--url=https://example.com/", "--allow-host=example.com", "--max-pages=2"];

test("deep audit CLI help exits successfully without execution", () => withDryDirectory((cwd) => {
  const result = runDryCli(["--help"], cwd);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Usage: node scripts\/deep-audit-optional\.mjs/);
  assert.equal(result.stderr, "");
  assert.deepEqual(readdirSync(cwd), []);
}));

test("deep audit CLI rejects duplicate engine and URL arguments", () => withDryDirectory((cwd) => {
  for (const duplicate of [dryArgs[0], dryArgs[1]]) {
    const result = runDryCli([...dryArgs, duplicate], cwd);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Duplicate audit argument/);
    assert.equal(result.stdout, "");
  }
  assert.deepEqual(readdirSync(cwd), []);
}));

test("deep audit CLI rejects an unknown argument", () => withDryDirectory((cwd) => {
  const result = runDryCli([...dryArgs, "--unknown=yes"], cwd);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Unknown deep audit argument/);
  assert.equal(result.stdout, "");
  assert.deepEqual(readdirSync(cwd), []);
}));

test("deep audit CLI dry run returns a bounded plan without launching a crawler", () => withDryDirectory((cwd) => {
  const result = runDryCli(dryArgs, cwd);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
  const plan = JSON.parse(result.stdout);
  assert.equal(plan.status, "dry_run");
  assert.equal(plan.engine, "siteone");
  assert.equal(plan.site, "https://example.com");
  assert.equal(plan.maxPages, 2);
  assert.equal(plan.executable, join(cwd, "nonexistent-crawler"));
  assert.match(plan.note, /No executable was launched/);
  assert.ok(plan.args.includes("--max-visited-urls=2"));
  assert.deepEqual(readdirSync(cwd), []);
}));

test("SiteOne report reader rejects invalid file sizes and links without launching a crawler", async (t) => {
  const dir = await fs.mkdtemp(join(tmpdir(), "wv-siteone-report-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const report = join(dir, "report.json");
  const contents = Buffer.from(JSON.stringify({ stats: { totalUrls: 1 } }));
  await fs.writeFile(report, contents);
  assert.deepEqual(await readSiteOneReport(report), contents);
  await fs.writeFile(report, Buffer.alloc(19));
  await assert.rejects(readSiteOneReport(report), /bounded JSON audit report/);
  await fs.writeFile(report, Buffer.alloc(2_000_001));
  await assert.rejects(readSiteOneReport(report), /bounded JSON audit report/);
  await assert.rejects(readSiteOneReport(dir));
  await fs.writeFile(report, contents);
  const link = join(dir, "linked.json");
  try { await fs.symlink(report, link, "file"); }
  catch (error) {
    if (!["EPERM", "EACCES", "ENOSYS"].includes(error?.code)) throw error;
    t.diagnostic("File symlink creation unavailable; report size regressions still exercised");
    return;
  }
  await assert.rejects(readSiteOneReport(link));
});
