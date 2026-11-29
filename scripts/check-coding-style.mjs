// Copyright (c) 2026 AKzar1el and Web Validator contributors
// SPDX-License-Identifier: MIT
import fs from "node:fs";
import path from "node:path";
import { parseSync } from "oxc-parser";

// Use the locked, open-source Oxc JS/TS parser; do not execute source files.
const roots = ["src", "chatgpt-plugin/src", "extensions/vscode/src", "test", "scripts"];
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(file) : entry.isFile() && /\.(?:ts|tsx|js|mjs|cjs)$/.test(file) && !file.endsWith(".d.ts") ? [file] : [];
  });
}
export function checkSource(file, source) {
  const parsed = parseSync(file, source);
  if (parsed.errors.length) {
    return parsed.errors.map((error) => `${file}: parse error: ${error.message}`);
  }
  const errors = [];
  const report = (node, message) => {
    const prefix = source.slice(0, node.start);
    const line = prefix.split("\n").length;
    const column = prefix.length - prefix.lastIndexOf("\n");
    errors.push(`${file}:${line}:${column}: ${message}`);
  };
  const isNull = (node) => node?.type === "NullLiteral" || (node?.type === "Literal" && node.value === null);
  const pending = [parsed.program];
  while (pending.length) {
    const node = pending.pop();
    if (Array.isArray(node)) {
      pending.push(...node);
      continue;
    }
    if (!node || typeof node !== "object") continue;
    if (node.type === "VariableDeclaration" && node.kind === "var") report(node, "Use block-scoped const or let, not var.");
    if (node.type === "DebuggerStatement") report(node, "Do not commit debugger statements.");
    if (node.type === "BinaryExpression" && ["==", "!="].includes(node.operator) && !isNull(node.left) && !isNull(node.right)) {
      report(node, "Use strict equality; loose null checks are allowed intentionally.");
    }
    for (const value of Object.values(node)) if (value && typeof value === "object") pending.push(value);
  }
  return errors;
}

if (process.argv.includes("--self-test")) {
  const cases = [
    ["const x = 1; let y = 2; if (x === y) {}", 0],
    ["var x = 1; debugger; if (x == 2) {}", 3],
    ["if (x == null || null != y) {}", 0],
    ["const source = 'var x = 1; debugger; x == y';", 0],
  ];
  for (const [source, count] of cases) {
    const actual = checkSource("fixture.ts", source).length;
    if (actual !== count) throw new Error(`Style fixture expected ${count}, got ${actual}`);
  }
  console.log("Coding style checker: all four fixtures passed.");
} else {
  const files = roots.flatMap(walk).sort();
  if (!files.length) throw new Error("No authored JS/TS files found.");
  const errors = files.flatMap((file) => checkSource(file, fs.readFileSync(file, "utf8")));
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exitCode = 1;
  } else console.log(`Coding style: ${files.length} authored JS/TS files checked.`);
}
