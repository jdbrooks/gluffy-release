import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { legacyDocumentCopy } from '../src/gliffy.js';
import { parseGluffy } from '../src/native-file.js';

// Keep legacy import coverage broad without storing native editor examples in
// an import format. The dedicated source fixture also guards real legacy syntax.
export async function importFixtureCases() {
  const directory = new URL('../fixtures/', import.meta.url), cases = [];
  const names = (await readdir(new URL('imports/', directory))).filter(name => name.endsWith('.gliffy'));
  assert.ok(names.length, 'At least one dedicated legacy import fixture is required');
  for (const name of names) cases.push({ name, source: await readFile(new URL('imports/' + name, directory), 'utf8') });
  for (const name of (await readdir(directory)).filter(name => name.endsWith('.gluffy'))) {
    const doc = parseGluffy(await readFile(new URL(name, directory), 'utf8'));
    cases.push({ name: name.replace(/\.gluffy$/, '.gliffy'), source: JSON.stringify(legacyDocumentCopy(doc)) });
  }
  return cases;
}
