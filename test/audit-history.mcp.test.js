// Copyright (c) 2026 AKzar1el and Web Validator contributors
// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const repoRoot = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const entrypoint = path.join(repoRoot, "dist", "index.js");

async function temporaryRoot(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "web-validator-stdio-history-"));
  t.after(async () => {
    // Only remove the independent directory created by mkdtemp in this test.
    const actual = await fs.realpath(root);
    const temporary = await fs.realpath(os.tmpdir());
    assert.equal(path.dirname(actual), temporary);
    assert.match(path.basename(actual), /^web-validator-stdio-history-/);
    await fs.rm(actual, { recursive: true, force: true });
  });
  return root;
}

async function connect(root, name) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [entrypoint],
    env: { ...process.env, MCP_WEB_VALIDATOR_WORKSPACE_ROOT: root },
    stderr: "pipe",
  });
  const client = new Client({ name, version: "1.0.0" });
  await client.connect(transport);
  return client;
}

const snapshot = (i, site = "https://example.com/") => JSON.stringify({
  site_url: site,
  sitemap_url: new URL("sitemap.xml", site).href,
  discovery: "sitemap",
  pages_discovered: i + 1,
  pages_selected: 1,
  pages_audited: 1,
  pages_partial: 0,
  pages_failed: 0,
  pages_skipped_robots: 0,
  truncated: false,
  discovery_fingerprint: "a".repeat(64),
  audit_health_score: 98,
  score_coverage_percent: 100,
  pages: [{
    url: site,
    fetched_url: site,
    status: "passed",
    page_fetched: true,
    html_validation_status: "completed",
    html_errors: 0,
    html_warnings: 0,
    seo_errors: 0,
    seo_warnings: 0,
    schema_errors: 0,
    schema_warnings: 0,
    notes: 0,
    health_score: 98,
    top_findings: [],
  }],
  issue_groups: [],
  issue_groups_truncated: false,
  overview: { should_not_be_saved: true },
  indexability_graph: { should_not_be_saved: true },
});

async function history(client, action, more = {}) {
  return client.callTool({ name: "audit.history", arguments: { action, ...more } });
}

test("real stdio MCP history survives a restart and evicts exactly the oldest of 11 versions", {
  timeout: 90_000,
}, async (t) => {
  const root = await temporaryRoot(t);
  const ids = [];
  const first = await connect(root, "history-first-session");
  try {
    const tools = await first.listTools();
    assert.ok(tools.tools.some((tool) => tool.name === "audit.history"));
    const empty = await history(first, "list");
    assert.equal(empty.isError, undefined);
    assert.deepEqual(empty.structuredContent?.items, []);
    assert.deepEqual(await fs.readdir(root), [], "list must not create storage");

    for (let i = 0; i < 11; i++) {
      const saved = await history(first, "save", { snapshotJson: snapshot(i) });
      assert.notEqual(saved.isError, true);
      assert.equal(saved.structuredContent?.count, Math.min(i + 1, 10));
      const id = saved.structuredContent?.items?.[0]?.id;
      assert.match(id, /^[0-9a-f-]{36}$/i);
      ids.push(id);
      if (i === 10) {
        assert.equal(saved.structuredContent?.evicted_id, ids[0]);
      } else {
        assert.equal(saved.structuredContent?.evicted_id, undefined);
      }
    }

    const current = await history(first, "list");
    assert.equal(current.structuredContent.count, 10);
    assert.deepEqual(current.structuredContent.items.map((item) => item.id), ids.slice(1).reverse());

    const missing = await history(first, "get", { id: ids[0] });
    assert.equal(missing.isError, true);
    assert.match(missing.structuredContent?.error ?? "", /not found/i);

    const bad = await history(first, "save", {
      snapshotJson: snapshot(12, "https://example.com/?secret=never-persist"),
    });
    assert.equal(bad.isError, true);
    assert.equal((await history(first, "list")).structuredContent.count, 10);

    const stored = await fs.readFile(path.join(root, ".mcp-validator", "audit-history.json"), "utf8");
    const parsed = JSON.parse(stored);
    assert.equal(parsed.items.length, 10);
    assert.equal(parsed.items[0].id, ids[1]);
    assert.ok(Buffer.byteLength(stored, "utf8") <= 660_000);
    assert.doesNotMatch(stored, /secret=never-persist/);
    assert.doesNotMatch(stored, /should_not_be_saved/);
    assert.deepEqual(await fs.readdir(path.join(root, ".mcp-validator")), ["audit-history.json"]);
  } finally {
    await first.close();
  }

  // A second process, not the same in-memory MCP server, must recover the data.
  const second = await connect(root, "history-after-restart");
  try {
    const current = await history(second, "list");
    assert.equal(current.structuredContent?.count, 10);
    assert.equal(current.structuredContent?.items?.[0]?.id, ids[10]);
    const restored = await history(second, "get", { id: ids[10] });
    assert.notEqual(restored.isError, true);
    const parsed = JSON.parse(restored.structuredContent?.snapshot_json);
    assert.equal(parsed.pages_discovered, 11);
    assert.equal(parsed.site_url, "https://example.com/");
    assert.equal(parsed.overview, undefined);
    assert.equal(parsed.indexability_graph, undefined);
  } finally {
    await second.close();
  }
});

