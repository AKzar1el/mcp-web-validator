// Copyright (c) 2026 AKzar1el and Web Validator contributors
// SPDX-License-Identifier: MIT
import fs from "node:fs";
import path from "node:path";
import { parseSync } from "oxc-parser";

const [report, sourceRoot, sharedRoot] = process.argv.slice(2);
if (!report || !sourceRoot) throw new Error("Usage: node scripts/check-coverage-scope.mjs REPORT SOURCE_ROOT [SHARED_SOURCE_ROOT]");
const summary = JSON.parse(fs.readFileSync(report, "utf8"));
const root = path.resolve(sourceRoot);
const shared = sharedRoot ? path.resolve(sharedRoot) : undefined;
function walk(dir) {
  if (fs.statSync(dir).isFile()) return [dir];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(file) : entry.isFile() && /\.(?:ts|tsx|js|mjs|cjs)$/.test(file) && !/\.(?:d|test|spec)\.[cm]?[jt]sx?$/.test(file) ? [file] : [];
  });
}
const expected = walk(root).sort();
if (!expected.length) throw new Error("No source files found.");
const entries = new Map(Object.entries(summary).filter(([key]) => key !== "total").map(([key, value]) => [path.resolve(key), value]));

// A pure re-export adapter has no independently executable statements.
// Require a parsed, declaration-free module whose every export points to an
// existing authored source file in the separately measured shared inventory.
// Never exempt a file containing imports, initializers, functions or other code.
const sharedFiles = new Set(shared ? walk(shared) : []);
function sharedAdapter(file) {
  if (!shared) return undefined;
  const { program, errors } = parseSync(file, fs.readFileSync(file, "utf8"));
  if (errors.length || !program.body.length) return undefined;
  const targets = new Set();
  for (const node of program.body) {
    if (node.type !== "ExportNamedDeclaration" || node.declaration || !node.source ||
        typeof node.source.value !== "string" || !node.source.value.startsWith(".")) return undefined;
    const base = path.resolve(path.dirname(file), node.source.value);
    const candidates = [base, base.replace(/\.js$/, ".ts"), base + ".ts"];
    const target = candidates.find((candidate) => sharedFiles.has(candidate));
    if (!target) return undefined;
    targets.add(path.relative(shared, target));
  }
  return [...targets].sort();
}
const adapters = [];
const missing = [];
for (const file of expected) {
  if (entries.has(file)) continue;
  const targets = sharedAdapter(file);
  if (targets) adapters.push({ file: path.relative(root, file), sharedSources: targets });
  else missing.push(file);
}
const values = expected.filter((file) => entries.has(file)).map((file) => entries.get(file).statements);
if (values.some((v) => !v || !Number.isSafeInteger(v.total) || !Number.isSafeInteger(v.covered) || v.total < 0 || v.covered < 0 || v.covered > v.total)) throw new Error("Invalid statement coverage record.");
const counts = values.reduce((acc, v) => ({ total: acc.total + v.total, covered: acc.covered + v.covered }), { total: 0, covered: 0 });
const pct = counts.total ? (100 * counts.covered / counts.total).toFixed(2) : null;
const branches = expected.filter((file) => entries.has(file)).map((file) => entries.get(file).branches);
if (branches.some((v) => !v || !Number.isSafeInteger(v.total) || !Number.isSafeInteger(v.covered) || v.total < 0 || v.covered < 0 || v.covered > v.total)) throw new Error("Invalid branch coverage record.");
const branchCounts = branches.reduce((acc, v) => ({ total: acc.total + v.total, covered: acc.covered + v.covered }), { total: 0, covered: 0 });
const branchPct = branchCounts.total ? (100 * branchCounts.covered / branchCounts.total).toFixed(2) : null;
function largestGaps(metric) {
  return expected.filter((file) => entries.has(file)).map((file) => {
    const entry = entries.get(file)[metric];
    return { file: path.relative(root, file), uncovered: entry.total - entry.covered, total: entry.total };
  }).filter((entry) => entry.uncovered > 0).sort((a, b) => b.uncovered - a.uncovered || a.file.localeCompare(b.file)).slice(0, 12);
}
console.log(JSON.stringify({ sourceRoot, filesExpected: expected.length, filesInReport: values.length, pureSharedAdapters: adapters, missing: missing.map((file) => path.relative(root, file)), measuredStatements: counts.total, coveredStatements: counts.covered, measuredSubsetPercent: pct, measuredBranches: branchCounts.total, coveredBranches: branchCounts.covered, measuredBranchPercent: branchPct, largestStatementGaps: largestGaps("statements"), largestBranchGaps: largestGaps("branches") }, null, 2));
if (missing.length || !counts.total) {
  console.error("Incomplete coverage inventory; do not use this subset as a complete statement coverage result.");
  process.exitCode = 1;
}
