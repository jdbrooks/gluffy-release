import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDocument, parseDocument, serializeDocument, listObjects, addShape,
  updateObject, deleteObject, duplicateObject, addConnector, findObject,
  getObjectEntries, objectKind,
} from '../src/document.js';

function connected() {
  const doc = createDocument();
  const source = addShape(doc, 'rect', { x: 0, y: 0, width: 100, height: 80 });
  const target = addShape(doc, 'rect', { x: 300, y: 0, width: 100, height: 80 });
  const line = addConnector(doc, source, target);
  return { doc, source, target, line };
}
function nativeNumber(token) { return `{"stage":{"objects":[]},"unknown":${token}}`; }

test('numeric token preflight rejects precision loss before parsing', () => {
  for (const token of ['9007199254740991.1', '1.0000000000000001', '0.10000000000000001', '1e-400', '1e400', '-0', '-0.00e10']) {
    assert.throws(() => parseDocument(nativeNumber(token)), /number|numeric/i, token);
  }
});

test('numeric token preflight accepts equivalent decimal and exponent notation', () => {
  for (const token of ['1.2300', '12.3e-1', '1e2', '0', '0.0001', '1.2345678901234567', '5e-324', '0e999999']) {
    assert.equal(parseDocument(nativeNumber(token)).unknown, Number(token), token);
  }
});

test('numeric-looking strings and escaped string contents stay untouched', () => {
  const doc = createDocument();
  doc.unknown = { number: '9007199254740991.1', quote: '\\"[{99999999999999999}]', text: '1e400 -0' };
  assert.deepEqual(parseDocument(serializeDocument(doc)), doc);
});

test('duplicate JSON keys including escaped equivalents are refused rather than discarded', () => {
  assert.throws(() => parseDocument('{"stage":{"objects":[]},"unknown":1,"unknown":2}'), /duplicate JSON field/i);
  assert.throws(() => parseDocument('{"stage":{"objects":[]},"unknown":{"a":1,"\\u0061":2}}'), /duplicate JSON field/i);
  assert.deepEqual(parseDocument('{"stage":{"objects":[]},"one":{"a":1},"two":{"a":2}}').two, { a: 2 });
});

test('deep unknown metadata is refused before JSON.parse, including 10,000 array levels', () => {
  const source = `{"stage":{"objects":[]},"unknown":${'['.repeat(10000)}0${']'.repeat(10000)}}`;
  assert.throws(() => parseDocument(source), error => !(error instanceof RangeError) && /nested/i.test(error.message));
});

test('save validates depth and cycles throughout unknown metadata without mutating it', () => {
  const doc = createDocument();
  let value = doc.unknown = {};
  for (let index = 0; index < 105; index++) value = value.child = {};
  assert.throws(() => serializeDocument(doc), error => !(error instanceof RangeError) && /nested/i.test(error.message));
  doc.unknown = { cycle: doc };
  assert.throws(() => serializeDocument(doc), /circular/i);
  assert.equal(doc.unknown.cycle, doc);
});

test('shared acyclic metadata is serializable', () => {
  const doc = createDocument(), shared = { keep: [1, 2, 3] };
  doc.unknown = { first: shared, second: shared };
  assert.deepEqual(parseDocument(serializeDocument(doc)).unknown, { first: shared, second: shared });
});

test('locked attached connectors block geometry edits transactionally', () => {
  const { doc, source, line } = connected();
  findObject(doc, line).lockShape = true;
  const before = serializeDocument(doc);
  assert.throws(() => updateObject(doc, source, { x: 20 }), /locked.*connector/i);
  assert.equal(serializeDocument(doc), before);
  assert.throws(() => deleteObject(doc, source), /locked.*connector/i);
  assert.equal(serializeDocument(doc), before);
});

test('a connector on a locked layer also blocks indirect mutation', () => {
  const { doc, source, line } = connected();
  doc.stage.layers.push({ guid: 'locked-lines', locked: true, visible: true });
  findObject(doc, line).layerId = 'locked-lines';
  const before = serializeDocument(doc);
  assert.throws(() => updateObject(doc, source, { width: 120 }), /locked/i);
  assert.equal(serializeDocument(doc), before);
});

