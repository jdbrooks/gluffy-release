/** Native Gluffy document model. Complete records, including opaque imported fields, are retained. */
import { parseSafeJSON, validateDocumentStructure } from './document-json.js';
import { validateNativeIdentifiers } from './native-identifiers.js';
export { parseSafeJSON } from './document-json.js';
export const DOCUMENT_CONTENT_TYPE = 'application/vnd.gluffy+json';
const MAX_BYTES = 25 * 1024 * 1024;
const STENCILS = {
  rect: ['rectangle', 'gluffy:stencil/stencil.rectangle.basic_v1'],
  ellipse: ['ellipse', 'gluffy:stencil/stencil.ellipse.basic_v1'],
  diamond: ['diamond', 'gluffy:stencil/stencil.diamond.basic_v1'],
};
// Known native IDs use independently authored generic paths in libraries.js.
const NETWORK_TIDS = new Set(['comm_link', 'switch_3d', 'wireless_modem_3d', 'rack_server_1u_3d', 'hub_3d',
  'multi_u_server_3d', 'cloud', 'modem_3d', 'rack_2d', 'workstation_lcd_3d', 'telephone_3d', 'printer_3d',
  'copier_3d', 'router_3d', 'firewall_3d'].map(name => `gluffy:stencil/stencil.${name}.network_v3`));
const clone = value => JSON.parse(JSON.stringify(value));
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const number = (value, fallback = 0) => typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const sameId = (a, b) => a === b || (a != null && b != null && String(a) === String(b));

export function validateDocument(doc) {
  validateDocumentStructure(doc);
  if (doc.contentType != null && doc.contentType !== DOCUMENT_CONTENT_TYPE) throw new Error('Unsupported document content type. Import this diagram before editing it.');
  return validateNativeIdentifiers(doc);
}
export function parseDocument(text) { return validateDocument(parseSafeJSON(text)); }
export function serializeDocument(doc) {
  validateDocument(doc);
  const output = JSON.stringify(doc, null, 2) + '\n';
  if (new TextEncoder().encode(output).length > MAX_BYTES) throw new Error('This diagram exceeds the 25 MB save limit.');
  return output;
}

export function createDocument() {
  return {
    contentType: DOCUMENT_CONTENT_TYPE, version: '1',
    stage: {
      background: '#ffffff', width: 1600, height: 1000, nodeIndex: 0,
      autoFit: false, gridOn: true, snapToGrid: false, drawingGuidesOn: true,
      objects: [], layers: [{ guid: 'gluffy-default', order: 0, name: 'Layer 1', active: true, locked: false, visible: true }],
      shapeStyles: {}, lineStyles: {}, textStyles: {},
    },
    metadata: { title: 'Untitled diagram', revision: 0, exportBorder: false },
    embeddedResources: { index: 0, resources: [] },
  };
}

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ensp: ' ', emsp: ' ', ndash: '–', mdash: '—', bull: '•' };
export function plainText(html) {
  if (typeof html !== 'string') return '';
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|iframe|object)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])\s*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (full, entity) => {
      if (entity[0] !== '#') return entities[entity.toLowerCase()] ?? full;
      const code = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '�';
    }).replace(/\n$/, '');
}

const htmlText = text => `<p style="text-align:center;"><span style="font-family:Arial;font-size:16px;white-space:pre-wrap;">${String(text)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/\n/g, '<br/>')}</span></p>`;

function color(value, fallback) {
  return typeof value === 'string' && /^(?:#[\da-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%]+\)|[a-z]+)$/i.test(value) ? value : fallback;
}

function localRaster(value) {
  if (typeof value !== 'string' || value.length > 12 * 1024 * 1024) return false;
  const match = /^data:image\/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) return false;
  try {
    const header = atob(match[2].slice(0, 16));
    return match[1] === 'png' ? header.startsWith('\x89PNG\r\n\x1a\n') : match[1] === 'jpeg' ? header.startsWith('\xff\xd8\xff')
      : match[1] === 'gif' ? /^GIF8[79]a/.test(header) : header.startsWith('RIFF') && header.slice(8, 12) === 'WEBP';
  } catch { return false; }
}

