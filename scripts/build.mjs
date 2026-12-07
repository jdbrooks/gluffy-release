import { cp, mkdir, rm, access, readFile, readdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseGliffy } from '../src/gliffy.js';
import { parseGluffy } from '../src/native-file.js';
for (const path of ['index.html', 'src/editor.js', 'src/menubar.js', 'src/formatting-toolbar.js', 'src/connector-toolbar.js', 'src/drawing-defaults.js', 'src/colour-picker.js', 'src/text-background.js', 'src/palette.js', 'src/styles.css', 'src/gliffy.js', 'src/document.js', 'src/document-json.js', 'src/native-file.js', 'src/native-identifiers.js', 'src/operations.js', 'src/connectors.js', 'src/connector-labels.js', 'src/routing.js', 'src/line-hops.js', 'src/libraries.js', 'src/formats.js', 'src/richtext.js', 'src/inline-formatting.js', 'src/toolbar-overflow.js', 'src/web-links.js', 'src/workspace.js', 'src/custom-libraries.js', 'src/custom-library-ui.js', 'src/printing.js', 'src/print-ui.js', 'src/exporting.js', 'src/export-ui.js', 'fixtures/imports/sample.gliffy', 'fixtures/sample.gluffy']) {
  await access(new URL('../' + path, import.meta.url));
}
for (const path of ['src/editor.js', 'src/menubar.js', 'src/formatting-toolbar.js', 'src/connector-toolbar.js', 'src/drawing-defaults.js', 'src/colour-picker.js', 'src/text-background.js', 'src/palette.js', 'src/resize.js', 'src/mindmap.js', 'src/gliffy.js', 'src/document.js', 'src/document-json.js', 'src/native-file.js', 'src/native-identifiers.js', 'src/operations.js', 'src/connectors.js', 'src/connector-labels.js', 'src/routing.js', 'src/line-hops.js', 'src/libraries.js', 'src/formats.js', 'src/richtext.js', 'src/inline-formatting.js', 'src/toolbar-overflow.js', 'src/web-links.js', 'src/workspace.js', 'src/custom-libraries.js', 'src/custom-library-ui.js', 'src/printing.js', 'src/print-ui.js', 'src/exporting.js', 'src/export-ui.js']) {
  execFileSync(process.execPath, ['--check', fileURLToPath(new URL('../' + path, import.meta.url))]);
}
parseGliffy(await readFile(new URL('../fixtures/imports/sample.gliffy', import.meta.url), 'utf8'));
for (const name of await readdir(new URL('../fixtures/', import.meta.url))) {
  if (name.endsWith('.gliffy')) throw new Error('Legacy import fixtures belong in fixtures/imports/.');
  if (name.endsWith('.gluffy')) parseGluffy(await readFile(new URL('../fixtures/' + name, import.meta.url), 'utf8'));
}
const dest = new URL('../dist/', import.meta.url);
await rm(dest, { recursive: true, force: true });
await mkdir(dest, { recursive: true });
for (const path of ['index.html', 'src', 'fixtures']) {
  await cp(new URL('../' + path, import.meta.url), new URL(path, dest), { recursive: true });
}
await cp(new URL('../public/', import.meta.url), dest, { recursive: true });
const project = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
let commit = null, dirty = null;
try { const cwd=fileURLToPath(new URL('../', import.meta.url));commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' }).trim();dirty=!!execFileSync('git',['status','--porcelain'],{cwd,encoding:'utf8'}).trim(); } catch { /* Source archives need not include Git. */ }
await writeFile(new URL('version.json', dest), JSON.stringify({ app: 'gluffy', version: project.version, commit, dirty, builtAt: new Date().toISOString() }, null, 2) + '\n');
console.log('Built static app in dist/');