test('unsupported attached connectors prevent dangling references after delete or move', () => {
  const { doc, source, line } = connected();
  findObject(doc, line).graphic.Line.interpolationType = 'future-curve';
  findObject(doc, line).future = { routing: ['retain'] };
  const before = serializeDocument(doc);
  assert.throws(() => deleteObject(doc, source), /unsupported attached connector/i);
  assert.throws(() => updateObject(doc, source, { x: 1 }), /unsupported attached connector/i);
  assert.equal(serializeDocument(doc), before);
});

test('text/style edits leave locked and unsupported attached connector data unchanged', () => {
  const { doc, source, line } = connected();
  findObject(doc, line).lockShape = true;
  findObject(doc, line).graphic.Line.interpolationType = 'future-curve';
  const before = structuredClone(findObject(doc, line));
  updateObject(doc, source, { text: 'A harmless label edit', fill: '#abcdef' });
  assert.deepEqual(findObject(doc, line), before);
});

test('duplicated standalone connector is detached and does not jump on source movement', () => {
  const { doc, source, line } = connected();
  findObject(doc, line).constraints.unknown = { keep: true };
  const copy = duplicateObject(doc, line);
  const raw = findObject(doc, copy);
  assert.equal(raw.constraints.startConstraint, undefined);
  assert.equal(raw.constraints.endConstraint, undefined);
  assert.deepEqual(raw.constraints.unknown, { keep: true });
  const before = structuredClone(listObjects(doc).find(item => item.id === copy).points);
  updateObject(doc, source, { x: 1 });
  assert.deepEqual(listObjects(doc).find(item => item.id === copy).points, before);
  assert.notDeepEqual(listObjects(doc).find(item => item.id === line).points, before);
});

test('translating an attached line detaches its endpoints so future shape edits do not jump it', () => {
  const { doc, source, line } = connected();
  const raw = findObject(doc, line);
  updateObject(doc, line, { x: raw.x + 10, y: raw.y + 20 });
  assert.equal(raw.constraints.startConstraint, undefined);
  assert.equal(raw.constraints.endConstraint, undefined);
  const points = structuredClone(listObjects(doc).find(item => item.id === line).points);
  updateObject(doc, source, { x: 10 });
  assert.deepEqual(listObjects(doc).find(item => item.id === line).points, points);
});

test('aspect-ratio lock derives the second dimension and rejects contradictory sizes atomically', () => {
  const doc = createDocument();
  const id = addShape(doc, 'rect', { width: 100, height: 50 });
  findObject(doc, id).lockAspectRatio = true;
  updateObject(doc, id, { width: 200 });
  assert.equal(findObject(doc, id).height, 100);
  const before = serializeDocument(doc);
  assert.throws(() => updateObject(doc, id, { width: 100, height: 100 }), /aspect ratio/i);
  assert.equal(serializeDocument(doc), before);
  updateObject(doc, id, { width: 100, height: 100, lockAspectRatio: false });
  assert.equal(findObject(doc, id).height, 100);
  assert.equal(findObject(doc, id).lockAspectRatio, false);
});

test('rotating a supported shape rotates its attached endpoint anchor', () => {
  const { doc, source, line } = connected();
  updateObject(doc, source, { rotation: 90 });
  const [x, y] = listObjects(doc).find(item => item.id === line).points[0];
  assert.ok(Math.abs(x - 50) < 1e-9);
  assert.ok(Math.abs(y - 90) < 1e-9);
});

test('owned groups keep standalone text children visible and unknown groups read-only', () => {
  const doc = createDocument(), id = addShape(doc, 'text', { text: 'Grouped text' });
  const child = doc.stage.objects.pop();
  doc.stage.objects.push({ id: 100, x: 10, y: 20, width: 200, height: 100, gluffy: { group: true }, graphic: { type: 'Group' }, children: [child] });
  assert.equal(objectKind(doc.stage.objects[0]), 'group');
  assert.ok(listObjects(doc).some(item => item.id === id && item.text === 'Grouped text'));
  assert.equal(getObjectEntries(doc).length, 2);
  delete doc.stage.objects[0].gluffy;
  assert.equal(objectKind(doc.stage.objects[0]), 'unsupported');
});

