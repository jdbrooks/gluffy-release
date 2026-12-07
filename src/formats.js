/** Local diagram importers. Conversion is explicit; the original source is retained. */
import { parseGliffy } from './gliffy.js';
import { parseDiagramJSON } from './native-file.js';
import { createDocument, parseDocument, serializeDocument, addShape, plainText } from './document.js';

const LIMIT = 25 * 1024 * 1024;
const MAX_XML_NODES = 100000;
const MAX_XML_DEPTH = 100;
const decoder = new TextDecoder('utf-8', { fatal: true });
const encoder = new TextEncoder();
export const supportedFormats = Object.freeze([
  { id: 'gluffy', label: 'Gluffy document', extensions: ['gluffy'], fidelity: 'native' },
  { id: 'gliffy', label: 'Gliffy JSON import', extensions: ['gliffy', 'gon', 'json'], fidelity: 'preserved-import' },
  { id: 'gxml', label: 'Gliffy JSON in XML', extensions: ['gxml'], fidelity: 'wrapper-only' },
  { id: 'drawio', label: 'draw.io XML', extensions: ['drawio', 'xml'], fidelity: 'conversion' },
  { id: 'vdx', label: 'Visio XML drawing', extensions: ['vdx'], fidelity: 'conversion' },
  { id: 'vsdx', label: 'Visio packaged drawing', extensions: ['vsdx'], fidelity: 'conversion' },
]);

