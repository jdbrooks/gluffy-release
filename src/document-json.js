/** Bounded, lossless JSON validation shared by native documents and import adapters. */
const MAX_BYTES = 25 * 1024 * 1024;
const MAX_OBJECTS = 50000;
const MAX_DEPTH = 100;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function numericError() { return new Error('This diagram contains a number that cannot be preserved exactly. Export a copy with safely representable JSON numbers.'); }
function decimalValue(token) {
  const match = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(token);
  if (!match) throw numericError();
  let digits = (match[2] + (match[3] || '')).replace(/^0+/, '');
  if (!digits) return match[1] ? '-0' : '0';
  if ((match[4] || '').replace(/^[+-]/, '').length > 8) throw numericError();
  let exponent = BigInt(match[4] || 0) - BigInt((match[3] || '').length);
  const trailing = /0+$/.exec(digits)?.[0].length || 0;
  if (trailing) { digits = digits.slice(0, -trailing); exponent += BigInt(trailing); }
  return `${match[1]}${digits}e${exponent}`;
}

// Check before JSON.parse can round a token or overflow on excessive nesting.
function inspectJSON(text, maxDepth = MAX_DEPTH) {
  let depth = 0;
  const containers = [];
  const numberToken = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (character === '"') {
      const start = index;
      for (++index; index < text.length && text[index] !== '"'; index++) if (text[index] === '\\') index++;
      let next = index + 1;
      while (/\s/.test(text[next] || '') && next < text.length) next++;
      const keys = containers.at(-1);
      if (keys && text[next] === ':') {
        const key = JSON.parse(text.slice(start, index + 1));
        if (keys.has(key)) throw new Error(`This diagram contains a duplicate JSON field (${key}). It cannot be preserved safely.`);
        keys.add(key);
      }
    } else if (character === '{' || character === '[') {
      if (++depth > maxDepth) throw new Error('This diagram is nested too deeply to edit safely (100 document JSON levels maximum).');
      containers.push(character === '{' ? new Set() : null);
    } else if (character === '}' || character === ']') { depth--; containers.pop(); }
    else if (character === '-' || /\d/.test(character)) {
      numberToken.lastIndex = index;
      const match = numberToken.exec(text);
      if (match) {
        const token = match[0], value = Number(token);
        if (!Number.isFinite(value) || decimalValue(token) !== decimalValue(JSON.stringify(value))) throw numericError();
        index += token.length - 1;
      }
    }
  }
}

export function validateDocumentStructure(doc) {
  if (!record(doc) || !record(doc.stage) || !Array.isArray(doc.stage.objects)) {
    throw new Error('This is not a valid diagram: stage.objects must be an array.');
  }
  if (doc.stage.layers != null) {
    if (!Array.isArray(doc.stage.layers) || doc.stage.layers.some(layer => !record(layer))) throw new Error('This diagram has unsupported layer settings. Layers must be a list of layer records.');
    const layerIds = new Set();
    for (const layer of doc.stage.layers) {
      const id = layer.guid ?? layer.id;
      if (id == null) continue;
      if (!['string', 'number'].includes(typeof id) || layerIds.has(String(id))) throw new Error('This diagram has invalid or duplicate layer identities.');
      layerIds.add(String(id));
    }
  }
  // JSON.parse accepts overflowing exponents, which JSON.stringify would silently
  // replace with null. Refuse values that cannot survive a JavaScript round-trip.
  const values = [{ value: doc, depth: 1 }], active = new Set();
  while (values.length) {
    const { value, depth, leave } = values.pop();
    if (leave) { active.delete(value); continue; }
    if (typeof value === 'number' && (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value)))) {
      throw new Error('This diagram contains a number outside the safely editable numeric range.');
    }
    if (value && typeof value === 'object') {
      if (depth > MAX_DEPTH) throw new Error('This diagram is nested too deeply to edit safely (100 JSON levels maximum).');
      if (active.has(value)) throw new Error('This diagram contains a circular JSON reference and cannot be saved safely.');
      active.add(value); values.push({ value, leave: true });
      for (const child of Object.values(value)) values.push({ value: child, depth: depth + 1 });
    }
  }
  let count = 0;
  const ids = new Set();
  function visit(objects, depth) {
    if (depth > MAX_DEPTH) throw new Error('This diagram is nested too deeply to edit safely.');
    for (const object of objects) {
      if (!record(object)) throw new Error('Diagram objects must be JSON objects.');
      if (++count > MAX_OBJECTS) throw new Error('This diagram contains too many objects to edit safely.');
      if (object.id != null) {
        if (!['number', 'string'].includes(typeof object.id)) throw new Error('Diagram object IDs must be strings or numbers.');
        const key = String(object.id);
        if (ids.has(key)) throw new Error(`Duplicate diagram object ID: ${key}.`);
        ids.add(key);
      }
      if (object.children != null) {
        if (!Array.isArray(object.children)) throw new Error('Diagram object children must be an array.');
        visit(object.children, depth + 1);
      }
    }
  }
  visit(doc.stage.objects, 0);
  return doc;
}

// The file adapter adds one envelope level, but document validation keeps the
// original depth limit. Inspect the source before parsing to avoid silent loss.
export function parseSafeJSON(text, { maxDepth = MAX_DEPTH } = {}) {
  if (typeof text !== 'string') throw new Error('Open a text-based JSON diagram file.');
  if (new TextEncoder().encode(text).length > MAX_BYTES) throw new Error('This file exceeds the 25 MB editing limit.');
  const source = text.replace(/^\uFEFF/, '');
  inspectJSON(source, maxDepth);
  try { return JSON.parse(source); }
  catch { throw new Error('Could not read this file as JSON. Choose a supported JSON diagram file.'); }
}

