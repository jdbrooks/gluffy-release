import test from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addShape, addConnector, parseDocument, serializeDocument } from '../src/document.js';
import { findObject, editableObjects, groupObjects, setObjectRichText } from '../src/operations.js';
import { connectShapes, getConnector } from '../src/connectors.js';
import { swapConnectorEnds, matchObjectSizes, fitObjectsToText, canMatchObjectSize, canFitObjectToText } from '../src/arrangement.js';

const raw = findObject;
const view = (doc, id) => editableObjects(doc).find(object => object.id === id);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} != ${b}`);
function setup() {
  const doc = createDocument(), a = addShape(doc, 'rect', { x: 40, y: 50, width: 100, height: 80, text: 'First' });
  const b = addShape(doc, 'rect', { x: 300, y: 200, width: 200, height: 120, text: 'Second' });
  return { doc, a, b };
}
function atomic(doc, action, pattern) { const before = structuredClone(doc); assert.throws(action, pattern); assert.deepEqual(doc, before); }
function roundTrip(doc) { assert.deepEqual(parseDocument(serializeDocument(doc)), doc); }

test('swapping arrow styles preserves opaque imported values, attachments, geometry and labels exactly', () => {
  const {doc, a, b} = setup(), id = connectShapes(doc, a, b), line = raw(doc, id);
  line.graphic.Line.startArrow = { future: ['opaque', 42] }; line.graphic.Line.endArrow = 982;
  line.graphic.Line.startArrowRotation = 33; delete line.graphic.Line.endArrowRotation;
  line.children.push({id: 999, x: 0, y: 0, width: 10, height: 10, graphic: {type: 'Text', Text: {html: '<p>Keep</p>'}}});
  line.future = {keep: true}; line.gluffyConnector.endArrow = 'circle';
  const original = structuredClone(line), expected = structuredClone(line);
  expected.graphic.Line.startArrow = 982; expected.graphic.Line.endArrow = {future: ['opaque', 42]};
  delete expected.graphic.Line.startArrowRotation; expected.graphic.Line.endArrowRotation = 33;
  expected.gluffyConnector.startArrow = original.gluffyConnector.endArrow; expected.gluffyConnector.endArrow = original.gluffyConnector.startArrow;
  swapConnectorEnds(doc, id); assert.deepEqual(raw(doc, id), expected); roundTrip(doc);
  swapConnectorEnds(doc, id); assert.deepEqual(raw(doc, id), original);
});

test('swap rejects mixed, locked, unsupported and nested read-only selections atomically', () => {
  const {doc, a, b} = setup(), id = addConnector(doc, a, b);
  atomic(doc, () => swapConnectorEnds(doc, [id, a]), /only connectors/);
  raw(doc, id).lockShape = true; atomic(doc, () => swapConnectorEnds(doc, id), /Unlock/);
  raw(doc, id).lockShape = false; raw(doc, id).graphic.Line.interpolationType = 'future';
  atomic(doc, () => swapConnectorEnds(doc, id), /read-only/);
  raw(doc, id).graphic.Line.interpolationType = 'linear';
  const line = doc.stage.objects.splice(doc.stage.objects.findIndex(o => o.id === id), 1)[0];
  doc.stage.objects.push({id: 999, graphic: {type: 'Future'}, children: [line]});
  atomic(doc, () => swapConnectorEnds(doc, id), /read-only/);
});

for (const mode of ['width', 'height', 'size']) test(`match ${mode} uses selection order, not document order, and preserves centres and rotation`, () => {
  const {doc, a, b} = setup(); raw(doc, a).rotation = 37; raw(doc, a).future = {keep: true};
  const before = view(doc, a); matchObjectSizes(doc, [b, a], mode); const after = view(doc, a);
  near(after.width, mode === 'height' ? 100 : 200); near(after.height, mode === 'width' ? 80 : 120);
  near(after.x + after.width / 2, before.x + before.width / 2); near(after.y + after.height / 2, before.y + before.height / 2);
  assert.equal(after.rotation, 37); assert.deepEqual(after.raw.future, {keep: true}); roundTrip(doc);
});

test('matching refreshes attached endpoints and rolls back all resizes when a later dependency is locked', () => {
  const {doc, a, b} = setup(), c = addShape(doc, 'ellipse', {width: 50, height: 60}), line = addConnector(doc, c, b);
  const old = getConnector(doc, line).points;
  matchObjectSizes(doc, [a, c]); assert.notDeepEqual(getConnector(doc, line).points, old);
  raw(doc, line).lockShape = true;
  atomic(doc, () => matchObjectSizes(doc, [a, b, c]), /locked/);
});

test('supported groups and images match sizes; overlapping selections and locked children are refused', () => {
  const {doc, a, b} = setup(), c = addShape(doc, 'rect'), g = groupObjects(doc, [a, b]);
  matchObjectSizes(doc, [c, g]); near(view(doc, g).width, view(doc, c).width);
  atomic(doc, () => matchObjectSizes(doc, [g, a]), /either a group/);
  raw(doc, a).lockShape = true; atomic(doc, () => matchObjectSizes(doc, [c, g]), /locked/);
  const image = raw(doc, c); image.graphic = {type: 'Image', Image: {url: 'opaque'}}; image.gluffy = {image: true};
  raw(doc, a).lockShape = false; matchObjectSizes(doc, [g, c]); near(view(doc, c).height, view(doc, g).height);
});

test('matching rejects aspect conflicts and unknown nested objects atomically', () => {
  const {doc, a, b} = setup(); raw(doc, b).lockAspectRatio = true;
  atomic(doc, () => matchObjectSizes(doc, [a, b], 'width'), /aspect ratio/);
  raw(doc, b).lockAspectRatio = false; raw(doc, b).children.push({id: 999, graphic: {type: 'Future'}});
  atomic(doc, () => matchObjectSizes(doc, [a, b]), /unsupported/);
  atomic(doc, () => matchObjectSizes(doc, [a]), /at least 2/);
  atomic(doc, () => matchObjectSizes(doc, [a, b], 'other'), /Choose/);
});

test('fit measures safe rich text, preserves markup and centres, and keeps explicit line breaks', () => {
  const {doc, a} = setup(); setObjectRichText(doc, a, '<p><strong>Hello</strong><br/>World</p>');
  const before = structuredClone(raw(doc, a)), seen = [];
  fitObjectsToText(doc, a, {padding: 12, measureText: (text, style) => { seen.push([text, style.bold]); return {width: text.length * 10}; }});
  const after = view(doc, a); assert.equal(after.width, 74); assert.equal(after.height, 64);
  near(after.x + after.width / 2, before.x + before.width / 2); near(after.y + after.height / 2, before.y + before.height / 2);
  assert.equal(after.raw.children[0].graphic.Text.html, before.children[0].graphic.Text.html);
  assert.ok(seen.some(([text, bold]) => text === 'Hello' && bold)); roundTrip(doc);
});

test('fit supports standalone text and aspect-locked shapes without changing their ratio', () => {
  const {doc, a} = setup(), text = addShape(doc, 'text', {text: 'A longer line'});
  raw(doc, a).lockAspectRatio = true; fitObjectsToText(doc, [a, text]);
  near(view(doc, a).width / view(doc, a).height, 100 / 80); assert.ok(view(doc, text).width > 24); roundTrip(doc);
});

test('fit rejects unsuitable shapes, empty labels, bad measurements and unsupported descendants atomically', () => {
  const {doc, a, b} = setup();
  for (const shapeId of ['table', 'swimlane-horizontal', 'chart-bar']) {
    raw(doc, b).gluffy = {shapeId}; atomic(doc, () => fitObjectsToText(doc, [a, b]), /Fit to text/);
  }
  delete raw(doc, b).gluffy; raw(doc, b).children[0].graphic.Text.html = '';
  atomic(doc, () => fitObjectsToText(doc, [a, b]), /Add text/);
  atomic(doc, () => fitObjectsToText(doc, a, {measureText: () => Infinity}), /finite/);
  atomic(doc, () => fitObjectsToText(doc, a, {padding: -1}), /padding/);
  raw(doc, a).children[0].lockShape = true; atomic(doc, () => fitObjectsToText(doc, a), /locked/);
  raw(doc, a).children[0].lockShape = false; raw(doc, a).children.push({id: 999, graphic: {type: 'Future'}});
  atomic(doc, () => fitObjectsToText(doc, a), /unsupported/);
});


test('toolbar eligibility agrees with supported, nonempty, unlocked kinds', () => {
  const {doc, a, b} = setup(), line = addConnector(doc, a, b);
  assert.equal(canMatchObjectSize(view(doc, a)), true); assert.equal(canFitObjectToText(view(doc, a)), true);
  assert.equal(canMatchObjectSize(view(doc, line)), false); assert.equal(canFitObjectToText(view(doc, line)), false);
  raw(doc, b).children[0].graphic.Text.html = '<script>never measure this</script><p> </p>';
  assert.equal(canFitObjectToText(view(doc, b)), false);
  atomic(doc, () => fitObjectsToText(doc, b), /Add text/);
  raw(doc, a).gluffy = {sections: ['Heading', 'Data']}; assert.equal(canFitObjectToText(view(doc, a)), false);
  delete raw(doc, a).gluffy; doc.stage.layers[0].locked = true;
  assert.equal(canMatchObjectSize(view(doc, a)), false); assert.equal(canFitObjectToText(view(doc, a)), false);
  atomic(doc, () => matchObjectSizes(doc, [a, b]), /Unlock/);
  assert.equal(canFitObjectToText(undefined), false); assert.equal(canMatchObjectSize(undefined), false);
});