function boundedText(text) {
  if (typeof text !== 'string' || encoder.encode(text).length > LIMIT) throw new Error('Diagram files must be text under 25 MB.');
  return text.replace(/^\uFEFF/, '');
}
function entity(text) {
  if (/&(?!(?:amp|lt|gt|quot|apos|#(?:\d+|x[\da-f]+));)/i.test(text)) throw new Error('Invalid XML entity reference.');
  return text.replace(/&([^;\s]+);/g, (_, name) => {
    const values = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
    if (Object.hasOwn(values, name)) return values[name];
    if (/^#(?:\d+|x[\da-f]+)$/i.test(name)) {
      const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      if (code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)) return String.fromCodePoint(code);
    }
    throw new Error('XML contains an unsupported or invalid entity. External entities are not allowed.');
  });
}
const local = name => name.split(':').at(-1);
const kids = (node, name) => node.children.filter(child => child.name === name);
const child = (node, name) => node.children.find(item => item.name === name);
const descendants = (node, name) => {
  const result = [], stack = [...node.children].reverse();
  while (stack.length) { const item = stack.pop(); if (!name || item.name === name) result.push(item); for (let i = item.children.length - 1; i >= 0; i--) stack.push(item.children[i]); }
  return result;
};
const textContent = node => node ? node.parts.map(part => typeof part === 'string' ? part : textContent(part)).join('') : '';

/** Small, non-validating XML reader: no DTD, entities, scripts, fetches or DOM insertion. */
export function parseDiagramXML(input) {
  const text = boundedText(input);
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(text)) throw new Error('XML document types and entity declarations are not allowed.');
  const document = { name: '#document', attrs: Object.create(null), children: [], parts: [] };
  const stack = [document]; let offset = 0, count = 0;
  while (offset < text.length) {
    if (text[offset] !== '<') {
      const next = text.indexOf('<', offset), end = next < 0 ? text.length : next;
      const value = entity(text.slice(offset, end));
      if (stack.length === 1 && value.trim()) throw new Error('Unexpected text outside the XML root element.');
      stack.at(-1).parts.push(value); offset = end; continue;
    }
    if (text.startsWith('<!--', offset)) { const end = text.indexOf('-->', offset + 4); if (end < 0) throw new Error('Unclosed XML comment.'); offset = end + 3; continue; }
    if (text.startsWith('<![CDATA[', offset)) { const end = text.indexOf(']]>', offset + 9); if (end < 0 || stack.length === 1) throw new Error('Invalid XML CDATA.'); stack.at(-1).parts.push(text.slice(offset + 9, end)); offset = end + 3; continue; }
    if (text.startsWith('<?', offset)) { const end = text.indexOf('?>', offset + 2); if (end < 0) throw new Error('Unclosed XML instruction.'); offset = end + 2; continue; }
    if (text.startsWith('</', offset)) {
      const match = /^<\/([\w:.-]+)\s*>/.exec(text.slice(offset));
      if (!match || stack.length === 1 || stack.at(-1).qualifiedName !== match[1]) throw new Error('XML closing tags do not match.');
      stack.pop(); offset += match[0].length; continue;
    }
    const start = /^<([\w:.-]+)/.exec(text.slice(offset));
    if (!start) throw new Error('Unsupported XML syntax.');
    const attrs = Object.create(null); let cursor = offset + start[0].length, closed = false, selfClosing = false;
    while (cursor < text.length) {
      const space = /^\s*/.exec(text.slice(cursor))[0]; cursor += space.length;
      if (text.startsWith('/>', cursor)) { selfClosing = closed = true; cursor += 2; break; }
      if (text[cursor] === '>') { closed = true; cursor++; break; }
      const attribute = /^([\w:.-]+)\s*=\s*(["'])([\s\S]*?)\2/.exec(text.slice(cursor));
      if (!attribute || !space || Object.hasOwn(attrs, attribute[1])) throw new Error('Invalid or duplicate XML attribute.');
      if (attribute[3].includes('<')) throw new Error('Unescaped XML attribute markup.');
      attrs[attribute[1]] = entity(attribute[3]); cursor += attribute[0].length;
    }
    if (!closed) throw new Error('Unclosed XML element.');
    if (++count > MAX_XML_NODES || stack.length > MAX_XML_DEPTH) throw new Error('XML diagram exceeds the safe nesting or element limit.');
    const node = { name: local(start[1]), qualifiedName: start[1], attrs, children: [], parts: [] };
    stack.at(-1).children.push(node); stack.at(-1).parts.push(node);
    if (!selfClosing) stack.push(node);
    offset = cursor;
  }
  if (stack.length !== 1 || document.children.length !== 1) throw new Error('XML requires one complete root element.');
  return document.children[0];
}

function base64(bytes) {
  let result = '';
  for (let i = 0; i < bytes.length; i += 16384) result += String.fromCharCode(...bytes.subarray(i, i + 16384));
  return btoa(result);
}
function unbase64(text) {
  const compact = text.replace(/\s/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(compact) || compact.length % 4 === 1) throw new Error('Invalid Base64 diagram content.');
  let data; try { data = atob(compact); } catch { throw new Error('Invalid Base64 diagram content.'); }
  return Uint8Array.from(data, char => char.charCodeAt(0));
}
async function inflate(bytes, expected) {
  if (typeof DecompressionStream !== 'function') throw new Error('This browser cannot decompress this file. Export uncompressed XML instead.');
  let stream;
  try { stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')); }
  catch { throw new Error('This browser cannot read raw DEFLATE. Export uncompressed XML instead.'); }
  const reader = stream.getReader(), chunks = []; let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read(); if (done) break;
      size += value.length;
      if (size > LIMIT || (expected != null && size > expected)) { await reader.cancel(); throw new Error('Decompressed diagram exceeds the safe size limit.'); }
      chunks.push(value);
    }
  } catch (error) { throw new Error(`Cannot decompress diagram: ${error.message}`); }
  if (expected != null && size !== expected) throw new Error('ZIP entry has an invalid uncompressed length.');
  const output = new Uint8Array(size); let cursor = 0;
  for (const value of chunks) { output.set(value, cursor); cursor += value.length; }
  return output;
}
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = crc >>> 1 ^ (crc & 1 ? 0xedb88320 : 0); }
  return (crc ^ 0xffffffff) >>> 0;
}
export async function readDiagramZip(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length > LIMIT) throw new Error('ZIP diagram exceeds 25 MB.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) if (view.getUint32(i, true) === 0x06054b50 && i + 22 + view.getUint16(i + 20, true) === bytes.length) { end = i; break; }
  if (end < 0) throw new Error('Invalid ZIP directory.');
  if (view.getUint16(end + 4, true) || view.getUint16(end + 6, true)) throw new Error('Multi-disk ZIP diagrams are unsupported.');
  const count = view.getUint16(end + 10, true), directorySize = view.getUint32(end + 12, true), directoryOffset = view.getUint32(end + 16, true);
  if (count > 2000 || directoryOffset + directorySize > end || count === 0xffff) throw new Error('ZIP diagram has an unsupported or oversized directory.');
  const entries = new Map(); let cursor = directoryOffset, expanded = 0;
  for (let n = 0; n < count; n++) {
    if (cursor + 46 > end || view.getUint32(cursor, true) !== 0x02014b50) throw new Error('Invalid ZIP entry.');
    const flags = view.getUint16(cursor + 8, true), method = view.getUint16(cursor + 10, true), checksum = view.getUint32(cursor + 16, true), compressed = view.getUint32(cursor + 20, true), size = view.getUint32(cursor + 24, true);
    const nameSize = view.getUint16(cursor + 28, true), extraSize = view.getUint16(cursor + 30, true), commentSize = view.getUint16(cursor + 32, true), offset = view.getUint32(cursor + 42, true);
    if (cursor + 46 + nameSize + extraSize + commentSize > end) throw new Error('Invalid ZIP filename length.');
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameSize)); cursor += 46 + nameSize + extraSize + commentSize;
    if (flags & 1 || ![0, 8].includes(method)) throw new Error('Encrypted or unsupported ZIP compression.');
    if (name.startsWith('/') || name.includes('\\') || name.split('/').includes('..') || entries.has(name)) throw new Error('Unsafe or duplicate ZIP entry path.');
    if ((expanded += size) > LIMIT || size > LIMIT || compressed === 0xffffffff || size === 0xffffffff || offset + 30 > directoryOffset) throw new Error('ZIP expanded contents exceed the safe limit.');
    if (view.getUint32(offset, true) !== 0x04034b50 || view.getUint16(offset + 8, true) !== method || view.getUint16(offset + 6, true) !== flags) throw new Error('Invalid ZIP local entry.');
    const dataOffset = offset + 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true);
    if (dataOffset + compressed > directoryOffset) throw new Error('ZIP entry extends outside its data.');
    if (decoder.decode(bytes.subarray(offset + 30, offset + 30 + view.getUint16(offset + 26, true))) !== name) throw new Error('ZIP local and directory filenames differ.');
    const compressedBytes = bytes.subarray(dataOffset, dataOffset + compressed);
    const data = method === 0 ? compressedBytes.slice() : await inflate(compressedBytes, size);
    if (data.length !== size || crc32(data) !== checksum) throw new Error('ZIP entry failed its integrity check.');
    entries.set(name, data);
  }
  if (cursor !== directoryOffset + directorySize) throw new Error('ZIP directory size mismatch.');
  return entries;
}

