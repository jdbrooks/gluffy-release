import test from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addShape, addConnector, parseDocument, serializeDocument } from '../src/document.js';
import { createTemplate, insertLibraryShape } from '../src/libraries.js';
import { addLayer, setLayerProperties, groupObjects, duplicateObjects, deleteObjects, setObjectStyles, editableObjects } from '../src/operations.js';
import { addMindmapNode, navigateMindmap, isMindmapNode, mindmapActionState } from '../src/mindmap.js';

const raw = (doc, id) => doc.stage.objects.find(o => String(o.id) === String(id));
const parent = (doc, id) => doc.stage.objects.find(o => String(o.constraints?.endConstraint?.EndPositionConstraint?.nodeId) === String(id))?.constraints.startConstraint.StartPositionConstraint.nodeId;
function fixture() { const doc = createDocument(), root = insertLibraryShape(doc, 'mindmap-central', { x: 400, y: 300 }); return { doc, root }; }

for (const direction of ['left', 'right', 'up', 'down']) test(`mindmap creates a connected child ${direction}, preserving existing raw objects`, () => {
  const { doc, root } = fixture(); doc.vendor = { opaque: ['untouched'] }; raw(doc, root).future = { keep: true };
  const before = structuredClone(doc), child = addMindmapNode(doc, root, { direction });
  assert.equal(parent(doc, child), root); assert.equal(raw(doc, child).gluffy.shapeId, 'mindmap-topic');
  assert.deepEqual(doc.stage.objects.slice(0, before.stage.objects.length), before.stage.objects);
  assert.deepEqual(doc.embeddedResources, before.embeddedResources); assert.deepEqual(doc.vendor, before.vendor);
  assert.equal(doc.stage.objects.length, before.stage.objects.length + 2);
  const r = raw(doc, root), c = raw(doc, child);
  assert.ok(direction === 'left' ? c.x + c.width < r.x : direction === 'right' ? c.x > r.x + r.width : direction === 'up' ? c.y + c.height < r.y : c.y > r.y + r.height);
  assert.deepEqual(parseDocument(serializeDocument(doc)), doc);
});

test('siblings keep their common parent and copy only safe appearance', () => {
  const { doc, root } = fixture(), child = addMindmapNode(doc, root);
  setObjectStyles(doc, [child], { fill: '#123456', fontFamily: 'Georgia', fontSize: 22 });
  Object.assign(raw(doc, child).gluffy, { note: 'imported note', link: 'https://example.com/' });
  const sibling = addMindmapNode(doc, child, { relation: 'sibling', direction: 'down' });
  assert.equal(parent(doc, sibling), root); assert.equal(raw(doc, sibling).graphic.Shape.fillColor, '#123456');
  assert.equal(raw(doc, sibling).gluffy.style.fontFamily, 'Georgia'); assert.equal(raw(doc, sibling).gluffy.style.fontSize, 22);
  assert.equal(raw(doc, sibling).gluffy.note, undefined); assert.equal(raw(doc, sibling).gluffy.link, undefined);
  assert.equal(navigateMindmap(doc, child, 'down'), sibling); assert.equal(navigateMindmap(doc, sibling, 'up'), child);
  assert.equal(navigateMindmap(doc, child, 'left'), root); assert.equal(navigateMindmap(doc, root, 'right'), child);
});

test('existing template topology is usable without migration or metadata rewrites', () => {
  const doc = createTemplate('mindmap'), before = structuredClone(doc), root = doc.stage.objects.find(o => o.gluffy?.shapeId === 'mindmap-central').id;
  const right = navigateMindmap(doc, root, 'right'); assert.ok(right != null); assert.deepEqual(doc, before);
  const id = addMindmapNode(doc, right, { relation: 'sibling', direction: 'down' }); assert.equal(parent(doc, id), root);
  assert.deepEqual(doc.stage.objects.slice(0, before.stage.objects.length), before.stage.objects);
  assert.deepEqual(doc.embeddedResources, before.embeddedResources);
});

test('new objects use the parent layer and preserve every active layer flag', () => {
  const { doc, root } = fixture(), originalLayer = raw(doc, root).layerId, other = addLayer(doc, 'Other');
  setLayerProperties(doc, other, { active: true, locked: true });
  const layers = structuredClone(doc.stage.layers), id = addMindmapNode(doc, root);
  assert.deepEqual(doc.stage.layers, layers);
  const node = raw(doc, id); assert.equal(node.layerId, originalLayer); assert.equal(node.children[0].layerId, originalLayer);
  assert.equal(doc.stage.objects.at(-1).layerId, originalLayer);
});

