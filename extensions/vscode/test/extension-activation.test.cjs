// Copyright (c) 2026 AKzar1el and Web Validator contributors
// SPDX-License-Identifier: MIT
const { test } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

function document(languageId = "html", text = '<!doctype html><html><head><meta name="robots" content="noindex"></head><body></body></html>') {
  return { languageId, uri: "fixture:" + languageId, getText: () => text, positionAt: offset => offset };
}
function harness({ onSave = true, visible = [], reviewFailure = false } = {}) {
  const commands = new Map();
  const handlers = new Map();
  const diagnostics = new Map();
  const statuses = [];
  const register = (map, name) => fn => { map.set(name, fn); return { dispose() {} }; };
  const collection = {
    set(uri, values) { diagnostics.set(uri, values); },
    delete(uri) { diagnostics.delete(uri); },
    clear() { diagnostics.clear(); },
    dispose() {},
  };
  const vscode = {
    DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2 },
    Range: class { constructor(start, end) { this.start = start; this.end = end; } },
    Diagnostic: class { constructor(range, message, severity) { Object.assign(this, { range, message, severity }); } },
    languages: { createDiagnosticCollection(name) { assert.equal(name, "digestseo"); return collection; } },
    workspace: {
      getConfiguration(name) {
        assert.equal(name, "digestseoWebValidator");
        return { get(key, fallback) { return key === "onSave" ? onSave : fallback; } };
      },
      onDidSaveTextDocument: register(handlers, "save"),
      onDidOpenTextDocument: register(handlers, "open"),
      onDidChangeTextDocument: register(handlers, "change"),
      onDidCloseTextDocument: register(handlers, "close"),
    },
    commands: { registerCommand(name, fn) { commands.set(name, fn); return { dispose() {} }; } },
    window: { activeTextEditor: undefined, visibleTextEditors: visible.map(doc => ({ document: doc })), setStatusBarMessage(message) { statuses.push(message); } },
  };
  const entry = require.resolve("../dist/extension.cjs");
  const previous = Module._load;
  delete require.cache[entry];
  let extension;
  try {
    Module._load = function (request, parent, isMain) {
      if (request === "vscode") return vscode;
      if (reviewFailure && request === "./review.cjs" && parent?.filename === entry) {
        return { reviewDocument() { throw new Error("isolated test failure"); } };
      }
      return previous.call(this, request, parent, isMain);
    };
    extension = require(entry);
  } finally {
    Module._load = previous;
    delete require.cache[entry];
  }
  const context = { subscriptions: [] };
  extension.activate(context);
  assert.equal(context.subscriptions.length, 7);
  return { vscode, commands, handlers, diagnostics, statuses };
}

test("activation registers commands and listeners; HTML reviews create bounded diagnostics", () => {
  const html = document();
  const txt = document("plaintext");
  const h = harness({ visible: [html, txt] });
  const findings = h.diagnostics.get(html.uri);
  assert.ok(findings.some(item => item.code === "declared_noindex" && item.source === "DigestSEO"));
  assert.ok(findings.every(item => item.range.start >= 0 && item.range.end <= html.getText().length));
  assert.equal(h.diagnostics.has(txt.uri), false);
  h.handlers.get("change")({ document: html });
  assert.equal(h.diagnostics.has(html.uri), false);
  h.handlers.get("open")(html);
  assert.ok(h.diagnostics.has(html.uri));
  h.handlers.get("close")(html);
  assert.equal(h.diagnostics.has(html.uri), false);
  h.handlers.get("save")(html);
  assert.ok(h.diagnostics.has(html.uri));
  h.commands.get("digestseoWebValidator.clear")();
  assert.equal(h.diagnostics.size, 0);
});

test("manual review works when automatic review is disabled", () => {
  const html = document();
  const h = harness({ onSave: false, visible: [html] });
  assert.equal(h.diagnostics.has(html.uri), false);
  h.commands.get("digestseoWebValidator.review")();
  assert.match(h.statuses.at(-1), /open an HTML document/i);
  h.vscode.window.activeTextEditor = { document: html };
  h.commands.get("digestseoWebValidator.review")();
  assert.ok(h.diagnostics.has(html.uri));
  assert.match(h.statuses.at(-1), /local review observation/);
  h.handlers.get("save")(html);
  assert.equal(h.diagnostics.has(html.uri), false);
});

test("review failures produce a neutral diagnostic instead of propagating", () => {
  const html = document();
  const h = harness({ reviewFailure: true, visible: [html] });
  const findings = h.diagnostics.get(html.uri);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].code, "review_failed");
  assert.equal(findings[0].severity, h.vscode.DiagnosticSeverity.Information);
});