test("different MCP workspace roots isolate history and cannot retrieve each other's IDs", {
  timeout: 45_000,
}, async (t) => {
  const rootA = await temporaryRoot(t);
  const rootB = await temporaryRoot(t);
  const a = await connect(rootA, "workspace-a");
  let idA;
  try {
    const saved = await history(a, "save", { snapshotJson: snapshot(1, "https://alpha.example/") });
    assert.notEqual(saved.isError, true);
    idA = saved.structuredContent?.items?.[0]?.id;
  } finally {
    await a.close();
  }

  const b = await connect(rootB, "workspace-b");
  try {
    const listB = await history(b, "list");
    assert.equal(listB.structuredContent?.count, 0);
    const getAFromB = await history(b, "get", { id: idA });
    assert.equal(getAFromB.isError, true);
    assert.match(getAFromB.structuredContent?.error ?? "", /not found/i);

    const saveB = await history(b, "save", { snapshotJson: snapshot(2, "https://beta.example/") });
    assert.notEqual(saveB.isError, true);
    assert.equal(saveB.structuredContent?.items?.[0]?.site_url, "https://beta.example/");
  } finally {
    await b.close();
  }
  const storedA = JSON.parse(await fs.readFile(path.join(rootA, ".mcp-validator", "audit-history.json"), "utf8"));
  const storedB = JSON.parse(await fs.readFile(path.join(rootB, ".mcp-validator", "audit-history.json"), "utf8"));
  assert.equal(storedA.items[0].site_url, "https://alpha.example/");
  assert.equal(storedB.items[0].site_url, "https://beta.example/");
  assert.notEqual(storedA.items[0].id, storedB.items[0].id);
});

test("P2-01: real local MCP compares saved history IDs with no writes, leaks, or fabricated missing versions", {
  timeout: 90_000,
}, async (t) => {
  const root = await temporaryRoot(t);
  const client = await connect(root, "history-trend-readonly");
  try {
    const list = await client.listTools();
    const trendTool = list.tools.find((tool) => tool.name === "audit.trends");
    assert.ok(trendTool);
    assert.equal(trendTool.annotations?.readOnlyHint, true);
    assert.equal(trendTool.annotations?.destructiveHint, false);
    assert.equal(trendTool.annotations?.openWorldHint, false);
    const ids = [];
    for (let i = 0; i < 3; i++) {
      const s = JSON.parse(snapshot(i));
      s.pages[0].seo_errors = i;
      s.pages[0].health_score = 98 - i * 8;
      const saved = await history(client, "save", { snapshotJson: JSON.stringify(s) });
      assert.notEqual(saved.isError, true);
      ids.push(saved.structuredContent.items[0].id);
    }
    const pathToHistory = path.join(root, ".mcp-validator", "audit-history.json");
    const before = await fs.readFile(pathToHistory);
    const result = await client.callTool({
      name: "audit.trends",
      arguments: { ids },
    });
    assert.equal(result.isError, undefined);
    assert.equal(result.structuredContent?.scope, "historical_compact_audit_versions_only");
    assert.equal(result.structuredContent?.source, "local_saved_ids");
    assert.equal(result.structuredContent?.versions_compared, 3);
    assert.equal(result.structuredContent?.comparable_transitions, 2);
    assert.equal(result.structuredContent?.total_regressed_page_transitions, 2);
    assert.equal(result.structuredContent?.complete_stable_cohort_pages, 1);
    assert.deepEqual(result.structuredContent?.historical_points.map((point) =>
      point.cohort_errors), [0, 1, 2]);
    assert.equal(result.structuredContent?.coverage_limited, true);
    assert(!JSON.stringify(result).includes("https://example.com/"));
    assert(!JSON.stringify(result).includes(ids[0]));
    assert.deepEqual(await fs.readFile(pathToHistory), before);

    const reversed = await client.callTool({
      name: "audit.trends",
      arguments: { ids: [...ids].reverse() },
    });
    assert.equal(reversed.isError, true);
    assert(!JSON.stringify(reversed).includes(ids[0]));
    const missing = await client.callTool({
      name: "audit.trends",
      arguments: { ids: [ids[0], "00000000-0000-4000-8000-000000000000"] },
    });
    assert.equal(missing.isError, true);
    assert.deepEqual(await fs.readFile(pathToHistory), before);
  } finally {
    await client.close();
  }
});