test('native groups use their exported uid and null graphic, with unsupported descendants guarded', () => {
  const doc = createDocument(), id = addShape(doc, 'text', { text: 'Local child' });
  const child = doc.stage.objects.pop();
  const group = { id: 100, uid: 'gluffy:object/shape.basic.basic_v1.default.group', x: 10, y: 20, width: 200, height: 100, graphic: null, children: [child] };
  doc.stage.objects.push(group);
  assert.equal(objectKind(group), 'group');
  assert.ok(listObjects(doc).some(item => item.id === id && item.text === 'Local child'));
  const before = serializeDocument(doc);
  for (const mutate of [() => updateObject(doc, 100, { x: 50 }), () => deleteObject(doc, 100), () => duplicateObject(doc, 100)]) {
    assert.throws(mutate, /grouped editing operations/i);
    assert.equal(serializeDocument(doc), before);
  }
  child.graphic = { type: 'FutureObject', FutureObject: { keep: true } };
  assert.equal(objectKind(group), 'unsupported');
});

test('owned native SVG and image style projections preserve resources and unknown fields', () => {
  const doc = createDocument();
  doc.embeddedResources = { index: 1, resources: [{ id: 0, mimeType: 'image/svg+xml', data: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0L10 10"/></svg>', width: 10, height: 10, x: 0, y: 0, futureResource: true }] };
  const svg = { id: 1, x: 0, y: 0, width: 10, height: 10, uid: 'gluffy:object/shape.basic.basic_v1.default.svg', graphic: { type: 'Svg', Svg: { embeddedResourceId: 0, fillColor: '#123456', strokeColor: '#abcdef', futureStyle: true } }, gluffy: { shapeId: 'original-shape' } };
  const image = { id: 2, x: 20, y: 0, width: 10, height: 10, uid: 'gluffy:object/shape.basic.basic_v1.default.image', graphic: { type: 'Image', Image: { url: 'data:image/png;base64,AA==', futureStyle: true } }, gluffy: { image: true } };
  doc.stage.objects.push(svg, image);
  assert.equal(objectKind(svg), 'rect');
  assert.equal(objectKind(image), 'image');
  assert.equal(listObjects(doc)[0].fill, '#123456');
  const resources = structuredClone(doc.embeddedResources);
  updateObject(doc, 1, { fill: '#654321', strokeWidth: 4 });
  assert.equal(svg.graphic.Svg.fillColor, '#654321');
  assert.equal(svg.graphic.Svg.futureStyle, true);
  assert.deepEqual(doc.embeddedResources, resources);
  delete svg.gluffy; delete image.gluffy;
  assert.equal(objectKind(svg), 'unsupported');
  assert.equal(objectKind(image), 'unsupported');
});

test('only explicitly mapped network stencils and embedded raster images become editable', () => {
  const known = ['comm_link','switch_3d','wireless_modem_3d','rack_server_1u_3d','hub_3d','multi_u_server_3d','cloud','modem_3d','rack_2d','workstation_lcd_3d','telephone_3d','printer_3d','copier_3d','router_3d','firewall_3d'];
  const children = known.map((name,index) => ({ id:index+1, graphic:{type:'Shape',Shape:{tid:`gluffy:stencil/stencil.${name}.network_v3`,futureStyle:true}} }));
  assert.ok(children.every(raw => objectKind(raw) === 'rect'));
  assert.equal(objectKind({graphic:{type:'Shape',Shape:{tid:'gluffy:stencil/stencil.future.network_v3'}}}), 'unsupported');
  const image = { id:100, graphic:{type:'Image',Image:{url:'data:image/png;base64,iVBORw0KGgo=',futureStyle:true}} };
  assert.equal(objectKind(image),'image');
  const group = {id:101,uid:'gluffy:object/shape.basic.basic_v1.default.group',graphic:null,children:[...children,image]};
  assert.equal(objectKind(group),'group');
  for(const url of ['https://example.com/image.png','data:text/html;base64,aGVsbG8=','data:image/png;base64,aGVsbG8=','data:image/svg+xml;base64,PHN2Zy8+']) {
    assert.equal(objectKind({graphic:{type:'Image',Image:{url}}}),'unsupported');
  }
  const doc=createDocument();doc.stage.objects=[group];
  assert.deepEqual(parseDocument(serializeDocument(doc)),doc);
});