function kindOf(object) {
  const graphic = object.graphic;
  if (!graphic && object.uid === 'gluffy:object/shape.basic.basic_v1.default.group' && Array.isArray(object.children)
    && object.children.every(child => kindOf(child) !== 'unsupported')) return 'group';
  if (object.gluffy?.group === true && Array.isArray(object.children)
    && ((!graphic && object.uid === 'gluffy:object/shape.basic.basic_v1.default.group') || graphic?.type === 'Group')) return 'group';
  if (!record(graphic)) return 'unsupported';
  if (graphic.type === 'Image' && record(graphic.Image) && localRaster(graphic.Image.url)) return 'image';
  if ((graphic.type === 'Image' && record(graphic.Image) || graphic.type === 'Svg' && record(graphic.Svg)) && object.gluffy?.image === true) return 'image';
  if (graphic.type === 'Svg' && record(graphic.Svg) && typeof object.gluffy?.shapeId === 'string' && object.gluffy.shapeId) return 'rect';
  if (graphic.type === 'Text' && record(graphic.Text)) return 'text';
  if (graphic.type === 'Line' && record(graphic.Line) && Array.isArray(graphic.Line.controlPath)
    && graphic.Line.controlPath.length >= 2 && graphic.Line.controlPath.every(p => Array.isArray(p) && p.length >= 2 && p.slice(0, 2).every(n => typeof n === 'number' && Number.isFinite(n)))
    && (!graphic.Line.interpolationType || ['linear', 'orthogonal', 'quadratic'].includes(graphic.Line.interpolationType))) return 'line';
  if (graphic.type !== 'Shape' || !record(graphic.Shape)) return 'unsupported';
  const tid = graphic.Shape.tid;
  if (NETWORK_TIDS.has(tid)) return 'rect';
  if (['gluffy:stencil/stencil.document.flowchart_v1', 'gluffy:stencil/stencil.start_end.flowchart_v1', 'gluffy:stencil/stencil.rhombus.basic_v1'].includes(tid)) return 'rect';
  for (const [kind, [, stencil]] of Object.entries(STENCILS)) if (tid === stencil) return kind;
  return 'unsupported';
}

function textChild(object) {
  return object.children?.find(child => child.graphic?.type === 'Text' && record(child.graphic.Text));
}

function entries(doc) {
  const result = [];
  function walk(objects, parent = null, offsetX = 0, offsetY = 0) {
    for (const raw of objects) {
      const x = offsetX + number(raw.x), y = offsetY + number(raw.y);
      result.push({ raw, parent, objects, x, y });
      if (Array.isArray(raw.children)) walk(raw.children, raw, x, y);
    }
  }
  walk(doc.stage.objects);
  return result;
}

export const getObjectEntries = entries;
export const objectKind = kindOf;
export function isObjectLocked(doc, raw) {
  return !!raw.lockShape || (Array.isArray(doc.stage.layers) && doc.stage.layers.some(layer => layer.guid === raw.layerId && !!layer.locked));
}

