import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { parseGliffy, legacyDocumentCopy } from '../src/gliffy.js';
import { parseGluffy, serializeGluffy } from '../src/native-file.js';
import { listObjects, updateObject } from '../src/document.js';

// Local-only verifier. Outputs contain private diagram data: use an ignored directory.
const source = process.argv[2], destination = process.argv[3];
if (!source || !destination) throw new Error('Usage: node scripts/check-private-imports.mjs <private-export-directory> <ignored-output-directory>');
const directory = resolve(source), output = resolve(destination);
await mkdir(output, { recursive: true });
const files = (await readdir(directory)).filter(name => name.toLowerCase().endsWith('.gliffy')).sort();
if (!files.length) throw new Error('No .gliffy exports found in that directory.');
const reports = [];
function differences(a, b, path = '') {
  if (Object.is(a, b)) return [];
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return [path];
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap(key => differences(a[key], b[key], `${path}/${key}`));
}
for (const [index, name] of files.entries()) {
  const label = `sample-${String(index + 1).padStart(2, '0')}`;
  const text = await readFile(join(directory, name), 'utf8'), original = JSON.parse(text), doc = parseGliffy(text);
  const noOp = serializeGluffy(doc);
  assert.ok(isDeepStrictEqual(legacyDocumentCopy(parseGluffy(noOp)), original), `${label}: import/native no-op round trip changed source fields (private values omitted)`);
  await writeFile(join(output, `${label}.noop.gluffy`), noOp);
  const target = listObjects(doc).find(object => object.kind === 'rect' && object.parentId == null && !object.locked && object.raw.graphic?.type === 'Shape');
  if (!target) throw new Error(`${label}: no safely editable top-level rectangle was available`);
  const targetIndex = doc.stage.objects.indexOf(target.raw), labelIndex = target.raw.children?.findIndex(child => child.graphic?.type === 'Text');
  if (targetIndex < 0 || labelIndex == null || labelIndex < 0) throw new Error(`${label}: the chosen test shape has no existing label`);
  updateObject(doc, target.id, { text: 'Gluffy compatibility verification' });
  const afterText = legacyDocumentCopy(parseGluffy(serializeGluffy(doc)));
  const textChanges = differences(original, afterText);
  assert.deepEqual(textChanges, [`/stage/objects/${targetIndex}/children/${labelIndex}/graphic/Text/html`], `${label}: label edit changed unrelated fields`);
  const beforeMove = parseGluffy(serializeGluffy(doc));
  updateObject(doc, target.id, { x: target.x + 1 });
  const afterMove = parseGluffy(serializeGluffy(doc)), moveChanges = differences(beforeMove, afterMove);
  const permitted = new Set([`/stage/objects/${targetIndex}/x`]);
  for (const [lineIndex, object] of doc.stage.objects.entries()) {
    const line = object.graphic?.Line;
    if (!line) continue;
    for (const [name, type, pointIndex] of [['startConstraint', 'StartPositionConstraint', 0], ['endConstraint', 'EndPositionConstraint', line.controlPath.length - 1]]) {
      if (String(object.constraints?.[name]?.[type]?.nodeId) !== String(target.id)) continue;
      for (let coordinate = 0; coordinate < 2; coordinate++) permitted.add(`/stage/objects/${lineIndex}/graphic/Line/controlPath/${pointIndex}/${coordinate}`);
    }
  }
  assert.ok(moveChanges.every(path => permitted.has(path)), `${label}: movement changed unrelated fields: ${moveChanges.filter(path => !permitted.has(path)).join(', ')}`);
  const edited = serializeGluffy(doc);
  await writeFile(join(output, `${label}.edited.gluffy`), edited);
  const objects = listObjects(doc), kinds = {};
  for (const object of objects) kinds[object.kind] = (kinds[object.kind] || 0) + 1;
  const report = { sample: label, sourceSha256: createHash('sha256').update(text).digest('hex'), bytes: Buffer.byteLength(text), nativeVersion: JSON.parse(noOp).version, noOpStructurallyEqual: true, textChangedPaths: textChanges.length, movementChangedPaths: moveChanges.length, projectedKinds: kinds, browserReopen: 'not yet verified' };
  reports.push(report);
  console.log(JSON.stringify({ ...report, sourceSha256: undefined }));
}
await writeFile(join(output, 'report.json'), JSON.stringify(reports, null, 2) + '\n');
console.log('Private output copies and a verification report were saved locally; no originals were modified.');
