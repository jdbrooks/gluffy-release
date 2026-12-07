import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDocument, parseDocument, serializeDocument, listObjects,
  addShape, updateObject, deleteObject, duplicateObject, addConnector,
} from '../src/document.js';

function diagram() {
  const doc = createDocument();
  const first = addShape(doc, 'rect', { x: 40, y: 60, width: 160, height: 80, text: 'Start', fill: '#ffffff', stroke: '#334155' });
  const second = addShape(doc, 'ellipse', { x: 360, y: 60, width: 140, height: 90, text: 'Finish', fill: '#d1fae5', stroke: '#047857' });
  return { doc, first, second };
}

function object(doc, id) {
  const result = listObjects(doc).find(item => item.id === id);
  assert.ok(result, `Object ${id} must be projected`);
  return result;
}

test('new documents support a native JSON save and reopen', () => {
  const { doc, first, second } = diagram();
  const saved = serializeDocument(doc);
  const reopened = parseDocument(saved);
  assert.deepEqual(reopened, doc);
  assert.equal(object(reopened, first).text, 'Start');
  assert.equal(object(reopened, second).kind, 'ellipse');
  assert.equal(object(reopened, first).x, 40);
  assert.equal(object(reopened, first).width, 160);
});

test('a no-op open/save preserves unknown metadata, resources and nested JSON exactly', () => {
  const { doc, first } = diagram();
  doc.futureVersion = { feature: [false, null, 3.5, { unusual: '留存' }] };
  doc.embeddedResources = [{ id: 'future-resource', data: 'data:image/png;base64,AA==', opaque: { keep: true } }];
  doc.stage.futureSettings = { grid: 'future-grid', enabled: false };
  const raw = object(doc, first).raw;
  raw.futureObjectData = { ports: [{ name: 'left', ratio: 0.5 }], empty: [] };
  raw.graphic.futureGraphicData = { path: ['M', 0, 0], mode: 99 };
  doc.stage.objects.push({ id: 987654, uid: 'vendor.future.stencil', x: 600, y: 200, width: 120, height: 80, graphic: { type: 'FutureGraphic', FutureGraphic: { binary: 'opaque' } }, future: { preserve: ['a', 'b'] } });
  const original = structuredClone(doc);
  assert.deepEqual(parseDocument(serializeDocument(parseDocument(JSON.stringify(doc)))), original);
});

test('editing a supported shape preserves unknown fields on that object and its document', () => {
  const { doc, first, second } = diagram();
  doc.custom = { audit: ['keep'], revision: 12 };
  const raw = object(doc, first).raw;
  raw.custom = { nested: { preserve: true } };
  raw.graphic.custom = { feature: 'keep' };
  const otherBefore = structuredClone(object(doc, second).raw);
  updateObject(doc, first, { x: 100, y: 120, width: 200, height: 90, text: 'Changed', fill: '#abcdef', stroke: '#123456', strokeWidth: 3 });
  const reopened = parseDocument(serializeDocument(doc));
  const changed = object(reopened, first);
  assert.equal(changed.x, 100);
  assert.equal(changed.y, 120);
  assert.equal(changed.width, 200);
  assert.equal(changed.height, 90);
  assert.equal(changed.text, 'Changed');
  assert.equal(changed.fill, '#abcdef');
  assert.equal(changed.stroke, '#123456');
  assert.equal(changed.strokeWidth, 3);
  assert.deepEqual(changed.raw.custom, { nested: { preserve: true } });
  assert.deepEqual(changed.raw.graphic.custom, { feature: 'keep' });
  assert.deepEqual(reopened.custom, { audit: ['keep'], revision: 12 });
  assert.deepEqual(object(reopened, second).raw, otherBefore);
});