test('placement clears existing and rotated shapes without moving them', () => {
  const { doc, root } = fixture(), obstacle = addShape(doc, 'rect', { x: 670, y: 270, width: 200, height: 180 }); raw(doc, obstacle).rotation = 45;
  const before = structuredClone(doc), one = addMindmapNode(doc, root), two = addMindmapNode(doc, root);
  const a = raw(doc, one), b = raw(doc, two); assert.ok(a.x > 900); assert.ok(b.x > a.x + a.width);
  assert.deepEqual(doc.stage.objects.slice(0, before.stage.objects.length), before.stage.objects);
});

test('root sibling and invalid arguments fail atomically', () => {
  const { doc, root } = fixture();
  for (const options of [{ relation: 'sibling' }, { relation: 'other' }, { direction: 'diagonal' }]) {
    const before = serializeDocument(doc); assert.throws(() => addMindmapNode(doc, root, options)); assert.equal(serializeDocument(doc), before);
  }
  assert.throws(() => navigateMindmap(doc, root, 'diagonal'), /Choose/);
});

for (const mode of ['locked', 'hidden', 'locked layer', 'hidden layer', 'unsupported', 'grouped', 'missing layer']) test(`mindmap ${mode} source is guarded atomically`, () => {
  const { doc, root } = fixture();
  if (mode === 'locked') raw(doc, root).lockShape = true;
  if (mode === 'hidden') raw(doc, root).hidden = true;
  if (mode === 'locked layer') doc.stage.layers[0].locked = true;
  if (mode === 'hidden layer') doc.stage.layers[0].visible = false;
  if (mode === 'unsupported') raw(doc, root).graphic.Shape.tid = 'vendor-unknown';
  if (mode === 'grouped') groupObjects(doc, [root, addShape(doc, 'rect')]);
  if (mode === 'missing layer') raw(doc, root).layerId = 'missing';
  const before = serializeDocument(doc); assert.throws(() => addMindmapNode(doc, root), /top-level|layer/); assert.equal(serializeDocument(doc), before);
});

test('locked or hidden parent prevents sibling insertion but navigation never mutates', () => {
  for (const mode of ['locked', 'hidden']) {
    const { doc, root } = fixture(), child = addMindmapNode(doc, root); raw(doc, root)[mode === 'locked' ? 'lockShape' : 'hidden'] = true;
    const before = serializeDocument(doc); assert.throws(() => addMindmapNode(doc, child, { relation: 'sibling' }), /visible, unlocked/);
    assert.equal(navigateMindmap(doc, child, 'left'), mode === 'hidden' ? null : root); assert.equal(serializeDocument(doc), before);
  }
});

for (const mode of ['cycle', 'multiple parents']) test(`mindmap rejects ${mode} without changing the raw graph`, () => {
  const { doc, root } = fixture(), child = addMindmapNode(doc, root);
  if (mode === 'cycle') addConnector(doc, child, root);
  else addConnector(doc, insertLibraryShape(doc, 'mindmap-central', { x: 100, y: 100 }), child);
  const before = serializeDocument(doc);
  assert.throws(() => addMindmapNode(doc, child), mode === 'cycle' ? /cycle/ : /multiple parents/);
  assert.throws(() => navigateMindmap(doc, child, 'left')); assert.equal(serializeDocument(doc), before);
});

test('unrelated malformed graphs, unknown objects, resources and prototype-like fields survive insertion', () => {
  const { doc, root } = fixture(), a = insertLibraryShape(doc, 'mindmap-topic', { x: 2000, y: 100 }), b = insertLibraryShape(doc, 'mindmap-topic', { x: 2400, y: 100 });
  addConnector(doc, a, b); addConnector(doc, b, a);
  doc.stage.objects.push({ id: 'unknown', x: 3000, y: 3000, graphic: { type: 'VendorFuture', data: { keep: true } } });
  Object.defineProperty(doc, '__proto__', { value: { data: true }, writable: true, enumerable: true, configurable: true });
  const before = structuredClone(doc); addMindmapNode(doc, root);
  assert.deepEqual(doc.stage.objects.slice(0, before.stage.objects.length), before.stage.objects);
  assert.deepEqual(doc.embeddedResources, before.embeddedResources); assert.deepEqual(doc.__proto__, { data: true }); assert.equal(Object.getPrototypeOf(doc), Object.prototype);
});

test('duplicate and delete keep the normal connector hierarchy usable after reopen', () => {
  const { doc, root } = fixture(), child = addMindmapNode(doc, root), connector = doc.stage.objects.at(-1).id;
  const copied = duplicateObjects(doc, [root, child, connector]), copyRoot = copied.find(id => raw(doc, id)?.gluffy?.shapeId === 'mindmap-central');
  const reopened = parseDocument(serializeDocument(doc)), extra = addMindmapNode(reopened, copyRoot); assert.equal(parent(reopened, extra), copyRoot);
  deleteObjects(reopened, [extra]); assert.equal(raw(reopened, extra), undefined); assert.equal(parent(reopened, extra), undefined);
  assert.ok(navigateMindmap(reopened, copyRoot, 'right') != null);
});