export function listObjects(doc) {
  const all = entries(doc);
  const hiddenLayers = new Set((Array.isArray(doc.stage.layers) ? doc.stage.layers : []).filter(layer => layer.visible === false).map(layer => layer.guid));
  const hidden = new Set();
  return all.filter(entry => {
    const { raw, parent } = entry;
    if (raw.hidden || hiddenLayers.has(raw.layerId) || (parent && hidden.has(parent))) { hidden.add(raw); return false; }
    // Shape labels are projected on their owner, rather than rendered twice.
    return !(parent && !['unsupported', 'group'].includes(kindOf(parent)) && kindOf(raw) === 'text');
  }).map(({ raw, parent, x, y }) => {
    const kind = kindOf(raw), style = raw.graphic?.Shape ?? raw.graphic?.Line ?? raw.graphic?.Svg ?? raw.graphic?.Image ?? {};
    const text = raw.graphic?.Text ?? (kind === 'group' ? null : textChild(raw)?.graphic?.Text);
    const projection = {
      id: raw.id, kind, x, y, width: Math.max(1, number(raw.width, 120)), height: Math.max(1, number(raw.height, 70)),
      rotation: number(raw.rotation), text: plainText(text?.html ?? ''),
      fill: color(style.fillColor, kind === 'text' || kind === 'line' ? 'none' : '#ffffff'),
      stroke: color(style.strokeColor, '#334155'), strokeWidth: Math.max(0, number(style.strokeWidth, 2)), raw,
      locked: isObjectLocked(doc, raw),
    };
    if (parent) projection.parentId = parent.id;
    if (kind === 'line') {
      projection.points = raw.graphic.Line.controlPath.map(([px, py]) => [x + px, y + py]);
      projection.startArrow = number(raw.graphic.Line.startArrow);
      projection.endArrow = number(raw.graphic.Line.endArrow);
    }
    return projection;
  });
}

function lookup(doc, id) {
  const entry = entries(doc).find(({ raw }) => sameId(raw.id, id));
  if (!entry) throw new Error('That diagram object no longer exists.');
  return entry;
}

export function findObject(doc, id) { return lookup(doc, id).raw; }

function nextId(doc, reserved = new Set()) {
  const existing = entries(doc).map(({ raw }) => raw.id);
  const used = new Set(existing.filter(id => id != null).map(String));
  for (const id of reserved) used.add(String(id));
  let maximum = Number.isSafeInteger(doc.stage.nodeIndex) ? Math.max(0, doc.stage.nodeIndex) : 0;
  for (const previous of existing) if (Number.isSafeInteger(previous) && previous > maximum) maximum = previous;
  // A valid imported ID may already be MAX_SAFE_INTEGER. Starting above it can
  // stall ++ forever because IEEE-754 no longer represents consecutive integers.
  let id = maximum < Number.MAX_SAFE_INTEGER ? maximum + 1 : 1;
  while (used.has(String(id))) {
    if (id === Number.MAX_SAFE_INTEGER) id = 1;
    else id++;
  }
  doc.stage.nodeIndex = id;
  reserved.add(id);
  return id;
}

function dimension(value, fallback, positive = false) {
  if (value == null) return fallback;
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > 10000000 || (positive && value <= 0)) {
    throw new Error('Geometry must contain finite numbers; width and height must be greater than zero.');
  }
  return value;
}

function baseObject(doc, props = {}, reserved) {
  return {
    x: dimension(props.x, 100), y: dimension(props.y, 100), rotation: 0, id: nextId(doc, reserved),
    width: dimension(props.width, 160, true), height: dimension(props.height, 80, true),
    order: Math.max(-1, ...doc.stage.objects.map(o => number(o.order, -1))) + 1,
    lockAspectRatio: false, lockShape: false, hidden: false,
    layerId: doc.stage.layers?.find(layer => layer.active)?.guid ?? doc.stage.layers?.[0]?.guid,
    linkMap: [], children: [],
  };
}

function makeText(doc, text, width, height, nested = true, reserved) {
  const object = baseObject(doc, { x: nested ? 2 : 100, y: nested ? 0 : 100, width, height }, reserved);
  object.uid = nested ? null : 'gluffy:object/shape.basic.basic_v1.default.text';
  if (nested) object.order = 'auto';
  object.graphic = { type: 'Text', Text: { overflow: 'none', paddingTop: 2, paddingRight: 2, paddingBottom: 2, paddingLeft: 2,
    type: 'fixed', tid: null, valign: 'middle', vposition: 'none', hposition: 'none', html: htmlText(text) } };
  return object;
}

