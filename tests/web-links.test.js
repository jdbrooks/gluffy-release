import test from 'node:test';
import assert from 'node:assert/strict';
import { safeWebLink, objectWebLink } from '../src/web-links.js';
import { createDocument, addShape, serializeDocument } from '../src/document.js';
import { setObjectStyles, deleteLayer } from '../src/operations.js';
import { parseGluffy, serializeGluffy } from '../src/native-file.js';
import { importGliffyDocument, legacyDocumentCopy } from '../src/gliffy.js';

const label = html => ({ graphic: { type: 'Text', Text: { html } } });

test('read-only links accept explicit web navigation and preserve encoded query data', () => {
  assert.equal(safeWebLink('HTTPS://EXAMPLE.COM/path?q=1&x=%22quoted%22'), 'https://example.com/path?q=1&x=%22quoted%22');
  assert.equal(objectWebLink(label('<p><a href="https://example.com/?a=1&amp;b=2">Read</a></p>')), 'https://example.com/?a=1&b=2');
});

test('unsafe or non-web URLs never become Open link targets', () => {
  for (const value of ['javascript:alert(1)', 'data:text/html,evil', 'mailto:person@example.com', 'file:///tmp/file', '//example.com', '/path', ' https://example.com', 'https://example.com/%0aevil', 'https://example.com/\n', 'https://example.com/%E2%80%AEevil', 'https://example.com/%xx', 'https://example.com/' + 'x'.repeat(2000), null, {}]) {
    assert.equal(safeWebLink(value), '', String(value));
  }
});

test('safe rich-text links are found across connector labels and unsafe metadata is ignored', () => {
  const raw = { gluffy: { link: 'javascript:bad()' }, children: [label('First'), label('<a href="https://example.com/second">Second</a>')] };
  const before = structuredClone(raw);
  assert.equal(objectWebLink(raw), 'https://example.com/second');
  assert.deepEqual(raw, before);
});

test('opaque native linkMap and old actions remain inert rather than interpreted', () => {
  const raw = { linkMap: [{ href: 'https://example.com/native' }], gluffy: { note: 'Note', layerActions: [{ type: 'toggle', layerId: 'details' }] }, children: [label('Plain')] };
  const before = structuredClone(raw);
  assert.equal(objectWebLink(raw), '');
  assert.deepEqual(raw, before);
});

test('invalid rich text cannot block a later safe label or mutate imported records', () => {
  const raw = { children: [label({ bad: true }), label('<a href="https://example.com/">Safe</a>')] };
  assert.equal(objectWebLink(raw), 'https://example.com/');
  assert.equal(objectWebLink({ children: [label('x'.repeat(100001))] }), '');
});

test('formatting no longer authors links or popup notes and rejected writes are atomic', () => {
  const doc = createDocument(), id = addShape(doc, 'rect', { text: 'Original' });
  doc.stage.objects[0].gluffy = { note: 'Imported note', link: 'https://example.com/', layerActions: [{ type: 'show', layerId: 'future' }], future: { keep: true } };
  const before = serializeDocument(doc);
  for (const patch of [{ link: 'https://new.example/' }, { note: 'New note' }, { fill: '#123456', link: '' }]) {
    assert.throws(() => setObjectStyles(doc, [id], patch), /Unsupported style property/);
    assert.equal(serializeDocument(doc), before);
  }
});

test('Gliffy import and native save retain all removed-feature metadata through unrelated formatting', () => {
  const original = createDocument(), id = addShape(original, 'rect', { text: 'Imported' });
  original.stage.objects[0].gluffy = { note: '<script>inert</script>', link: 'https://example.com/', layerActions: [{ type: 'unknown', payload: { keep: true } }] };
  original.stage.objects[0].linkMap = [{ unknownNative: ['keep', 1] }];
  const legacy = legacyDocumentCopy(original), imported = importGliffyDocument(legacy), before = structuredClone(imported);
  assert.deepEqual(parseGluffy(serializeGluffy(imported)), before);
  setObjectStyles(imported, [id], { fill: '#fedcba', fontSize: 22 });
  const saved = parseGluffy(serializeGluffy(imported));
  assert.deepEqual(saved.stage.objects[0].linkMap, before.stage.objects[0].linkMap);
  assert.equal(saved.stage.objects[0].gluffy.note, before.stage.objects[0].gluffy.note);
  assert.equal(saved.stage.objects[0].gluffy.link, before.stage.objects[0].gluffy.link);
  assert.deepEqual(saved.stage.objects[0].gluffy.layerActions, before.stage.objects[0].gluffy.layerActions);
});


test('inert imported actions do not prevent explicit layer deletion or discard preserved metadata', () => {
  const doc = createDocument(), id = addShape(doc, 'rect', { text: 'Imported action' });
  doc.stage.layers.push({ guid: 'details', name: 'Details', visible: false, active: false, locked: false });
  doc.stage.objects[0].gluffy = { layerActions: [{ type: 'show', layerId: 'details' }], future: { keep: true } };
  doc.stage.objects[0].linkMap = { native: ['opaque'] };
  const before = structuredClone(doc.stage.objects[0]);
  deleteLayer(doc, 'details');
  assert.equal(doc.stage.layers.some(layer => layer.guid === 'details'), false);
  assert.deepEqual(doc.stage.objects.find(object => object.id === id), before);
  assert.deepEqual(parseGluffy(serializeGluffy(doc)), doc);
});