test('unsupported stencil data remains visible and survives supported edits elsewhere', () => {
  const { doc, first } = diagram();
  const unknown = { id: 998877, uid: 'vendor.custom.Shape', x: 400, y: 250, width: 90, height: 60, graphic: { type: 'Unreleased', Unreleased: { payload: '<svg onload="alert(1)">' } }, plugin: { secret: [1, 2, 3] } };
  doc.stage.objects.push(unknown);
  const view = object(doc, unknown.id);
  assert.equal(view.kind, 'unsupported');
  const before = structuredClone(doc);
  assert.throws(() => updateObject(doc, unknown.id, { x: 12 }), /unsupported|not supported/i);
  assert.throws(() => deleteObject(doc, unknown.id), /unsupported|not supported/i);
  assert.deepEqual(doc, before);
  updateObject(doc, first, { text: 'A safe edit' });
  assert.deepEqual(object(parseDocument(serializeDocument(doc)), unknown.id).raw, unknown);
});

test('duplicate uses a unique identity and delete removes only the requested shape', () => {
  const { doc, first, second } = diagram();
  const duplicate = duplicateObject(doc, first);
  assert.notEqual(duplicate, first);
  assert.notEqual(duplicate, second);
  assert.equal(object(doc, duplicate).text, 'Start');
  assert.doesNotThrow(() => parseDocument(serializeDocument(doc)));
  updateObject(doc, duplicate, { text: 'Copy' });
  assert.equal(object(doc, first).text, 'Start');
  deleteObject(doc, duplicate);
  assert.equal(listObjects(doc).some(item => item.id === duplicate), false);
  assert.equal(object(doc, second).text, 'Finish');
  assert.equal(new Set(listObjects(doc).map(item => item.id)).size, listObjects(doc).length);
});

test('a connector survives save/reopen as an editable line', () => {
  const { doc, first, second } = diagram();
  const connection = addConnector(doc, first, second);
  assert.notEqual(connection, first);
  assert.notEqual(connection, second);
  const reopened = parseDocument(serializeDocument(doc));
  assert.equal(object(reopened, connection).kind, 'line');
  assert.ok(object(reopened, connection).raw.graphic);
});

test('all supported primitive types survive an edit and save', () => {
  for (const kind of ['rect', 'ellipse', 'diamond', 'text']) {
    const doc = createDocument();
    const id = addShape(doc, kind, { x: 10, y: 20, width: 120, height: 70, text: 'Example' });
    updateObject(doc, id, { text: 'Revised' });
    const reopened = parseDocument(serializeDocument(doc));
    assert.equal(object(reopened, id).kind, kind);
    assert.equal(object(reopened, id).text, 'Revised');
  }
});

test('malformed JSON and invalid document roots produce useful errors', () => {
  for (const input of ['', '{', 'null', '[]', '42', '{"stage":{"objects":{}}}']) {
    assert.throws(() => parseDocument(input), error => error instanceof Error && error.message.length > 3, input);
  }
});

test('nested unsupported groups and their children remain intact on save', () => {
  const { doc, first } = diagram();
  const child = structuredClone(object(doc, first).raw);
  let nextChildId = 778899;
  function uniqueIds(raw) {
    raw.id = nextChildId++;
    raw.children?.forEach(uniqueIds);
  }
  uniqueIds(child);
  child.customChildData = { anchors: ['north', 'south'] };
  const group = {
    id: 778800, uid: 'vendor.group', x: 100, y: 200, width: 400, height: 250,
    children: [child],
    customGroupData: { transform: { skew: 13 }, resources: ['opaque-resource'] },
  };
  doc.stage.objects.push(group);
  const projectedChild = object(doc, child.id);
  assert.equal(projectedChild.parentId, group.id);
  assert.equal(projectedChild.x, group.x + child.x);
  assert.equal(projectedChild.y, group.y + child.y);
  const before = structuredClone(doc);
  assert.throws(() => updateObject(doc, child.id, { x: 5 }), /nested|read.only/i);
  assert.throws(() => deleteObject(doc, child.id), /nested|read.only/i);
  assert.throws(() => duplicateObject(doc, child.id), /nested|read.only/i);
  assert.deepEqual(doc, before);
  updateObject(doc, first, { text: 'Edited outside group' });
  const reopened = parseDocument(serializeDocument(doc));
  assert.deepEqual(reopened.stage.objects.find(item => item.id === group.id), group);
});

