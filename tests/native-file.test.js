import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { importGliffyDocument, legacyDocumentCopy, serializeLegacyDocument } from '../src/gliffy.js';
import { importFixtureCases } from './fixture-cases.js';
import { createDocument, parseDocument, serializeDocument, addShape, updateObject } from '../src/document.js';
import { parseGluffy, serializeGluffy, parseDiagramJSON, GLUFFY_MIME_TYPE, nativeFileWarnings } from '../src/native-file.js';
import { importText, importDiagram, supportedFormats } from '../src/formats.js';
import { createTemplate, templates, insertLibraryShape, libraries } from '../src/libraries.js';
import { createWorkspace, MemoryStore } from '../src/workspace.js';

const envelope = document => ({ format: 'gluffy', version: 2, document });
const file = (value, name) => { const bytes = new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value)); return { name, size: bytes.length, arrayBuffer: async () => bytes.buffer }; };

test('native .gluffy is a versioned envelope, not a renamed .gliffy file', () => {
  const doc = createDocument();
  const text = serializeGluffy(doc);
  assert.deepEqual(JSON.parse(text), { format: 'gluffy', version: 2, document: { ...doc, contentType: GLUFFY_MIME_TYPE } });
  assert.equal(GLUFFY_MIME_TYPE, 'application/vnd.gluffy+json');
  assert.deepEqual(parseGluffy('\uFEFF' + text), doc);
  assert.throws(() => parseGluffy(serializeDocument(doc)), /Use Import/);
  assert.throws(() => parseDocument(text), /stage.objects/);
  assert.deepEqual(supportedFormats.find(f => f.id === 'gluffy').extensions, ['gluffy']);
  assert.equal(supportedFormats.find(f => f.id === 'gliffy').fidelity, 'preserved-import');
});

test('legacy import fixtures and generated legacy payloads save and reopen as .gluffy without losing any raw fields', async () => {
  for (const {name, source: text} of await importFixtureCases()) {
    const source = JSON.parse(text);
    const original = importGliffyDocument(source);
    const imported = await importDiagram(file(source, name));
    const saved = serializeGluffy(imported.doc);
    const reopened = await importDiagram(file(saved, name.replace(/\.gliffy$/, '.gluffy')));
    assert.equal(imported.format, 'gliffy');
    assert.equal(reopened.format, 'gluffy');
    assert.deepEqual(reopened.doc, original, name);
    assert.deepEqual(imported.doc, original, 'Serialization must not mutate the source');
  }
});

test('native round trip retains unsupported data, resources, metadata and Gluffy features while editing supported fields', () => {
  const doc = createDocument(), id = addShape(doc, 'rect', { text: 'Before' });
  doc.vendor = { nested: [null, 12.3456789, 'unchanged'] };
  doc.stage.custom = { future: true };
  doc.embeddedResources.unknown = { bytes: 'opaque' };
  doc.metadata.gluffyImport = { source: '<original>XML</original>', format: 'drawio' };
  doc.stage.objects[0].gluffy = { layerActions: [{ type: 'show', layerIds: ['gluffy-default'] }], mindmap: { future: true } };
  doc.stage.objects.push({ id: 'unknown', graphic: { type: 'Future', Future: { payload: 'opaque' } } });
  const imported = parseGluffy(serializeGluffy(doc));
  updateObject(imported, id, { text: 'After' });
  updateObject(doc, id, { text: 'After' });
  assert.deepEqual(parseGluffy(serializeGluffy(imported)), doc);
});

test('content detection opens native JSON copies and imports legacy extensions without weakening .gluffy validation', async () => {
  const doc = createDocument();
  for (const extension of ['gluffy', 'json']) assert.equal((await importText(serializeGluffy(doc), { fileName: `Native.${extension}` })).format, 'gluffy');
  for (const extension of ['gliffy', 'gon', 'json']) assert.deepEqual((await importDiagram(file(legacyDocumentCopy(doc), `Legacy.${extension}`))).doc, doc);
  await assert.rejects(importDiagram(file(doc, 'Legacy.gluffy')), /Use Import/);
  doc.format = 'gluffy'; doc.version = 'vendor'; doc.document = { unknown: true };
  assert.deepEqual(parseDiagramJSON(serializeLegacyDocument(doc)).doc, doc, 'Unknown raw Gliffy root fields remain data');
});

