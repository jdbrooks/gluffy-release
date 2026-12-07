import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { parseGluffy, serializeGluffy } from '../src/native-file.js';
import { parseGliffy } from '../src/gliffy.js';

test('editor fixtures are genuine native v2 files with no source-format branding', async () => {
  const directory = new URL('../fixtures/', import.meta.url), names = await readdir(directory);
  assert.deepEqual(names.filter(name => name.endsWith('.gliffy')), []);
  const nativeNames = names.filter(name => name.endsWith('.gluffy'));
  assert.deepEqual(nativeNames.sort(), ['acceptance.gluffy', 'connector-hops.gluffy', 'connector-labels.gluffy', 'connector-obstacles.gluffy', 'layer-navigation.gluffy', 'print-pagination.gluffy', 'sample.gluffy']);
  for (const name of nativeNames) {
    const source = await readFile(new URL(name, directory), 'utf8'), doc = parseGluffy(source);
    assert.equal(JSON.parse(source).version, 2, name);
    assert.doesNotMatch(source, /gliffy/i, name);
    assert.deepEqual(parseGluffy(serializeGluffy(doc)), doc, name);
  }
});

test('legacy sample stays isolated as an explicit import fixture', async () => {
  const directory = new URL('../fixtures/imports/', import.meta.url);
  assert.deepEqual((await readdir(directory)).filter(name => name.endsWith('.gliffy')), ['sample.gliffy']);
  const source = await readFile(new URL('sample.gliffy', directory), 'utf8');
  assert.equal(JSON.parse(source).contentType, 'application/gliffy+json');
  assert.throws(() => parseGluffy(source), /Use Import/);
  assert.deepEqual(parseGluffy(serializeGluffy(parseGliffy(source))), parseGliffy(source));
});
