import test from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addShape, addConnector, duplicateObject, updateObject, parseDocument, serializeDocument, listObjects } from '../src/document.js';

test('allocating after the largest safe imported ID falls back to an available safe integer', () => {
  const doc = createDocument();
  const original = addShape(doc, 'rect');
  doc.stage.objects.find(object => object.id === original).id = Number.MAX_SAFE_INTEGER;
  const id = addShape(doc, 'ellipse');
  assert.equal(id, 1);
  assert.ok(Number.isSafeInteger(id));
  assert.doesNotThrow(() => parseDocument(serializeDocument(doc)));
});

test('a maximum nodeIndex falls back without colliding with numeric string IDs', () => {
  const doc = createDocument();
  addShape(doc, 'rect');
  doc.stage.objects[0].id = '1';
  doc.stage.objects[0].children[0].id = '2';
  doc.stage.nodeIndex = Number.MAX_SAFE_INTEGER;
  const id = addShape(doc, 'diamond');
  assert.equal(id, 3);
  assert.ok(Number.isSafeInteger(doc.stage.nodeIndex));
  assert.doesNotThrow(() => parseDocument(serializeDocument(doc)));
});

test('duplicating a maximum-ID shape reserves distinct IDs for all descendants', () => {
  const doc = createDocument();
  addShape(doc, 'rect');
  doc.stage.objects[0].id = Number.MAX_SAFE_INTEGER;
  const id = duplicateObject(doc, String(Number.MAX_SAFE_INTEGER));
  const copied = doc.stage.objects.find(object => object.id === id);
  assert.ok(Number.isSafeInteger(id));
  assert.notEqual(copied.children[0].id, id);
  assert.doesNotThrow(() => parseDocument(serializeDocument(doc)));
});

test('fractional imported IDs do not produce fractional generated IDs', () => {
  const doc = createDocument();
  addShape(doc, 'rect');
  doc.stage.objects[0].id = 100.5;
  doc.stage.nodeIndex = 100.5;
  const id = addShape(doc, 'diamond');
  assert.ok(Number.isSafeInteger(id));
  assert.notEqual(id, 100.5);
  assert.doesNotThrow(() => parseDocument(serializeDocument(doc)));
});

test('zero and string endpoint IDs resolve and attached endpoints follow movement', () => {
  const doc = createDocument();
  addShape(doc, 'rect', { x: 20, y: 30, width: 100, height: 80 });
  const target = addShape(doc, 'ellipse', { x: 320, y: 30, width: 100, height: 80 });
  doc.stage.objects[0].id = 0;
  doc.stage.objects[1].id = String(target);
  const line = addConnector(doc, '0', target);
  const raw = doc.stage.objects.find(object => object.id === line);
  assert.equal(raw.constraints.startConstraint.StartPositionConstraint.nodeId, 0);
  assert.equal(raw.constraints.endConstraint.EndPositionConstraint.nodeId, String(target));
  const before = listObjects(doc).find(object => object.id === line).points[0];
  updateObject(doc, 0, { x: 60 });
  const after = listObjects(doc).find(object => object.id === line).points[0];
  assert.equal(after[0] - before[0], 40);
  assert.doesNotThrow(() => parseDocument(serializeDocument(doc)));
});