test('future versions, unknown envelope fields and malformed documents are refused instead of silently rewritten', async () => {
  for (const value of [1, 3, '1', null, -1]) assert.throws(() => parseGluffy(JSON.stringify({ ...envelope(createDocument()), version: value })), /version/);
  assert.throws(() => parseGluffy(JSON.stringify({ ...envelope(createDocument()), extra: { keep: true } })), /unsupported envelope fields/);
  assert.throws(() => parseGluffy(JSON.stringify({ format: 'gluffy', version: 2 })), /stage.objects/);
  assert.throws(() => parseGluffy(JSON.stringify({ ...envelope(createDocument()), document: { stage: { objects: [null] } } })), /JSON objects/);
  await assert.rejects(importDiagram(file({ ...envelope(createDocument()), version: 999 }, 'Future.gluffy')), /version/);
});

test('native parser rejects duplicate fields, precision loss, unsafe values, deep nesting and oversized input', () => {
  const text = serializeGluffy(createDocument());
  assert.throws(() => parseGluffy(text.replace('"version": 2,', '"version": 2, "version": 3,')), /duplicate JSON/);
  assert.throws(() => parseGluffy(text.replace('"nodeIndex": 0', '"nodeIndex": 0, "unknown": 9007199254740993')), /number/);
  assert.throws(() => parseGluffy(text.replace('"nodeIndex": 0', '"nodeIndex": 0, "unknown": -0')), /number/);
  const doc = createDocument(); doc.unknown = Infinity;
  assert.throws(() => serializeGluffy(doc), /numeric/);
  doc.unknown = doc;
  assert.throws(() => serializeGluffy(doc), /circular/);
  assert.throws(() => parseGluffy(' '.repeat(25 * 1024 * 1024 + 1)), /25 MB/);
  const deep = createDocument(); let cursor = deep;
  for (let index = 0; index < 99; index++) cursor = cursor.next = {};
  assert.deepEqual(parseGluffy(serializeGluffy(deep)), deep, 'The envelope does not reduce the existing 100-level document limit');
  cursor.next = {};
  assert.throws(() => serializeGluffy(deep), /deeply/);
  assert.throws(() => parseGluffy(JSON.stringify(envelope(deep))), /deeply/);
});

test('native local documents, working copies and revisions remain downloadable as .gluffy', async () => {
  const store = new MemoryStore(), raw = createDocument(); raw.unknown = { preserve: true };
  const json = serializeGluffy(raw), timestamp = '2026-01-01T00:00:00.000Z';
  await store.batch([
    { table: 'documents', value: { id: 'legacy', name: 'Existing', json, createdAt: timestamp, updatedAt: timestamp, trashed: false } },
    { table: 'drafts', value: { id: 'draft', name: 'Recovery', json, createdAt: timestamp, updatedAt: timestamp } },
    { table: 'revisions', value: { id: 'revision', documentId: 'legacy', name: 'Previous', json, createdAt: timestamp, updatedAt: timestamp } },
  ]);
  const workspace = createWorkspace({ store });
  for (const record of [await workspace.loadDocument('legacy'), await workspace.loadDocument('draft'), await workspace.loadRevision('legacy', 'revision')]) assert.deepEqual(parseGluffy(serializeGluffy(record.doc)), raw);
  const reopened = parseGluffy(serializeGluffy(raw));
  await workspace.saveWorkingCopy(reopened, { id: 'new-draft' });
  await workspace.saveDocument(reopened, { id: 'new-document' });
  const backup = await workspace.exportWorkspace(), restored = createWorkspace();
  assert.deepEqual(await restored.importWorkspace(backup), { documents: 2, workingCopies: 2, revisions: 2 });
  assert.deepEqual((await restored.loadDocument((await restored.listDocuments())[0].id)).doc, raw);
  assert.equal((await store.get('documents', 'legacy')).json, json, 'Opening native files does not rewrite existing local storage');
});


test('new library shapes and all templates save without any source-product references', () => {
  for (const template of templates) {
    const doc = createTemplate(template.id), saved = serializeGluffy(doc);
    assert.doesNotMatch(saved, /gliffy/i, template.id);
    assert.deepEqual(nativeFileWarnings(saved), []);
    assert.deepEqual(parseGluffy(saved), doc);
  }
  const doc = createDocument();
  for (const shape of new Set(libraries.flatMap(library => library.shapes.map(shape => shape.id)))) insertLibraryShape(doc, shape);
  const saved = serializeGluffy(doc);
  assert.doesNotMatch(saved, /gliffy/i);
  assert.deepEqual(parseGluffy(saved), doc);
});