export function addShape(doc, kind, props = {}) {
  if (!Object.hasOwn(STENCILS, kind) && kind !== 'text') throw new Error('Choose a supported shape type.');
  // Validate geometry before assigning any ID or mutating the document.
  for (const name of ['x', 'y', 'width', 'height']) if (props[name] != null) dimension(props[name], 0, ['width', 'height'].includes(name));
  let object;
  const reserved = new Set();
  if (kind === 'text') {
    object = makeText(doc, props.text ?? 'Text', props.width ?? 180, props.height ?? 50, false, reserved);
    object.x = props.x ?? 100; object.y = props.y ?? 100;
  } else {
    object = baseObject(doc, props, reserved);
    object.uid = `gluffy:object/shape.basic.basic_v1.default.${STENCILS[kind][0]}`;
    object.graphic = { type: 'Shape', Shape: { tid: STENCILS[kind][1], strokeWidth: 2,
      strokeColor: color(props.stroke, '#334155'), fillColor: color(props.fill, '#ffffff'),
      gradient: false, dashStyle: null, dropShadow: false, state: 0, opacity: 1, shadowX: 0, shadowY: 0 } };
    object.children.push(makeText(doc, props.text ?? ({ rect: 'Process', ellipse: 'Start', diamond: 'Decision' }[kind]), Math.max(1, object.width - 4), object.height, true, reserved));
  }
  doc.stage.objects.push(object);
  return object.id;
}

function ensureEditable(entry, doc) {
  if (kindOf(entry.raw) === 'unsupported') throw new Error('This object is preserved but its stencil is not supported for editing.');
  if (entry.parent) throw new Error('Nested objects are preserved read-only in this editor.');
  if (entry.raw.lockShape) throw new Error('This object is locked in the imported diagram.');
  if (Array.isArray(doc?.stage.layers) && doc.stage.layers.some(layer => layer.guid === entry.raw.layerId && layer.locked)) {
    throw new Error('This object belongs to a locked layer in the imported diagram.');
  }
}

function dependentConnections(doc, ids) {
  return entries(doc).filter(({ raw }) => constraintIds(raw).some(endpoint => ids.has(String(endpoint))));
}

function assertConnectionsEditable(doc, ids) {
  for (const entry of dependentConnections(doc, ids)) {
    if (kindOf(entry.raw) !== 'line') throw new Error('This edit would change an unsupported attached connector. Keep the original and detach or convert that connection first.');
    if (entry.parent || isObjectLocked(doc, entry.raw)) throw new Error('This edit would change a locked or nested connector. Unlock or detach that connection first.');
  }
}

function refreshConnectors(doc, movedId) {
  const all = entries(doc);
  for (const entry of all) {
    const object = entry.raw;
    if (kindOf(object) !== 'line') continue;
    for (const [name, index] of [['startConstraint', 0], ['endConstraint', object.graphic.Line.controlPath.length - 1]]) {
      const constraint = object.constraints?.[name];
      const position = constraint?.[name === 'startConstraint' ? 'StartPositionConstraint' : 'EndPositionConstraint'];
      if (!position || !sameId(position.nodeId, movedId)) continue;
      const target = all.find(({ raw }) => sameId(raw.id, movedId));
      if (!target) continue;
      const width = number(target.raw.width), height = number(target.raw.height);
      const angle = number(target.raw.rotation) * Math.PI / 180;
      const dx = (number(position.px, 0.5) - 0.5) * width, dy = (number(position.py, 0.5) - 0.5) * height;
      object.graphic.Line.controlPath[index] = [target.x + width / 2 + dx * Math.cos(angle) - dy * Math.sin(angle) - entry.x,
        target.y + height / 2 + dx * Math.sin(angle) + dy * Math.cos(angle) - entry.y];
    }
  }
}