const num = (value, fallback = 0) => Number.isFinite(Number(value)) ? Math.max(-1e7, Math.min(1e7, Number(value))) : fallback;
const positive = (value, fallback) => Math.max(1, num(value, fallback));
const safeColour = (value, fallback) => typeof value === 'string' && /^(?:#[\da-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]+)$/i.test(value) ? value : fallback;
const rawById = (doc, id) => doc.stage.objects.find(item => item.id === id);
function unsupported(doc, label, props, source) {
  const id = addShape(doc, 'rect', { ...props, text: '' });
  const raw = rawById(doc, id); raw.children = [];
  raw.graphic = { type: 'ImportedUnsupported', ImportedUnsupported: { label, source } };
  raw.gluffy = { importUnsupported: true, label };
  return raw;
}
function lineObject(doc, points, label, style = {}) {
  const [x, y] = points[0], xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const id = addShape(doc, 'rect', { x, y, width: Math.max(1, Math.max(...xs) - Math.min(...xs)), height: Math.max(1, Math.max(...ys) - Math.min(...ys)), text: label });
  const raw = rawById(doc, id); raw.uid = 'gluffy:object/shape.basic.basic_v1.default.line';
  raw.graphic = { type: 'Line', Line: { strokeColor: safeColour(style.strokeColor, '#334155'), strokeWidth: Math.max(0, num(style.strokeWidth, 2)), fillColor: 'none', startArrow: Number.isInteger(style.startArrow) ? style.startArrow : style.startArrow ? 1 : 0, endArrow: Number.isInteger(style.endArrow) ? style.endArrow : style.endArrow ? 1 : 0, interpolationType: style.ortho ? 'orthogonal' : 'linear', ortho: Boolean(style.ortho), controlPath: points.map(([px, py]) => [px - x, py - y]), dashStyle: style.dashed ? 'dash' : null, lockSegments: {} } };
  return raw;
}
function constraint(raw, end, target, point) {
  if (!target) return;
  const key = end === 'start' ? 'startConstraint' : 'endConstraint', type = end === 'start' ? 'StartPositionConstraint' : 'EndPositionConstraint';
  raw.constraints ??= { constraints: [] };
  raw.constraints[key] = { type, [type]: { nodeId: target.raw.id, px: Math.max(0, Math.min(1, (point[0] - target.x) / target.width)), py: Math.max(0, Math.min(1, (point[1] - target.y) / target.height)) } };
}
function retainSource(doc, source, format, fileName, encoding = 'utf8') {
  const record = { format, fileName: String(fileName || `Imported.${format}`).slice(0, 255), encoding, source, converted: true };
  if (doc.metadata && typeof doc.metadata === 'object' && !Array.isArray(doc.metadata) && !Object.hasOwn(doc.metadata, 'gluffyImport')) doc.metadata.gluffyImport = record;
  else { let key = 'gluffyImport'; while (Object.hasOwn(doc, key)) key += '_'; doc[key] = record; }
}
function finish(doc, warnings, format, fileName, source, encoding) {
  retainSource(doc, source, format, fileName, encoding);
  // A converted document must remain reopenable under the native size/depth contract.
  parseDocument(serializeDocument(doc));
  return { doc, warnings: [...new Set(warnings)], format };
}
function pageDocument(name) { const doc = createDocument(); doc.metadata.title = name || 'Imported diagram'; return doc; }
function convertedPages(pages, format, fileName, source, encoding) {
  const warnings = pages.flatMap(page => page.warnings);
  if (pages.length > 1) warnings.push(`This drawing contains ${pages.length} pages. Choose a page to edit; the original source retains every page.`);
  for (const page of pages) { retainSource(page.doc, source, format, fileName, encoding); parseDocument(serializeDocument(page.doc)); }
  return { doc: pages[0].doc, warnings: [...new Set(warnings)], format, pages: pages.map(({ name, doc }) => ({ name, doc })) };
}

function drawioStyle(text = '') {
  const style = Object.create(null);
  for (const field of text.split(';')) { if (!field) continue; const index = field.indexOf('='); if (index < 0) style[field] = true; else style[field.slice(0, index)] = field.slice(index + 1); }
  return style;
}
function drawioKind(style) {
  const shape = style.shape || (style.ellipse ? 'ellipse' : style.rhombus ? 'rhombus' : style.text ? 'text' : 'rectangle');
  return { rectangle: 'rect', rect: 'rect', ellipse: 'ellipse', rhombus: 'diamond', diamond: 'diamond', text: 'text', label: 'rect' }[shape];
}
function drawioArrow(name, filled = '1') {
  if (!name || name === 'none') return 0;
  if (name === 'block' || name === 'blockThin') return filled === '0' ? 3 : 2;
  if (name === 'diamond' || name === 'diamondThin') return filled === '0' ? 5 : 7;
  return { classic: 8, classicThin: 8, open: 1, openThin: 1, oval: 15, ERmany: 14, ERone: 12, ERmandOne: 11, ERoneToMany: 10, ERzeroToMany: 9, ERzeroToOne: 13 }[name] || 1;
}
function drawioPage(model, name) {
  const doc = pageDocument(name), warnings = ['Converted draw.io diagram: inspect appearance and keep the original file.'];
  const graphRoot = child(model, 'root');
  if (!graphRoot) throw new Error('draw.io XML is missing mxGraphModel/root.');
  const cells = descendants(graphRoot, 'mxCell').map(node => {
    const wrapper = graphRoot.children.find(item => item.children.includes(node));
    return { node, attrs: { ...node.attrs, ...(wrapper && wrapper !== node && ['object', 'UserObject'].includes(wrapper.name) ? { id: wrapper.attrs.id || node.attrs.id, value: wrapper.attrs.label || wrapper.attrs.value || node.attrs.value } : {}) } };
  });
  if (cells.length > 25000) throw new Error('draw.io diagram contains too many cells.');
  const byId = new Map();
  for (const cell of cells) { if (!cell.attrs.id || byId.has(cell.attrs.id)) throw new Error('draw.io cells require unique IDs.'); byId.set(cell.attrs.id, cell); }
  const layers = cells.filter(cell => cell.attrs.parent === '0' && cell.attrs.vertex !== '1' && cell.attrs.edge !== '1');
  if (layers.length) doc.stage.layers = layers.map((cell, index) => ({ guid: `drawio-${cell.attrs.id}`, name: plainText(cell.attrs.value || `Layer ${index + 1}`), order: index, active: index === 0, visible: cell.attrs.visible !== '0', locked: drawioStyle(cell.attrs.style).locked === '1' }));
  const converted = new Map(), geoCache = new Map();
  function geometry(cell, trail = new Set()) {
    if (geoCache.has(cell.attrs.id)) return geoCache.get(cell.attrs.id);
    if (trail.has(cell.attrs.id) || trail.size > 80) throw new Error('draw.io parent references contain a cycle or excessive nesting.');
    trail.add(cell.attrs.id);
    const g = child(cell.node, 'mxGeometry'), parentCell = byId.get(cell.attrs.parent);
    const parent = parentCell?.attrs.vertex === '1' ? geometry(parentCell, trail) : { x: 0, y: 0, width: 0, height: 0, layerId: `drawio-${cell.attrs.parent}` };
    const relative = g?.attrs.relative === '1', offset = g && kids(g, 'mxPoint').find(point => point.attrs.as === 'offset');
    const result = { x: parent.x + num(g?.attrs.x) * (relative ? parent.width : 1) + num(offset?.attrs.x), y: parent.y + num(g?.attrs.y) * (relative ? parent.height : 1) + num(offset?.attrs.y), width: positive(g?.attrs.width, 120), height: positive(g?.attrs.height, 70), layerId: parent.layerId || doc.stage.layers[0].guid };
    geoCache.set(cell.attrs.id, result); return result;
  }
  for (const cell of cells.filter(item => item.attrs.vertex === '1')) {
    const style = drawioStyle(cell.attrs.style), props = geometry(cell), label = plainText(cell.attrs.value || '');
    const group = Boolean(style.group) || style.shape === 'swimlane';
    const kind = group ? 'rect' : drawioKind(style);
    let raw;
    if (!kind) { raw = unsupported(doc, label, props, { format: 'drawio', id: cell.attrs.id }); warnings.push('Some specialised draw.io stencils are preserved as read-only placeholders.'); }
    else {
      const id = addShape(doc, kind, { ...props, text: label, fill: safeColour(style.fillColor, '#ffffff'), stroke: safeColour(style.strokeColor, '#334155') }); raw = rawById(doc, id);
      raw.rotation = num(style.rotation);
      if (raw.graphic.Shape) Object.assign(raw.graphic.Shape, { strokeWidth: Math.max(0, num(style.strokeWidth, 2)), opacity: Math.max(0, Math.min(1, num(style.opacity, 100) / 100)), dropShadow: style.shadow === '1', dashStyle: style.dashed === '1' ? 'dash' : null, gradient: Boolean(style.gradientColor), ...(style.gradientColor ? { gradientColor: safeColour(style.gradientColor, '#ffffff') } : {}) });
      raw.gluffy = { style: { fontFamily: String(style.fontFamily || 'Arial').slice(0, 100), fontSize: Math.max(6, Math.min(200, num(style.fontSize, 14))), textColor: safeColour(style.fontColor, '#314d53'), fontWeight: num(style.fontStyle) & 1 ? 'bold' : 'normal', fontStyle: num(style.fontStyle) & 2 ? 'italic' : 'normal', textDecoration: num(style.fontStyle) & 4 ? 'underline' : 'none', textAlign: ['left', 'center', 'right'].includes(style.align) ? style.align : 'center', verticalAlign: ['top', 'middle', 'bottom'].includes(style.verticalAlign) ? style.verticalAlign : 'middle' } };
      if (group) { raw.gluffy.group = true; raw.gluffy.container = style.shape === 'swimlane'; if (!label) raw.children = []; raw.uid = 'gluffy:object/shape.basic.basic_v1.default.group'; raw.graphic = null; }
    }
    raw.layerId = props.layerId; raw.hidden = cell.attrs.visible === '0'; raw.lockShape = style.locked === '1';
    raw.gluffy ??= {}; raw.gluffy.source = { format: 'drawio', id: cell.attrs.id, style: cell.attrs.style || '' };
    converted.set(cell.attrs.id, { raw, ...props });
  }
  for (const cell of cells.filter(item => item.attrs.edge === '1')) {
    const style = drawioStyle(cell.attrs.style), g = child(cell.node, 'mxGeometry'), parent = byId.get(cell.attrs.parent), parentGeo = parent?.attrs.vertex === '1' ? geometry(parent) : { x: 0, y: 0 };
    const source = converted.get(cell.attrs.source), target = converted.get(cell.attrs.target);
    const point = as => g && kids(g, 'mxPoint').find(p => p.attrs.as === as);
    const start = point('sourcePoint'), end = point('targetPoint');
    const a = source ? [source.x + source.width * num(style.exitX, .5), source.y + source.height * num(style.exitY, .5)] : [parentGeo.x + num(start?.attrs.x), parentGeo.y + num(start?.attrs.y)];
    const b = target ? [target.x + target.width * num(style.entryX, .5), target.y + target.height * num(style.entryY, .5)] : [parentGeo.x + num(end?.attrs.x, 100), parentGeo.y + num(end?.attrs.y, 100)];
    const bends = g ? descendants(g, 'mxPoint').filter(p => !p.attrs.as).map(p => [parentGeo.x + num(p.attrs.x), parentGeo.y + num(p.attrs.y)]) : [];
    const orthogonal = /orthogonal|elbow|entityRelation/i.test(style.edgeStyle || '');
    if (orthogonal && !bends.length && a[0] !== b[0] && a[1] !== b[1]) bends.push([(a[0] + b[0]) / 2, a[1]], [(a[0] + b[0]) / 2, b[1]]);
    const raw = lineObject(doc, [a, ...bends, b], plainText(cell.attrs.value || ''), { ...style, ortho: orthogonal, dashed: style.dashed === '1', startArrow: drawioArrow(style.startArrow, style.startFill), endArrow: drawioArrow(style.endArrow ?? 'classic', style.endFill) });
    constraint(raw, 'start', source, a); constraint(raw, 'end', target, b);
    raw.layerId = source?.layerId || target?.layerId || `drawio-${cell.attrs.parent}`;
    raw.hidden = cell.attrs.visible === '0'; raw.lockShape = style.locked === '1';
    raw.gluffy = { source: { format: 'drawio', id: cell.attrs.id, style: cell.attrs.style || '' } };
    if (style.curved === '1') { raw.gluffyConnector = { route: 'curved' }; raw.graphic.Line.interpolationType = 'quadratic'; warnings.push('Curved draw.io edges use Gluffy’s curve approximation.'); }
  }
  // Recreate known translation/rotation groups rather than discarding grouping.
  for (const cell of cells.filter(item => item.attrs.vertex === '1')) {
    const entry = converted.get(cell.attrs.id), parent = converted.get(cell.attrs.parent);
    if (parent?.raw.gluffy?.group && entry) {
      doc.stage.objects.splice(doc.stage.objects.indexOf(entry.raw), 1);
      entry.raw.x = entry.x - parent.x; entry.raw.y = entry.y - parent.y; parent.raw.children.push(entry.raw);
    }
  }
  doc.stage.width = positive(model.attrs.pageWidth, 1600); doc.stage.height = positive(model.attrs.pageHeight, 1000);
  doc.stage.gridOn = model.attrs.grid !== '0'; doc.stage.snapToGrid = model.attrs.grid !== '0'; doc.stage.drawingGuidesOn = model.attrs.guides !== '0';
  if (cells.some(cell => cell.attrs.link || cell.attrs.tooltip || /image=|shape=image/.test(cell.attrs.style || ''))) warnings.push('External links, image URLs and specialised metadata remain in the original source; imported URLs are not fetched.');
  return { doc, warnings };
}

async function importDrawio(text, fileName) {
  const root = parseDiagramXML(text), pages = [];
  if (root.name === 'mxGraphModel') pages.push({ name: fileName?.replace(/\.[^.]+$/, '') || 'Page 1', model: root });
  else if (root.name === 'mxfile') {
    for (const [index, diagram] of kids(root, 'diagram').entries()) {
      let model = child(diagram, 'mxGraphModel');
      if (!model) {
        const body = textContent(diagram).trim();
        if (!body) throw new Error('draw.io page has no content.');
        if (body.startsWith('<')) model = parseDiagramXML(body);
        else {
          const inflated = decoder.decode(await inflate(unbase64(body)));
          let xml; try { xml = inflated.startsWith('%') ? decodeURIComponent(inflated) : inflated; } catch { throw new Error('Invalid encoded draw.io page.'); }
          model = parseDiagramXML(xml);
        }
      }
      if (model.name !== 'mxGraphModel') throw new Error('Unsupported draw.io page content.');
      pages.push({ name: diagram.attrs.name || `Page ${index + 1}`, model });
    }
  } else throw new Error('This XML is not a draw.io diagram.');
  if (!pages.length || pages.length > 100) throw new Error('draw.io requires between one and 100 pages.');
  const results = pages.map(page => ({ name: page.name, ...drawioPage(page.model, page.name) }));
  return convertedPages(results, 'drawio', fileName, text);
}

function visioCells(shape) {
  const values = Object.create(null);
  for (const cell of kids(shape, 'Cell')) values[cell.attrs.N] = cell.attrs.V ?? '';
  for (const sectionName of ['XForm', 'XForm1D', 'Line', 'Fill', 'TextBlock', 'PageProps', 'Protection']) {
    const section = child(shape, sectionName);
    if (section) for (const cell of section.children) values[cell.name] = textContent(cell);
  }
  return values;
}
function visioKind(shape, master, cells) {
  const name = `${shape.attrs.NameU || shape.attrs.Name || ''} ${master?.attrs.NameU || master?.attrs.Name || ''}`.toLowerCase();
  if (/decision|diamond/.test(name)) return 'diamond';
  if (/ellipse|circle|terminator|start\/end/.test(name)) return 'ellipse';
  const geometry = descendants(shape, 'Section').filter(node => node.attrs.N === 'Geometry');
  if (geometry.some(section => descendants(section, 'Row').some(row => row.attrs.T === 'Ellipse')) || descendants(shape, 'Ellipse').length) return 'ellipse';
  if (shape.attrs.ForeignType || child(shape, 'ForeignData') || /image|picture|icon|stencil/.test(name)) return null;
  if (kindUnsupportedGeometry(shape)) return null;
  return 'rect';
}
function visioColour(value, fallback) {
  const indexed = ['#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff'];
  return indexed[value] || safeColour(value, fallback);
}
function visioSectionCells(shape, sectionName, legacyName) {
  const section = kids(shape, 'Section').find(section => section.attrs.N === sectionName);
  const row = section && child(section, 'Row');
  return row ? visioCells(row) : child(shape, legacyName) ? Object.fromEntries(child(shape, legacyName).children.map(node => [node.name, textContent(node)])) : {};
}
function visioLayers(sheet) {
  if (!sheet) return [];
  const section = kids(sheet, 'Section').find(section => section.attrs.N === 'Layer');
  const rows = section ? kids(section, 'Row') : kids(child(sheet, 'Layers') || { children: [] }, 'Layer');
  return rows.map((row, index) => {
    const cells = section ? visioCells(row) : Object.fromEntries(row.children.map(node => [node.name, textContent(node)]));
    const id = String(row.attrs.IX ?? index);
    return { guid: `visio-${id}`, name: plainText(cells.Name || `Layer ${index + 1}`), order: index, active: index === 0, visible: cells.Visible !== '0', locked: cells.Lock === '1' };
  });
}
function visioPage(page, { name, pageSheet, masters = new Map(), styles = new Map() } = {}) {
  const doc = pageDocument(name || page.attrs.Name || page.attrs.NameU), warnings = ['Converted Visio diagram: formulas, masters and complex geometry may differ. Keep and inspect the original.'];
  const sheet = pageSheet || child(page, 'PageSheet'), pc = sheet ? visioCells(sheet) : {};
  const pageWidth = Math.max(1, num(pc.PageWidth, 11)) * 96, pageHeight = Math.max(1, num(pc.PageHeight, 8.5)) * 96;
  doc.stage.width = pageWidth; doc.stage.height = pageHeight;
  const layers = visioLayers(sheet); if (layers.length) doc.stage.layers = layers;
  const map = new Map(), groups = [], lines = [];
  const shapesNode = child(page, 'Shapes');
  if (!shapesNode) return { doc, warnings: [...warnings, 'This Visio page contains no drawable shapes.'] };
  function visit(nodes, parent = null, parentHeight = pageHeight) {
    for (const shape of nodes) {
      const sourceId = shape.attrs.ID;
      if (!sourceId || map.has(sourceId)) throw new Error('Visio shapes require unique IDs per page.');
      const master = masters.get(shape.attrs.Master), masterShape = master && descendants(master, 'Shape').find(node => node.attrs.ID === shape.attrs.MasterShape) || (master && descendants(master, 'Shape')[0]);
      const cells = { ...(masterShape ? visioCells(masterShape) : {}), ...visioCells(shape) };
      for (const key of ['LineStyle', 'FillStyle', 'TextStyle']) if (styles.has(shape.attrs[key])) Object.assign(cells, { ...styles.get(shape.attrs[key]), ...cells });
      const width = positive(num(cells.Width, 1) * 96, 96), height = positive(num(cells.Height, .75) * 96, 72);
      const x = num(cells.PinX, width / 192) * 96 - num(cells.LocPinX, width / 192) * 96;
      const y = parentHeight - num(cells.PinY, height / 192) * 96 - height + num(cells.LocPinY, height / 192) * 96;
      const label = plainText(textContent(child(shape, 'Text')) || textContent(masterShape && child(masterShape, 'Text')));
      const isGroup = shape.attrs.Type === 'Group' || Boolean(child(shape, 'Shapes'));
      const isLine = shape.attrs.Type === 'Shape' && (cells.BeginX != null || cells.EndX != null || shape.attrs.OneD === '1') || cells.BeginX != null && cells.EndX != null;
      let raw;
      if (isLine) {
        const a = [num(cells.BeginX) * 96, parentHeight - num(cells.BeginY) * 96], b = [num(cells.EndX, 1) * 96, parentHeight - num(cells.EndY) * 96];
        raw = lineObject(doc, [a, b], label, { strokeColor: visioColour(cells.LineColor, '#334155'), strokeWidth: Math.max(.5, num(cells.LineWeight, 1 / 96) * 96), startArrow: num(cells.BeginArrow), endArrow: num(cells.EndArrow) });
        lines.push({ raw, shape, a, b, parent });
      } else {
        const kind = visioKind(shape, master, cells);
        if (!kind) { raw = unsupported(doc, label, { x, y, width, height }, { format: 'visio', id: sourceId }); warnings.push('Images and specialised Visio objects are retained as read-only placeholders.'); }
        else {
          const id = addShape(doc, kind, { x, y, width, height, text: label, fill: visioColour(cells.FillForegnd, '#ffffff'), stroke: visioColour(cells.LineColor, '#334155') }); raw = rawById(doc, id);
          if (raw.graphic.Shape) Object.assign(raw.graphic.Shape, { strokeWidth: Math.max(0, num(cells.LineWeight, 2 / 96) * 96), opacity: Math.max(0, Math.min(1, 1 - num(cells.FillForegndTrans))), dashStyle: num(cells.LinePattern, 1) > 1 ? 'dash' : null });
          raw.rotation = (-num(cells.Angle) * 180 / Math.PI) || 0;
          if (isGroup) { raw.uid = 'gluffy:object/shape.basic.basic_v1.default.group'; raw.graphic = null; raw.gluffy = { group: true }; if (!label) raw.children = []; groups.push(raw); }
        }
      }
      raw.lockShape = cells.LockMoveX === '1' && cells.LockMoveY === '1'; raw.lockAspectRatio = cells.LockAspect === '1';
      raw.gluffy ??= {}; raw.gluffy.source = { format: 'visio', id: sourceId, master: shape.attrs.Master || null };
      const char = { ...(masterShape ? visioSectionCells(masterShape, 'Character', 'Char') : {}), ...visioSectionCells(shape, 'Character', 'Char') };
      const para = visioSectionCells(shape, 'Paragraph', 'Para');
      raw.gluffy.style = { fontSize: Math.max(6, Math.min(200, num(char.Size, 14 / 96) * 96)), textColor: visioColour(char.Color, '#314d53'), fontWeight: num(char.Style) & 1 ? 'bold' : 'normal', fontStyle: num(char.Style) & 2 ? 'italic' : 'normal', textDecoration: num(char.Style) & 4 ? 'underline' : 'none', textAlign: ['left', 'center', 'right', 'justify'][num(para.HorzAlign, 1)] || 'center', verticalAlign: ['top', 'middle', 'bottom'][num(cells.VerticalAlign, 1)] || 'middle' };
      if (cells.LayerMember != null) {
        const members = String(cells.LayerMember).split(';').filter(Boolean);
        if (doc.stage.layers.some(layer => layer.guid === `visio-${members[0]}`)) raw.layerId = `visio-${members[0]}`;
        if (members.length > 1) warnings.push('Visio shapes belonging to multiple layers use their first layer in Gluffy; all memberships remain in the source.');
      }
      const worldX = (parent?.worldX || 0) + raw.x, worldY = (parent?.worldY || 0) + raw.y;
      const entry = { raw, x: worldX, y: worldY, worldX, worldY, width: raw.width, height: raw.height, parent };
      map.set(sourceId, entry);
      if (parent) { doc.stage.objects.splice(doc.stage.objects.indexOf(raw), 1); parent.raw.children.push(raw); }
      if (isGroup) visit(kids(child(shape, 'Shapes') || { children: [] }, 'Shape'), entry, height);
      if (Object.entries(cells).some(([key, value]) => /formula|^F$/.test(key) || /GUARD|THEMEVAL|Sheet\./i.test(value))) warnings.push('Some Visio formulas cannot be evaluated; cached numeric values or defaults were used.');
      if (!isGroup && !isLine && kindUnsupportedGeometry(shape)) warnings.push('Some Visio custom paths were approximated by their shape bounds. Original geometry is retained in the source.');
    }
  }
  visit(kids(shapesNode, 'Shape'));
  for (const connect of descendants(page, 'Connect')) {
    const line = map.get(connect.attrs.FromSheet), target = map.get(connect.attrs.ToSheet);
    if (!line || !target || line.raw.graphic.type !== 'Line') continue;
    const isStart = /^Begin/i.test(connect.attrs.FromCell || ''), points = line.raw.graphic.Line.controlPath;
    const p = points[isStart ? 0 : points.length - 1];
    constraint(line.raw, isStart ? 'start' : 'end', target, [line.x + p[0], line.y + p[1]]);
  }
  if (groups.some(group => group.rotation)) warnings.push('Rotated Visio groups need visual verification; complex parent transforms may differ.');
  return { doc, warnings };
}
function kindUnsupportedGeometry(shape) {
  return descendants(shape, 'Row').some(row => !['MoveTo', 'LineTo', 'Ellipse', 'Close', 'RelMoveTo', 'RelLineTo'].includes(row.attrs.T) && row.attrs.T) || descendants(shape, 'Geom').some(geom => geom.children.some(node => !['MoveTo', 'LineTo', 'Ellipse', 'NoFill', 'NoLine', 'NoShow', 'NoSnap', 'NoQuickDrag'].includes(node.name)));
}
function importVDX(text, fileName) {
  const root = parseDiagramXML(text);
  if (root.name !== 'VisioDocument') throw new Error('This XML is not a Visio VDX document.');
  const masters = new Map(kids(child(root, 'Masters') || { children: [] }, 'Master').map(node => [node.attrs.ID, node]));
  const styles = new Map(kids(child(root, 'StyleSheets') || { children: [] }, 'StyleSheet').map(node => [node.attrs.ID, visioCells(node)]));
  const pages = kids(child(root, 'Pages') || { children: [] }, 'Page');
  if (!pages.length || pages.length > 100) throw new Error('Visio drawing requires between one and 100 pages.');
  const converted = pages.map((page, index) => ({ name: page.attrs.Name || page.attrs.NameU || `Page ${index + 1}`, ...visioPage(page, { masters, styles }) }));
  return convertedPages(converted, 'vdx', fileName, text);
}
function resolvePart(base, target) {
  const path = [...base.split('/').slice(0, -1)];
  for (const segment of target.split('/')) { if (segment === '..') { if (!path.length) throw new Error('Unsafe package relationship.'); path.pop(); } else if (segment && segment !== '.') path.push(segment); }
  return path.join('/');
}
async function importVSDX(bytes, fileName) {
  const zip = await readDiagramZip(bytes);
  const xml = path => { if (!zip.has(path)) return null; return parseDiagramXML(decoder.decode(zip.get(path))); };
  const pagesRoot = xml('visio/pages/pages.xml');
  if (!pagesRoot) throw new Error('The ZIP file is not a supported Visio VSDX drawing.');
  const relations = xml('visio/pages/_rels/pages.xml.rels');
  const relationMap = new Map((relations?.children || []).filter(node => node.name === 'Relationship' && node.attrs.TargetMode !== 'External').map(node => [node.attrs.Id, resolvePart('visio/pages/pages.xml', node.attrs.Target)]));
  const document = xml('visio/document.xml');
  const styles = new Map((document ? descendants(document, 'StyleSheet') : []).map(node => [node.attrs.ID, visioCells(node)]));
  const masterIndex = xml('visio/masters/masters.xml'), masterRelations = xml('visio/masters/_rels/masters.xml.rels');
  const masterTargets = new Map((masterRelations?.children || []).filter(node => node.name === 'Relationship' && node.attrs.TargetMode !== 'External').map(node => [node.attrs.Id, resolvePart('visio/masters/masters.xml', node.attrs.Target)]));
  const masters = new Map();
  for (const master of masterIndex?.children || []) {
    if (master.name !== 'Master') continue;
    const rel = child(master, 'Rel'), target = masterTargets.get(rel?.attrs['r:id']);
    const contents = target && xml(target); if (contents) { contents.attrs.NameU = master.attrs.NameU; contents.attrs.Name = master.attrs.Name; masters.set(master.attrs.ID, contents); }
  }
  const pages = kids(pagesRoot, 'Page');
  if (!pages.length || pages.length > 100) throw new Error('Visio drawing requires between one and 100 pages.');
  const converted = [];
  for (const [index, page] of pages.entries()) {
    const rel = child(page, 'Rel'), target = relationMap.get(rel?.attrs['r:id']) || `visio/pages/page${index + 1}.xml`, content = xml(target);
    if (!content) throw new Error('Visio page relationship points to missing content.');
    converted.push({ name: page.attrs.Name || page.attrs.NameU || `Page ${index + 1}`, ...visioPage(content, { name: page.attrs.Name || page.attrs.NameU, pageSheet: child(page, 'PageSheet'), masters, styles }) });
  }
  const result = convertedPages(converted, 'vsdx', fileName, base64(bytes), 'base64');
  if ([...zip.keys()].some(path => /^visio\/media\//.test(path))) result.warnings.push('Embedded media remains in the retained original package; image placement may be represented by placeholders.');
  return result;
}

function importGXML(text, fileName) {
  if (text.trimStart().startsWith('{')) return { doc: parseGliffy(text), warnings: [], format: 'gliffy' };
  const root = parseDiagramXML(text);
  for (const node of [root, ...descendants(root)]) {
    const value = node.children.length ? '' : textContent(node).trim();
    if (value.startsWith('{')) {
      try { const doc = parseGliffy(value); return finish(doc, ['Unwrapped native Gliffy JSON from XML. Legacy XML-only GXML schemas are not covered by this adapter.'], 'gxml', fileName, text); } catch { /* Continue only across wrapper candidates. */ }
    }
  }
  throw new Error('This legacy GXML schema is not supported yet. Export the diagram as native JSON .gliffy; the original file has not been changed.');
}
export async function importText(input, { format, fileName = 'Imported diagram' } = {}) {
  const text = boundedText(input), extension = fileName.split('.').at(-1).toLowerCase();
  format = (format || extension || '').toLowerCase().replace(/^\./, '');
  if (['gluffy', 'gliffy', 'gon', 'json'].includes(format) || text.trimStart().startsWith('{')) return { ...parseDiagramJSON(text, { requireNative: format === 'gluffy' }), warnings: [] };
  if (format === 'gxml') return importGXML(text, fileName);
  const root = parseDiagramXML(text);
  if (format === 'vdx' || root.name === 'VisioDocument') return importVDX(text, fileName);
  if (['mxfile', 'mxGraphModel'].includes(root.name)) return importDrawio(text, fileName);
  throw new Error('Unsupported diagram format. Open .gluffy or import Gliffy JSON, draw.io XML, Visio VDX/VSDX, or a JSON-in-XML Gliffy wrapper.');
}
export async function importDiagram(file) {
  if (!file || typeof file.arrayBuffer !== 'function') throw new Error('Choose a local diagram file.');
  if (file.size > LIMIT) throw new Error('Diagram file exceeds 25 MB.');
  const name = String(file.name || 'Imported diagram'), extension = name.split('.').at(-1).toLowerCase();
  if (!supportedFormats.some(format => format.extensions.includes(extension))) throw new Error('This file extension is not supported.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length > LIMIT) throw new Error('Diagram file exceeds 25 MB.');
  if (extension === 'vsdx') return importVSDX(bytes, name);
  return importText(decoder.decode(bytes), { format: extension, fileName: name });
}
