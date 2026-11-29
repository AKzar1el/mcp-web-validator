import fs from "node:fs";
import path from "node:path";

const [report, sourceRoot] = process.argv.slice(2);
if (!report || !sourceRoot) throw new Error("Usage: node scripts/check-coverage-scope.mjs REPORT SOURCE_ROOT");
const summary = JSON.parse(fs.readFileSync(report, "utf8"));
const root = path.resolve(sourceRoot);
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(file) : entry.isFile() && /\.(?:ts|tsx|js|mjs|cjs)$/.test(file) && !/\.(?:d|test|spec)\.[cm]?[jt]sx?$/.test(file) ? [file] : [];
  });
}
const expected = walk(root).sort();
if (!expected.length) throw new Error("No source files found.");
const entries = new Map(Object.entries(summary).filter(([key]) => key !== "total").map(([key, value]) => [path.resolve(key), value]));
const missing = expected.filter((file) => !entries.has(file));
const values = expected.filter((file) => entries.has(file)).map((file) => entries.get(file).statements);
if (values.some((v) => !v || !Number.isSafeInteger(v.total) || !Number.isSafeInteger(v.covered) || v.total < 0 || v.covered < 0 || v.covered > v.total)) throw new Error("Invalid statement coverage record.");
const counts = values.reduce((acc, v) => ({ total: acc.total + v.total, covered: acc.covered + v.covered }), { total: 0, covered: 0 });
const pct = counts.total ? (100 * counts.covered / counts.total).toFixed(2) : null;
console.log(JSON.stringify({ sourceRoot, filesExpected: expected.length, filesInReport: expected.length - missing.length, missing: missing.map((file) => path.relative(root, file)), measuredStatements: counts.total, coveredStatements: counts.covered, measuredSubsetPercent: pct }, null, 2));
if (missing.length || !counts.total) {
  console.error("Incomplete coverage inventory; do not use this subset as a complete statement coverage result.");
  process.exitCode = 1;
}