test('invalid geometry is rejected before changing an existing document', () => {
  const { doc, first } = diagram();
  for (const patch of [{ x: NaN }, { y: Infinity }, { width: 0 }, { height: -5 }, { width: 10000001 }, { strokeWidth: -1 }, { x: 200, height: 0 }]) {
    const before = structuredClone(doc);
    assert.throws(() => updateObject(doc, first, patch), /geometry|finite|width|height|stroke/i);
    assert.deepEqual(doc, before);
  }
  for (const props of [{ width: -1 }, { x: Infinity }, { height: 0 }]) {
    const before = structuredClone(doc);
    assert.throws(() => addShape(doc, 'rect', props), /geometry|finite|width|height/i);
    assert.deepEqual(doc, before);
  }
});

test('invalid imported geometry remains preserved while the rendered projection stays finite', () => {
  const { doc, first } = diagram();
  const raw = object(doc, first).raw;
  Object.assign(raw, { x: 'not-a-number', y: null, width: -10, height: null, rotation: 'bad' });
  const original = structuredClone(doc);
  const reopened = parseDocument(serializeDocument(doc));
  const projected = object(reopened, first);
  for (const field of ['x', 'y', 'width', 'height', 'rotation']) assert.ok(Number.isFinite(projected[field]), field);
  assert.ok(projected.width > 0);
  assert.ok(projected.height > 0);
  assert.deepEqual(reopened, original);
});

test('imported rich text is projected safely while raw HTML is preserved', () => {
  const { doc, first } = diagram();
  const label = object(doc, first).raw.children.find(item => item.graphic?.type === 'Text');
  const html = '<p>Hello<br/>World &amp; &#x1F680;</p><script>alert("danger")</script><style>body{display:none}</style><img src="https://example.invalid/private" onerror="alert(1)">';
  label.graphic.Text.html = html;
  const view = object(doc, first);
  assert.equal(view.text, 'Hello\nWorld & 🚀');
  assert.equal(view.text.includes('alert'), false);
  assert.equal(view.text.includes('<img'), false);
  assert.equal(object(parseDocument(serializeDocument(doc)), first).raw.children.find(item => item.id === label.id).graphic.Text.html, html);
});

test('new plain-text labels containing markup are escaped in native HTML and round trip literally', () => {
  const doc = createDocument();
  const text = '<img src="x" onerror="alert(1)"> & it\'s text\nSecond line';
  const id = addShape(doc, 'text', { text });
  assert.equal(object(doc, id).text, text);
  assert.equal(object(doc, id).raw.graphic.Text.html.includes('<img'), false);
  assert.equal(object(parseDocument(serializeDocument(doc)), id).text, text);
});

test('imported URL-based paint is not exposed as a renderable colour', () => {
  const { doc, first } = diagram();
  const raw = object(doc, first).raw;
  const fill = 'url(https://example.invalid/private.svg#paint)';
  const stroke = 'url(data:image/svg+xml,<svg onload="alert(1)"></svg>)';
  raw.graphic.Shape.fillColor = fill;
  raw.graphic.Shape.strokeColor = stroke;
  assert.equal(object(doc, first).fill.includes('url('), false);
  assert.equal(object(doc, first).stroke.includes('url('), false);
  const reopened = object(parseDocument(serializeDocument(doc)), first).raw;
  assert.equal(reopened.graphic.Shape.fillColor, fill);
  assert.equal(reopened.graphic.Shape.strokeColor, stroke);
});

test('moving endpoints updates connector geometry and deleting a shape removes its supported connections', () => {
  const { doc, first, second } = diagram();
  const connection = addConnector(doc, first, second);
  const before = structuredClone(object(doc, connection).points);
  updateObject(doc, first, { x: 100, y: 140 });
  const after = object(doc, connection).points;
  assert.notDeepEqual(after[0], before[0]);
  assert.deepEqual(after[1], before[1]);
  const opaque = { id: 556677, graphic: { type: 'FutureLine', FutureLine: { sourceId: first } }, payload: ['retain'] };
  doc.stage.objects.push(opaque);
  deleteObject(doc, first);
  assert.equal(listObjects(doc).some(item => item.id === connection), false);
  assert.equal(object(doc, second).text, 'Finish');
  assert.deepEqual(object(doc, opaque.id).raw, opaque);
  assert.doesNotThrow(() => parseDocument(serializeDocument(doc)));
});