export function updateObject(doc, id, patch = {}) {
  const entry = lookup(doc, id); ensureEditable(entry, doc);
  const object = entry.raw, kind = kindOf(object);
  if (kind === 'group') throw new Error('Use the grouped editing operations to transform a group and its connections safely.');
  patch = { ...patch };
  if (object.lockAspectRatio && (patch.width != null || patch.height != null) && patch.lockAspectRatio !== false) {
    const width = number(object.width), height = number(object.height);
    if (width <= 0 || height <= 0) throw new Error('This shape has invalid dimensions and its locked aspect ratio cannot be resized safely.');
    if (patch.width != null && patch.height == null) patch.height = patch.width * height / width;
    else if (patch.height != null && patch.width == null) patch.width = patch.height * width / height;
    else if (Math.abs(patch.width / patch.height - width / height) > 1e-9) throw new Error('The aspect ratio is locked. Unlock it before changing both dimensions independently.');
  }
  // Complete validation before changing anything.
  for (const key of ['x', 'y', 'width', 'height', 'rotation', 'strokeWidth']) if (patch[key] != null) {
    dimension(patch[key], 0, ['width', 'height'].includes(key));
    if (key === 'strokeWidth' && patch[key] < 0) throw new Error('Stroke width cannot be negative.');
  }
  const geometryChanged = ['x', 'y', 'width', 'height', 'rotation'].some(key => patch[key] != null && patch[key] !== object[key]);
  if (geometryChanged) assertConnectionsEditable(doc, new Set([String(object.id)]));
  const translatedLine = kind === 'line' && ['x', 'y'].some(key => patch[key] != null && patch[key] !== object[key]);
  for (const key of ['x', 'y', 'width', 'height', 'rotation']) if (patch[key] != null) object[key] = patch[key];
  if (patch.lockAspectRatio != null) object.lockAspectRatio = !!patch.lockAspectRatio;
  const style = object.graphic?.Shape ?? object.graphic?.Line ?? object.graphic?.Svg ?? object.graphic?.Image;
  if (style) {
    if (patch.fill != null) style.fillColor = color(patch.fill, style.fillColor);
    if (patch.stroke != null) style.strokeColor = color(patch.stroke, style.strokeColor);
    if (patch.strokeWidth != null) style.strokeWidth = patch.strokeWidth;
  }
  if (patch.text != null) {
    let label = kind === 'text' ? object : textChild(object);
    if (!label) { label = makeText(doc, '', Math.max(1, number(object.width, 160) - 4), number(object.height, 80)); object.children ??= []; object.children.push(label); }
    label.graphic.Text.html = htmlText(patch.text);
  }
  if ((patch.width != null || patch.height != null) && kind !== 'text') {
    const label = textChild(object);
    if (label) {
      if (patch.width != null) label.width = Math.max(1, patch.width - 4);
      if (patch.height != null) label.height = patch.height;
    }
  }
  if (translatedLine && object.constraints) {
    delete object.constraints.startConstraint;
    delete object.constraints.endConstraint;
  }
  if (geometryChanged) refreshConnectors(doc, object.id);
}

function constraintIds(object) {
  return ['startConstraint', 'endConstraint'].map(name => object.constraints?.[name]?.[name === 'startConstraint' ? 'StartPositionConstraint' : 'EndPositionConstraint']?.nodeId).filter(id => id != null);
}

export function deleteObject(doc, id) {
  const entry = lookup(doc, id); ensureEditable(entry, doc);
  if (kindOf(entry.raw) === 'group') throw new Error('Use the grouped editing operations to delete a group and its connections safely.');
  const removed = new Set();
  function collect(object) { removed.add(String(object.id)); object.children?.forEach(collect); }
  collect(entry.raw);
  assertConnectionsEditable(doc, removed);
  entry.objects.splice(entry.objects.indexOf(entry.raw), 1);
  // Remove supported connections whose endpoints have just been removed. Unknown objects are never dropped.
  function prune(objects) {
    for (let i = objects.length - 1; i >= 0; i--) {
      const object = objects[i];
      if (kindOf(object) === 'line' && constraintIds(object).some(endpoint => removed.has(String(endpoint)))) objects.splice(i, 1);
      else if (Array.isArray(object.children)) prune(object.children);
    }
  }
  prune(doc.stage.objects);
}

