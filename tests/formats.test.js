import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { importText, importDiagram, parseDiagramXML, readDiagramZip, supportedFormats } from '../src/formats.js';
import { legacyDocumentCopy } from '../src/gliffy.js';
import { createDocument, serializeDocument, parseDocument, listObjects } from '../src/document.js';

const graph = (content, attrs = '') => `<mxGraphModel pageWidth="1000" pageHeight="700" ${attrs}><root><mxCell id="0"/><mxCell id="1" parent="0" value="Main"/>${content}</root></mxGraphModel>`;
const vertex = (id, value, style = '', geo = 'x="20" y="30" width="120" height="60"', parent = '1') => `<mxCell id="${id}" value="${value}" style="${style}" vertex="1" parent="${parent}"><mxGeometry ${geo} as="geometry"/></mxCell>`;
const rawObjects = doc => { const result = []; function visit(objects) { for (const raw of objects) { result.push(raw); visit(raw.children || []); } } visit(doc.stage.objects); return result; };
const bySource = (doc, id) => rawObjects(doc).find(raw => raw.gluffy?.source?.id === id);
const file = (name, bytes) => ({ name, size: bytes.length, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
const nativeReopen = doc => assert.deepEqual(parseDocument(serializeDocument(doc)), doc);

function crc32(bytes) { let crc = 0xffffffff; for (const byte of bytes) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = crc >>> 1 ^ (crc & 1 ? 0xedb88320 : 0); } return (crc ^ 0xffffffff) >>> 0; }
function zip(parts, options = {}) {
  const locals = [], centrals = []; let offset = 0;
  for (const [path, text] of Object.entries(parts)) {
    const name = Buffer.from(path), bytes = Buffer.from(text), method = options.store ? 0 : 8, data = method ? deflateRawSync(bytes) : bytes, crc = crc32(bytes);
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50); local.writeUInt16LE(20, 4); local.writeUInt16LE(options.flags || 0, 6); local.writeUInt16LE(method, 8); local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(bytes.length, 22); local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(options.flags || 0, 8); central.writeUInt16LE(method, 10); central.writeUInt32LE(options.badCRC ? 0 : crc, 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(options.expandedSize ?? bytes.length, 24); central.writeUInt16LE(name.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, name, data); centrals.push(central, name); offset += local.length + name.length + data.length;
  }
  const directory = Buffer.concat(centrals), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(Object.keys(parts).length, 8); end.writeUInt16LE(Object.keys(parts).length, 10); end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

test('Gliffy and GON imports retain unknown data without conversion metadata', async () => {
  const original = createDocument(); original.unknown = { nested: [false, null, 'private local data'] }; original.stage.vendor = 'untouched';
  for (const extension of ['gliffy', 'gon', 'json']) {
    const result = await importDiagram(file(`sample.${extension}`, Buffer.from(JSON.stringify(legacyDocumentCopy(original)))));
    assert.deepEqual(result.doc, original); assert.equal(result.format, 'gliffy'); assert.deepEqual(result.warnings, []);
  }
  assert.equal(supportedFormats.find(format => format.id === 'gxml').fidelity, 'wrapper-only');
});

test('GXML JSON wrapper retains exact wrapper and existing unknown metadata', async () => {
  const original = createDocument(); original.metadata.gluffyImport = { vendor: 'existing field' };
  const xml = `<gliffy><data><![CDATA[${JSON.stringify(legacyDocumentCopy(original))}]]></data><vendor>extra</vendor></gliffy>`;
  const { doc, warnings, format } = await importText(xml, { fileName: 'wrapped.gxml' });
  assert.equal(format, 'gxml'); assert.deepEqual(doc.metadata.gluffyImport, original.metadata.gluffyImport);
  assert.equal(doc.gluffyImport.source, xml); assert.match(warnings[0], /Legacy XML-only/); nativeReopen(doc);
  await assert.rejects(importText('<gliffy><objects/></gliffy>', { format: 'gxml' }), /legacy GXML schema/i);
});

test('bounded XML reader supports namespaces, CDATA and numeric entities without executing markup', () => {
  const root = parseDiagramXML('<?xml version="1.0"?><x:root xmlns:x="local"><v a="&quot;">A&#x1f600;<![CDATA[<script>x</script>]]></v></x:root>');
  assert.equal(root.name, 'root'); assert.equal(root.children[0].attrs.a, '"');
  assert.equal(root.children[0].parts.join(''), 'A😀<script>x</script>');
  for (const xml of ['<!DOCTYPE x SYSTEM "https://example.invalid"><x/>', '<x>&external;</x>', '<x>&bare</x>', '<a><b></a>', '<x a="1" a="2"/>', '<a/><b/>', '<x>' + '<x>'.repeat(101) + '</x>'.repeat(102)]) assert.throws(() => parseDiagramXML(xml));
});

test('draw.io converts editable primitives, text style, ports, bends, layers and plain text', async () => {
  const xml = graph(vertex('a', '&lt;b&gt;Start&lt;/b&gt;', 'rounded=1;fillColor=#ffccaa;fontStyle=3;fontSize=18;align=left;') + vertex('b', 'End', 'ellipse;', 'x="400" y="200" width="100" height="80"') + vertex('c', 'Choice', 'rhombus;') + `<mxCell id="e" edge="1" parent="1" source="a" target="b" value="yes" style="exitX=1;exitY=0.5;entryX=0;entryY=0.5;edgeStyle=orthogonalEdgeStyle;endArrow=block;strokeColor=#123456;"><mxGeometry relative="1" as="geometry"><Array as="points"><mxPoint x="250" y="60"/></Array></mxGeometry></mxCell>`);
  const { doc, format, warnings } = await importText(xml, { fileName: 'test.drawio' });
  assert.equal(format, 'drawio'); assert.equal(doc.metadata.gluffyImport.source, xml); assert.equal(doc.stage.layers[0].name, 'Main');
  const a = bySource(doc, 'a'), b = bySource(doc, 'b'), c = bySource(doc, 'c'), line = bySource(doc, 'e');
  assert.equal(a.x, 20); assert.equal(a.gluffy.style.fontWeight, 'bold'); assert.equal(a.gluffy.style.fontStyle, 'italic'); assert.equal(a.gluffy.style.textAlign, 'left');
  assert.match(b.graphic.Shape.tid, /ellipse/); assert.match(c.graphic.Shape.tid, /diamond/);
  assert.ok(listObjects(doc).some(object => object.text === 'Start'));
  assert.equal(line.constraints.startConstraint.StartPositionConstraint.nodeId, a.id); assert.equal(line.constraints.endConstraint.EndPositionConstraint.nodeId, b.id);
  assert.equal(line.constraints.startConstraint.StartPositionConstraint.px, 1); assert.equal(line.graphic.Line.controlPath.length, 3); assert.equal(line.graphic.Line.strokeColor, '#123456');
  assert.equal(line.layerId, 'drawio-1'); assert.ok(warnings.length); nativeReopen(doc);
});

test('draw.io compressed pages and wrapper cells import without a remote service', async () => {
  const model = graph(`<UserObject id="wrapped" label="Wrapped"><mxCell vertex="1" parent="1"><mxGeometry x="1" y="2" width="30" height="40" as="geometry"/></mxCell></UserObject>`);
  const compressed = deflateRawSync(Buffer.from(encodeURIComponent(model))).toString('base64');
  const xml = `<mxfile><diagram name="One">${compressed}</diagram><diagram name="Two">${model}</diagram></mxfile>`;
  const result = await importText(xml, { format: 'drawio' });
  assert.equal(result.pages.length, 2); assert.equal(result.doc, result.pages[0].doc); assert.equal(bySource(result.doc, 'wrapped').width, 30);
  for (const page of result.pages) { assert.equal(page.doc.metadata.gluffyImport.source, xml); assert.equal(page.doc.gluffyImport, undefined); nativeReopen(page.doc); }
  assert.ok(result.warnings.some(warning => /2 pages/.test(warning)));
});

test('draw.io preserves translated groups and makes unknown stencils read-only placeholders', async () => {
  const xml = graph(vertex('g', '', 'group;', 'x="100" y="200" width="300" height="200"') + vertex('child', 'Child', '', 'x="20" y="30" width="100" height="50"', 'g') + vertex('image', 'Untrusted', 'shape=image;image=https://example.invalid/a.svg;'));
  const { doc, warnings } = await importText(xml, { format: 'drawio' });
  const g = bySource(doc, 'g'), nested = bySource(doc, 'child'), image = bySource(doc, 'image');
  assert.equal(g.graphic, null); assert.equal(g.uid, 'gluffy:object/shape.basic.basic_v1.default.group'); assert.ok(g.children.includes(nested)); assert.equal(nested.x, 20); assert.equal(nested.y, 30);
  assert.equal(image.graphic.type, 'ImportedUnsupported'); assert.equal(image.gluffy.importUnsupported, true);
  assert.ok(warnings.some(warning => /read-only/.test(warning))); assert.ok(warnings.some(warning => /not fetched/.test(warning))); nativeReopen(doc);
  await assert.rejects(importText(graph(vertex('a', '', '', '', 'b') + vertex('b', '', '', '', 'a')), { format: 'drawio' }), /cycle/);
});

const vdx = `<VisioDocument><Pages><Page ID="0" Name="Visio page"><PageSheet><PageProps><PageWidth>10</PageWidth><PageHeight>8</PageHeight></PageProps></PageSheet><Shapes><Shape ID="1" NameU="Rectangle"><XForm><PinX>2</PinX><PinY>6</PinY><Width>2</Width><Height>1</Height><LocPinX>1</LocPinX><LocPinY>0.5</LocPinY></XForm><Text>First &amp; second</Text></Shape><Shape ID="2" NameU="Decision"><XForm><PinX>6</PinX><PinY>4</PinY><Width>2</Width><Height>2</Height></XForm></Shape><Shape ID="3" OneD="1"><XForm1D><BeginX>3</BeginX><BeginY>6</BeginY><EndX>5</EndX><EndY>4</EndY></XForm1D><Line><EndArrow>1</EndArrow></Line><Text>Flow</Text></Shape></Shapes><Connects><Connect FromSheet="3" FromCell="BeginX" ToSheet="1"/><Connect FromSheet="3" FromCell="EndX" ToSheet="2"/></Connects></Page></Pages></VisioDocument>`;

test('VDX converts units, inverted Y, labels, basic geometry and connector references', async () => {
  const { doc, format } = await importText(vdx, { fileName: 'drawing.vdx' });
  assert.equal(format, 'vdx'); assert.equal(doc.stage.width, 960); assert.equal(doc.stage.height, 768);
  const a = bySource(doc, '1'), b = bySource(doc, '2'), line = bySource(doc, '3');
  assert.equal(a.x, 96); assert.equal(a.y, 144); assert.equal(a.width, 192); assert.match(b.graphic.Shape.tid, /diamond/);
  assert.ok(listObjects(doc).some(object => object.text === 'First & second'));
  assert.equal(line.constraints.startConstraint.StartPositionConstraint.nodeId, a.id); assert.equal(line.constraints.endConstraint.EndPositionConstraint.nodeId, b.id);
  assert.equal(line.graphic.Line.endArrow, 1); assert.equal(doc.metadata.gluffyImport.source, vdx); nativeReopen(doc);
});

test('VSDX reads deflated XML parts, relationships and cached master values into editable objects', async () => {
  const parts = {
    'visio/pages/pages.xml': '<Pages xmlns:r="relationships"><Page ID="0" Name="Package page"><PageSheet><Cell N="PageWidth" V="12"/><Cell N="PageHeight" V="9"/></PageSheet><Rel r:id="rId1"/></Page></Pages>',
    'visio/pages/_rels/pages.xml.rels': '<Relationships><Relationship Id="rId1" Target="page1.xml"/><Relationship Id="rOther" Target="https://example.invalid/private" TargetMode="External"/></Relationships>',
    'visio/pages/page1.xml': '<PageContents><Shapes><Shape ID="10" Master="7"><Cell N="PinX" V="2"/><Cell N="PinY" V="6"/><Text>Hello</Text></Shape></Shapes></PageContents>',
    'visio/masters/masters.xml': '<Masters xmlns:r="relationships"><Master ID="7" NameU="Ellipse"><Rel r:id="m1"/></Master></Masters>',
    'visio/masters/_rels/masters.xml.rels': '<Relationships><Relationship Id="m1" Target="master1.xml"/></Relationships>',
    'visio/masters/master1.xml': '<MasterContents><Shapes><Shape ID="0"><Cell N="Width" V="3"/><Cell N="Height" V="2"/></Shape></Shapes></MasterContents>',
    'visio/media/image1.png': 'synthetic media not decoded',
  };
  const bytes = zip(parts), result = await importDiagram(file('diagram.vsdx', bytes)), raw = bySource(result.doc, '10');
  assert.equal(result.format, 'vsdx'); assert.equal(result.doc.stage.width, 1152); assert.equal(raw.width, 288); assert.equal(raw.height, 192); assert.match(raw.graphic.Shape.tid, /ellipse/);
  assert.equal(result.doc.metadata.gluffyImport.encoding, 'base64'); assert.deepEqual(Buffer.from(result.doc.metadata.gluffyImport.source, 'base64'), bytes);
  assert.ok(result.warnings.some(warning => /media/.test(warning))); nativeReopen(result.doc);
});

test('Visio imports layer visibility/locks and first text style, preserving unsupported paths read-only', async () => {
  const xml = `<VisioDocument><Pages><Page Name="Layers"><PageSheet><Section N="Layer"><Row IX="0"><Cell N="Name" V="Hidden locked"/><Cell N="Visible" V="0"/><Cell N="Lock" V="1"/></Row><Row IX="1"><Cell N="Name" V="Other"/></Row></Section></PageSheet><Shapes><Shape ID="1"><Cell N="LayerMember" V="0;1"/><Cell N="LineColor" V="2"/><Section N="Character"><Row IX="0"><Cell N="Size" V="0.25"/><Cell N="Color" V="4"/><Cell N="Style" V="3"/></Row></Section><Text>Styled</Text></Shape><Shape ID="2"><Section N="Geometry"><Row T="NURBSTo"/></Section></Shape></Shapes></Page></Pages></VisioDocument>`;
  const { doc, warnings } = await importText(xml, { format: 'vdx' });
  assert.equal(doc.stage.layers[0].visible, false); assert.equal(doc.stage.layers[0].locked, true);
  const raw = bySource(doc, '1'); assert.equal(raw.layerId, 'visio-0'); assert.equal(raw.gluffy.style.fontSize, 24); assert.equal(raw.gluffy.style.fontWeight, 'bold'); assert.equal(raw.gluffy.style.fontStyle, 'italic'); assert.equal(raw.gluffy.style.textColor, '#0000ff'); assert.equal(raw.graphic.Shape.strokeColor, '#ff0000');
  assert.equal(bySource(doc, '2').graphic.type, 'ImportedUnsupported'); assert.ok(warnings.some(warning => /first layer/.test(warning))); nativeReopen(doc);
});

test('ZIP rejects corruption, path traversal, encryption and advertised expansion bombs', async () => {
  assert.equal(new TextDecoder().decode((await readDiagramZip(zip({ 'part.xml': '<ok/>' }, { store: true }))).get('part.xml')), '<ok/>');
  for (const bytes of [zip({ '../escape.xml': 'x' }), zip({ '/absolute.xml': 'x' }), zip({ 'x': 'contents' }, { flags: 1 }), zip({ 'x': 'contents' }, { badCRC: true }), zip({ 'x': 'x' }, { expandedSize: 26 * 1024 * 1024 }), Buffer.from('invalid')]) await assert.rejects(readDiagramZip(bytes));
});

test('unsupported local formats and oversized files fail explicitly', async () => {
  await assert.rejects(importDiagram(file('drawing.pdf', Buffer.from('x'))), /extension/);
  await assert.rejects(importDiagram({ name: 'huge.drawio', size: 26 * 1024 * 1024, arrayBuffer: async () => { throw new Error('should not read'); } }), /25 MB/);
  await assert.rejects(importText('<unrecognised/>', { fileName: 'unknown.xml' }), /Unsupported diagram format/);
});