test("P2-02: real stdio manual regression preview reads saved history without changing a byte or sending alerts", {
  timeout: 90_000,
}, async (t) => {
  const root = await temporaryRoot(t);
  const client = await connect(root, "manual-regression-preview-no-send");
  try {
    const { tools } = await client.listTools();
    const tool = tools.find((entry) => entry.name === "audit.monitor");
    assert.ok(tool, "P2-02 audit.monitor must be discoverable");
    assert.equal(tool.annotations?.readOnlyHint, true);
    assert.equal(tool.annotations?.destructiveHint, false);
    assert.equal(tool.annotations?.openWorldHint, false);
    const ids = [];
    for (const errors of [0, 2]) {
      const data = JSON.parse(snapshot(1));
      data.pages[0].seo_errors = errors;
      data.pages[0].health_score = 98 - errors * 10;
      const result = await history(client, "save", { snapshotJson: JSON.stringify(data) });
      assert.notEqual(result.isError, true);
      ids.push(result.structuredContent.items[0].id);
    }
    const archive = path.join(root, ".mcp-validator", "audit-history.json");
    const before = await fs.readFile(archive);
    const result = await client.callTool({
      name: "audit.monitor",
      arguments: { ids, dry_run: true },
    });
    assert.notEqual(result.isError, true);
    assert.equal(result.structuredContent?.scope, "manual_sampled_regression_alert_preview_only");
    assert.equal(result.structuredContent?.source, "local_saved_ids");
    assert.equal(result.structuredContent?.status, "preview_ready");
    assert.equal(result.structuredContent?.candidate_count, 2);
    assert.equal(result.structuredContent?.notifications_sent, 0);
    assert.equal(result.structuredContent?.scheduler_enabled, false);
    assert.equal(result.structuredContent?.delivery_enabled, false);
    assert.equal(result.structuredContent?.external_integrations_used, false);
    assert.equal(result.structuredContent?.dry_run, true);
    assert(!JSON.stringify(result).includes(ids[0]));
    assert(!JSON.stringify(result).includes("https://example.com/"));
    assert.deepEqual(await fs.readFile(archive), before);
    const custom = await client.callTool({
      name: "audit.monitor",
      arguments: {
        ids, policy: { min_regressed_pages: 2, min_net_error_increase: 3 },
      },
    });
    assert.equal(custom.isError, undefined);
    assert.equal(custom.structuredContent?.status, "no_candidate");
    assert.equal(custom.structuredContent?.notifications_sent, 0);
    const denied = await client.callTool({
      name: "audit.monitor", arguments: { ids, dry_run: false },
    });
    assert.equal(denied.isError, true);
    const reversed = await client.callTool({
      name: "audit.monitor", arguments: { ids: [...ids].reverse() },
    });
    assert.equal(reversed.isError, true);
    assert.deepEqual(await fs.readFile(archive), before);
  } finally {
    await client.close();
  }
});
