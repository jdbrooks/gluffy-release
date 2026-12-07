import test from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, listObjects } from '../src/document.js';
import { parseGluffy, serializeGluffy } from '../src/native-file.js';
import { libraries, insertLibraryShape, getShapeOutline, syncLibraryResources } from '../src/libraries.js';
import { COMMON_SHAPES, paletteLibraries } from '../src/palette.js';

const basics = libraries.find(library => library.id === 'basic').shapes;

test('blank basics have unique definitions and appear first in Common and global search', () => {
  assert.deepEqual(basics.map(shape => shape.name), ['Square', 'Rectangle', 'Circle', 'Ellipse', 'Rounded rectangle', 'Diamond', 'Triangle']);
  assert.deepEqual(COMMON_SHAPES.slice(0, basics.length), basics.map(shape => shape.id));
  for (const shape of basics) {
    assert.equal(libraries.flatMap(library => library.shapes).filter(candidate => candidate.id === shape.id).length, 1);
    assert.equal(paletteLibraries(libraries)[0].shapes.filter(candidate => candidate.id === shape.id).length, 1);
    for (const category of ['common', 'flowchart', 'basic', 'all']) {
      const results = paletteLibraries(libraries, { category, search: shape.name });
      assert.ok(results.some(library => library.shapes.some(candidate => candidate.id === shape.id)), shape.name);
    }
  }
});

test('every basic inserts blank with editable finite geometry and survives native save and reopen', () => {
  for (const definition of basics) {
    const doc = createDocument();
    insertLibraryShape(doc, definition.id, { x: 50, y: 60 });
    const raw = doc.stage.objects[0], projected = listObjects(doc)[0], outline = getShapeOutline(raw);
    assert.equal(projected.text, '', definition.name);
    assert.notEqual(projected.kind, 'unsupported', definition.name);
    assert.equal(raw.width, definition.width);
    assert.equal(raw.height, definition.height);
    assert.equal(raw.gluffy.shapeId, definition.id);
    assert.doesNotMatch(outline.d || '', /NaN|Infinity/);
    assert.deepEqual(parseGluffy(serializeGluffy(doc)), doc);
    for (const resource of doc.embeddedResources.resources) assert.doesNotMatch(resource.data, /<text\b/);
    raw.width = 230;
    raw.height = 150;
    syncLibraryResources(doc);
    assert.doesNotMatch(getShapeOutline(raw).d || '', /NaN|Infinity/);
    assert.deepEqual(parseGluffy(serializeGluffy(doc)), doc);
  }
});

test('square and circle start equal-sided, rectangle and ellipse start wide, native primitives stay native', () => {
  for (const id of ['basic-square', 'basic-circle']) {
    const doc = createDocument(); insertLibraryShape(doc, id);
    assert.equal(doc.stage.objects[0].width, doc.stage.objects[0].height);
    assert.equal(doc.stage.objects[0].graphic.type, 'Shape');
  }
  for (const id of ['basic-rectangle', 'basic-ellipse', 'basic-diamond']) {
    const doc = createDocument(); insertLibraryShape(doc, id);
    assert.equal(doc.stage.objects[0].graphic.type, 'Shape');
    if (id !== 'basic-diamond') assert.ok(doc.stage.objects[0].width > doc.stage.objects[0].height);
  }
});

test('blank defaults allow deliberate text and do not change existing labelled presets', () => {
  for (const definition of basics) {
    const doc = createDocument(); insertLibraryShape(doc, definition.id, { text: 'My label' });
    assert.equal(listObjects(doc)[0].text, 'My label');
  }
  for (const [id, label] of [['process', 'Process'], ['terminator', 'Start / End'], ['decision', 'Decision'], ['on-page', 'On-page reference']]) {
    const doc = createDocument(); insertLibraryShape(doc, id);
    assert.equal(listObjects(doc)[0].text, label);
  }
});
