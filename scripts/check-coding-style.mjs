import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

// Use the existing, locked TypeScript compiler API rather than introducing a
// second parser or executing project source. Check authored JS/TS only.
const roots = ["src", "chatgpt-plugin/src", "extensions/vscode/src", "test", "scripts"];
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(file) : entry.isFile() && /\.(?:ts|tsx|js|mjs|cjs)$/.test(file) && !file.endsWith(".d.ts") ? [file] : [];
  });
}
export function checkSource(file, source) {
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const errors = [];
  const report = (node, message) => {
    const pos = ast.getLineAndCharacterOfPosition(node.getStart(ast));
    errors.push(`${file}:${pos.line + 1}:${pos.character + 1}: ${message}`);
  };
  function visit(node) {
    if (ts.isVariableDeclarationList(node) && !(node.flags & ts.NodeFlags.BlockScoped)) {
      report(node, "Use block-scoped const or let, not var.");
    }
    if (ts.isDebuggerStatement(node)) report(node, "Do not commit debugger statements.");
    if (ts.isBinaryExpression(node) &&
        (node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsToken ||
         node.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsToken) &&
        node.left.kind !== ts.SyntaxKind.NullKeyword &&
        node.right.kind !== ts.SyntaxKind.NullKeyword) {
      report(node.operatorToken, "Use strict equality; loose null checks are allowed intentionally.");
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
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
