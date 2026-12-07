import { parseDocument, serializeDocument, getObjectEntries } from './document.js';
import { editableObjects, resizeObject } from './operations.js';
import { parseRichText, layoutRichText } from './richtext.js';

// Compose existing guarded model operations on a private copy: a failure in any
// selected object (including its dependent connectors) leaves the document intact.
function transaction(doc, action) {
  const draft = parseDocument(serializeDocument(doc));
  const result = action(draft);
  serializeDocument(draft);
  for (const name of Object.keys(doc)) delete doc[name];
  for (const [name, value] of Object.entries(draft)) Object.defineProperty(doc, name, { value, enumerable: true, writable: true, configurable: true });
  return result;
}
function selection(doc, ids, minimum = 1) {
  const unique = [...new Set((Array.isArray(ids) ? ids : [ids]).filter(id => id != null).map(String))];
  if (unique.length < minimum) throw new Error(`Select at least ${minimum} object${minimum === 1 ? '' : 's'} for this command.`);
  const views = editableObjects(doc), entries = getObjectEntries(doc);
  return unique.map(id => {
    const view = views.find(object => String(object.id) === id);
    if (!view) throw new Error('The selection contains a missing or hidden object.');
    if (view.readOnly) throw new Error('Unsupported imported objects are preserved read-only.');
    if (view.locked) throw new Error('Unlock the selected objects and their layers first.');
    let parent = entries.find(entry => entry.raw === view.raw)?.parent;
    while (parent) {
      if (unique.includes(String(parent.id))) throw new Error('Select either a group or its children, not both.');
      parent = entries.find(entry => entry.raw === parent)?.parent;
    }
    return view;
  });
}
function swapFields(object, a, b) {
  const hasA = Object.hasOwn(object, a), hasB = Object.hasOwn(object, b), first = object[a], second = object[b];
  if (hasB) object[a] = second; else delete object[a];
  if (hasA) object[b] = first; else delete object[b];
}

/** Swap endpoint appearance only. Geometry, constraints, ports and labels stay put.
 * Raw imported descriptors (including unknown values and absent fields) survive.
 */
export function swapConnectorEnds(doc, ids) {
  return transaction(doc, draft => {
    const selected = selection(draft, ids);
    if (selected.some(object => object.kind !== 'line')) throw new Error('Select only connectors to swap endpoint styles.');
    for (const {raw} of selected) {
      swapFields(raw.graphic.Line, 'startArrow', 'endArrow');
      swapFields(raw.graphic.Line, 'startArrowRotation', 'endArrowRotation');
      if (raw.gluffyConnector && typeof raw.gluffyConnector === 'object' && !Array.isArray(raw.gluffyConnector)) swapFields(raw.gluffyConnector, 'startArrow', 'endArrow');
    }
    return selected.map(object => object.id);
  });
}
function resizeCentered(doc, object, width, height) {
  // A size match must be exact. Never silently change the other axis of an
  // aspect-locked shape to satisfy a width/height-only command.
  if (object.raw.lockAspectRatio && Math.abs(width / object.width - height / object.height) > 1e-9) throw new Error('Unlock the aspect ratio before changing these dimensions.');
  resizeObject(doc, object.id, { x: object.x + (object.width - width) / 2, y: object.y + (object.height - height) / 2, width, height });
}

/** Toolbar eligibility only; commands still validate the whole transaction. */
export function canMatchObjectSize(object) {
  return !!object && !object.locked && !object.readOnly && ['rect', 'ellipse', 'diamond', 'text', 'group', 'image'].includes(object.kind);
}
function labelFor(object) {
  return object.kind === 'text' ? object.raw : object.raw.children?.find(child => child.graphic?.type === 'Text');
}
function fitKind(object) {
  const metadata = object?.raw?.gluffy;
  return !!object && ['rect', 'ellipse', 'diamond', 'text'].includes(object.kind)
    && !/^(?:table|swimlane(?:-|$)|chart(?:-|$))/.test(metadata?.shapeId || '')
    && !metadata?.table && !metadata?.chart && !metadata?.swimlane && !metadata?.sections;
}
export function canFitObjectToText(object) {
  if (!canMatchObjectSize(object) || !fitKind(object)) return false;
  try { return parseRichText(labelFor(object)?.graphic.Text.html || '').some(run => !run.break && run.text.trim()); }
  catch { return false; }
}

/** Match local (unrotated) dimensions to the first ID, keeping each centre fixed.
 * Supported groups and images use the same guarded resizing as shape handles.
 */
export function matchObjectSizes(doc, ids, mode = 'size') {
  if (!['width', 'height', 'size'].includes(mode)) throw new Error('Choose width, height or size to match.');
  return transaction(doc, draft => {
    const selected = selection(draft, ids, 2), reference = selected[0];
    if (selected.some(object => object.kind === 'line')) throw new Error('Select shapes, text, images or groups, not connectors, to match size.');
    for (const object of selected.slice(1)) resizeCentered(draft, object, mode === 'height' ? object.width : reference.width, mode === 'width' ? object.height : reference.height);
    return selected.map(object => object.id);
  });
}

/** Fit safe rich text without inserting imported HTML into the DOM.
 * measureText(text, style) may return a number or {width}; omitted uses the
 * model's deterministic estimate. Padding is per side. Explicit line breaks stay.
 */
export function fitObjectsToText(doc, ids, { measureText, padding = 12 } = {}) {
  if (typeof padding !== 'number' || !Number.isFinite(padding) || padding < 0 || padding > 1000) throw new Error('Text padding must be between 0 and 1,000 pixels.');
  if (measureText != null && typeof measureText !== 'function') throw new Error('Text measurement must be a function.');
  return transaction(doc, draft => {
    const selected = selection(draft, ids);
    for (const object of selected) {
      if (!fitKind(object)) throw new Error('Fit to text requires labelled shapes or text, not images, groups, tables, charts or swimlanes.');
      const label = labelFor(object);
      const runs = parseRichText(label?.graphic.Text.html || '');
      if (!runs.some(run => !run.break && run.text.trim())) throw new Error('Add text to each selected shape before fitting it.');
      const layout = layoutRichText(runs, { width: 1e7, height: 1e7, verticalAlign: 'top', measureText });
      let width = Math.max(14, layout.width + padding * 2), height = Math.max(8, layout.height + padding * 2);
      // Leave room inside tapered shapes, rather than fitting only their bounds.
      if (object.kind === 'diamond') { width /= .6; height *= 2; }
      if (object.kind === 'ellipse') { width *= Math.SQRT2; height *= Math.SQRT2; }
      width = Math.ceil(width); height = Math.ceil(height);
      if (object.raw.lockAspectRatio) { const scale = Math.max(width / object.width, height / object.height); width = object.width * scale; height = object.height * scale; }
      resizeCentered(draft, object, width, height);
    }
    return selected.map(object => object.id);
  });
}