test('v2 uses native content type, recursive object IDs and stencil IDs without mutating the document', async () => {
  const original = parseGluffy(await readFile(new URL('../fixtures/acceptance.gluffy', import.meta.url), 'utf8'));
  const current = JSON.stringify(envelope(original));
  assert.deepEqual(parseGluffy(current), original);
  const native = JSON.parse(serializeGluffy(parseGluffy(current)));
  assert.equal(native.version, 2);
  assert.equal(native.document.contentType, 'application/vnd.gluffy+json');
  function visit(objects) { for (const object of objects) {
    if (typeof object.uid === 'string') assert.doesNotMatch(object.uid, /^com\.gliffy\./);
    if (object.graphic?.type === 'Shape' && object.graphic.Shape?.tid) assert.match(object.graphic.Shape.tid, /^gluffy:stencil\//);
    if (object.children) visit(object.children);
  } }
  visit(native.document.stage.objects);
  assert.ok(native.document.stage.objects.some(object => object.uid === 'gluffy:object/shape.basic.basic_v1.default.line'));
  assert.deepEqual(parseGluffy(JSON.stringify(native)), original);
  assert.deepEqual(JSON.parse(current).document, original);
});

test('identifier collisions and unknown source namespaces round-trip exactly without interpreting opaque IDs', () => {
  for (const value of ['com.gliffy.future.foo', 'com.gliffy.literal/gluffy:object/foo', 'gluffy:object/foo', 'gluffy:stencil/foo', 'gluffy:literal/', 'gluffy:literal/gluffy:object/foo', '', null, 42, { vendor: 'opaque' }]) {
    const seed = createDocument(), id = addShape(seed, 'rect');
    const original = legacyDocumentCopy(seed), object = original.stage.objects.find(object => object.id === id);
    object.uid = value; object.graphic.Shape.tid = value;
    const doc = importGliffyDocument(original), saved = serializeGluffy(doc), reopened = parseGluffy(saved);
    assert.deepEqual(legacyDocumentCopy(reopened), original, 'The complete imported representation remains reversible');
    assert.deepEqual(reopened, doc);
    assert.equal(serializeGluffy(reopened), saved, 'Repeated save is stable');
  }
});

test('text, URLs, notes, unknown fields and embedded source bytes are never globally rewritten', () => {
  const doc = createDocument(), id = addShape(doc, 'rect', { text: 'Gliffy comparison: com.gliffy.shape.example' });
  const object = doc.stage.objects.find(object => object.id === id);
  object.gluffy = { note: 'Gliffy', link: 'https://example.com/gliffy' };
  object.unknown = { uid: 'com.gliffy.do.not.touch', contentType: 'application/gliffy+json' };
  doc.metadata.source = '<gliffy>original XML</gliffy>';
  doc.embeddedResources.resources = [{ id: 0, mimeType: 'image/svg+xml', data: '<svg xmlns="http://www.w3.org/2000/svg"><title>Gliffy source text</title></svg>' }];
  const saved = serializeGluffy(doc), native = JSON.parse(saved).document;
  assert.deepEqual(native.metadata, doc.metadata);
  assert.deepEqual(native.embeddedResources, doc.embeddedResources);
  assert.deepEqual(native.stage.objects[0].unknown, object.unknown);
  assert.deepEqual(parseGluffy(saved), doc);
  assert.equal(nativeFileWarnings(saved).length, 1);
  assert.match(nativeFileWarnings(saved)[0], /preserved unchanged/);
});

test('native v2 refuses mixed legacy structural metadata and malformed literal escapes', () => {
  const doc = createDocument(); addShape(doc, 'rect');
  const make = () => JSON.parse(serializeGluffy(doc));
  const content = make(); content.document.contentType = 'application/gliffy+json';
  assert.throws(() => parseGluffy(JSON.stringify(content)), /legacy content type/);
  const uid = make(); uid.document.stage.objects[0].uid = 'com.gliffy.shape.example';
  assert.throws(() => parseGluffy(JSON.stringify(uid)), /legacy structural identifier/);
  const tid = make(); tid.document.stage.objects[0].graphic.Shape.tid = 'com.gliffy.stencil.example';
  assert.throws(() => parseGluffy(JSON.stringify(tid)), /legacy structural identifier/);
  const literal = make(); literal.document.stage.objects[0].uid = 'gluffy:literal/not-an-escaped-native-namespace';
  assert.throws(() => parseGluffy(JSON.stringify(literal)), /invalid literal identifier/);
});

test('missing and null content type remain lossless across native v2 open and save', () => {
  for (const value of [undefined, null]) {
    const doc = createDocument(); if (value === undefined) delete doc.contentType; else doc.contentType = value;
    assert.deepEqual(parseGluffy(serializeGluffy(parseGluffy(JSON.stringify(envelope(doc))))), doc);
  }
});