export function duplicateObject(doc, id) {
  const entry = lookup(doc, id); ensureEditable(entry, doc);
  if (kindOf(entry.raw) === 'group') throw new Error('Use the grouped editing operations to duplicate a group and its connections safely.');
  const object = clone(entry.raw), map = new Map();
  const reserved = new Set();
  function reassign(node) { const previous = node.id; node.id = nextId(doc, reserved); map.set(String(previous), node.id); node.children?.forEach(reassign); }
  reassign(object);
  function remap(node) {
    for (const name of ['startConstraint', 'endConstraint']) {
      const position = node.constraints?.[name]?.[name === 'startConstraint' ? 'StartPositionConstraint' : 'EndPositionConstraint'];
      if (position && map.has(String(position.nodeId))) position.nodeId = map.get(String(position.nodeId));
    }
    node.children?.forEach(remap);
  }
  remap(object);
  // A standalone copied line is a free copy. Keeping constraints to external
  // nodes while offsetting its path would make it jump on the next node edit.
  if (kindOf(object) === 'line' && object.constraints) {
    for (const name of ['startConstraint', 'endConstraint']) {
      const position = object.constraints[name]?.[name === 'startConstraint' ? 'StartPositionConstraint' : 'EndPositionConstraint'];
      if (position && ![...map.values()].some(mapped => sameId(mapped, position.nodeId))) delete object.constraints[name];
    }
  }
  object.x = number(object.x) + 24; object.y = number(object.y) + 24;
  object.order = Math.max(-1, ...entry.objects.map(o => number(o.order, -1))) + 1;
  entry.objects.push(object);
  return object.id;
}

export function addConnector(doc, sourceId, targetId) {
  if (sameId(sourceId, targetId)) throw new Error('Choose two different shapes to connect.');
  const source = lookup(doc, sourceId), target = lookup(doc, targetId);
  ensureEditable(source, doc); ensureEditable(target, doc);
  if (['line', 'text'].includes(kindOf(source.raw)) || ['line', 'text'].includes(kindOf(target.raw))) throw new Error('Connect two diagram shapes.');
  const sx = source.x + number(source.raw.width) / 2, sy = source.y + number(source.raw.height) / 2;
  const tx = target.x + number(target.raw.width) / 2, ty = target.y + number(target.raw.height) / 2;
  const horizontal = Math.abs(tx - sx) >= Math.abs(ty - sy);
  const sp = horizontal ? [tx >= sx ? 1 : 0, 0.5] : [0.5, ty >= sy ? 1 : 0];
  const tp = horizontal ? [tx >= sx ? 0 : 1, 0.5] : [0.5, ty >= sy ? 0 : 1];
  const a = [source.x + sp[0] * number(source.raw.width), source.y + sp[1] * number(source.raw.height)];
  const b = [target.x + tp[0] * number(target.raw.width), target.y + tp[1] * number(target.raw.height)];
  const object = baseObject(doc, { x: a[0], y: a[1], width: Math.max(1, Math.abs(b[0] - a[0])), height: Math.max(1, Math.abs(b[1] - a[1])) });
  object.uid = 'gluffy:object/shape.basic.basic_v1.default.line';
  object.graphic = { type: 'Line', Line: { strokeWidth: 2, strokeColor: '#64748b', fillColor: 'none', dashStyle: null,
    startArrow: 0, endArrow: 1, startArrowRotation: 'auto', endArrowRotation: 'auto', ortho: false,
    interpolationType: 'linear', cornerRadius: null, controlPath: [[0, 0], [b[0] - a[0], b[1] - a[1]]], lockSegments: {} } };
  object.constraints = { constraints: [],
    startConstraint: { type: 'StartPositionConstraint', StartPositionConstraint: { nodeId: source.raw.id, px: sp[0], py: sp[1] } },
    endConstraint: { type: 'EndPositionConstraint', EndPositionConstraint: { nodeId: target.raw.id, px: tp[0], py: tp[1] } } };
  doc.stage.objects.push(object);
  return object.id;
}