test('navigation stays within direct family, skips hidden nodes and leaves document untouched', () => {
  const { doc, root } = fixture(), child = addMindmapNode(doc, root), grandchild = addMindmapNode(doc, child);
  assert.equal(navigateMindmap(doc, root, 'right'), child); raw(doc, child).hidden = true;
  const before = serializeDocument(doc); assert.equal(navigateMindmap(doc, root, 'right'), null); assert.notEqual(navigateMindmap(doc, root, 'right'), grandchild); assert.equal(serializeDocument(doc), before);
  assert.equal(isMindmapNode(editableObjects(doc).find(o => o.id === root)), true); assert.equal(isMindmapNode({ gluffy: { shapeId: 'mindmap-topic' }, graphic: { type: 'Line' } }), false);
});

test('documents without layer metadata retain their format and support string IDs', () => {
  const { doc, root } = fixture(); delete doc.stage.layers; raw(doc, root).id = 'root';
  const id = addMindmapNode(doc, 'root'); assert.equal(parent(doc, id), 'root'); assert.equal(doc.stage.layers, undefined);
  assert.equal(raw(doc, id).layerId, raw(doc, 'root').layerId); assert.equal(doc.stage.objects.at(-1).layerId, raw(doc, 'root').layerId);
  assert.equal(navigateMindmap(doc, String(id), 'left'), 'root');
});

test('supporting-note siblings retain their node type and the same parent', () => {
  const { doc, root } = fixture(), note = insertLibraryShape(doc, 'mindmap-note', { x: 800, y: 300 }); addConnector(doc, root, note);
  const sibling = addMindmapNode(doc, note, { relation: 'sibling' }); assert.equal(raw(doc, sibling).gluffy.shapeId, 'mindmap-note'); assert.equal(parent(doc, sibling), root);
});

test('self-loop and out-of-range placement fail without partial additions', () => {
  const { doc, root } = fixture();
  doc.stage.objects.push({ id: 500, graphic: { type: 'Line', Line: { controlPath: [[0, 0], [1, 1]] } }, constraints: { startConstraint: { StartPositionConstraint: { nodeId: root } }, endConstraint: { EndPositionConstraint: { nodeId: root } } } });
  const before = serializeDocument(doc); assert.throws(() => addMindmapNode(doc, root), /cycle/); assert.equal(serializeDocument(doc), before);
  doc.stage.objects.pop(); raw(doc, root).x = 1e7 - 200; const edge = serializeDocument(doc); assert.throws(() => addMindmapNode(doc, root), /Geometry/); assert.equal(serializeDocument(doc), edge);
});


test('menu eligibility distinguishes root and child actions without changing the document', () => {
  const { doc, root } = fixture(), child = addMindmapNode(doc, root);
  doc.vendor = { opaque: ['preserve'] }; raw(doc, child).future = { keep: true };
  const before = structuredClone(doc);
  assert.deepEqual(mindmapActionState(doc, root), { enabled: true, reason: '' });
  const sibling = mindmapActionState(doc, root, 'sibling');
  assert.equal(sibling.enabled, false); assert.match(sibling.reason, /root has no sibling/i);
  for (const relation of ['child', 'sibling']) assert.deepEqual(mindmapActionState(doc, child, relation), { enabled: true, reason: '' });
  assert.deepEqual(doc, before);
});

for (const mode of ['locked', 'hidden', 'missing layer']) test(`menu sibling eligibility rejects a ${mode} parent without mutation`, () => {
  const { doc, root } = fixture(), child = addMindmapNode(doc, root);
  if (mode === 'missing layer') raw(doc, root).layerId = 'missing';
  else raw(doc, root)[mode === 'locked' ? 'lockShape' : 'hidden'] = true;
  const before = structuredClone(doc), state = mindmapActionState(doc, child, 'sibling');
  assert.equal(state.enabled, false);
  assert.match(state.reason, mode === 'missing layer' ? /layer/ : /visible, unlocked/);
  assert.deepEqual(mindmapActionState(doc, child, 'child'), { enabled: true, reason: '' });
  assert.deepEqual(doc, before);
});

for (const mode of ['cycle', 'multiple parents']) test(`menu eligibility reports ${mode} for both actions without mutation`, () => {
  const { doc, root } = fixture(), child = addMindmapNode(doc, root);
  if (mode === 'cycle') addConnector(doc, child, root);
  else addConnector(doc, insertLibraryShape(doc, 'mindmap-central', { x: 100, y: 100 }), child);
  const before = structuredClone(doc);
  for (const relation of ['child', 'sibling']) {
    const state = mindmapActionState(doc, child, relation);
    assert.equal(state.enabled, false); assert.match(state.reason, mode === 'cycle' ? /cycle/ : /multiple parents/);
  }
  assert.deepEqual(doc, before);
});
