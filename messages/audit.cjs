/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, run with `node messages/audit.cjs` */
/* Approximate remaining UI inventory, not a claim of complete translation coverage.
   Run: node messages/audit.cjs. Does not inspect user/catalog content. */
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');
const rows = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) { walk(file); continue; }
    if (!/\.tsx?$/.test(file) || /\.test\./.test(file)) continue;
    const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const sites = [];
    function visit(node) {
      if (ts.isJsxText(node) && /[A-Za-z]/.test(node.text)) sites.push(node.text.trim());
      if (ts.isJsxAttribute(node) && /^(aria-label|title|placeholder|alt)$/.test(node.name.getText(source)) && node.initializer && ts.isStringLiteral(node.initializer) && /[A-Za-z]/.test(node.initializer.text)) sites.push(node.initializer.text);
      ts.forEachChild(node, visit);
    }
    visit(source);
    if (sites.length) rows.push({ file, count: sites.length });
  }
}
walk('app'); walk('components');
console.log('| File | Remaining literal JSX text / accessible attributes |\n|---|---:|');
for (const row of rows.sort((a, b) => b.count - a.count)) console.log(`| ${row.file} | ${row.count} |`);
console.log(`\nTotal: ${rows.reduce((sum, row) => sum + row.count, 0)} candidate sites in ${rows.length} files.`);
console.log('Excludes dynamic strings, helper-generated labels, engine explanation templates, metadata, and catalog excerpts; requires human classification.');
