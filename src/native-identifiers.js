/** Legacy-import compatibility only. Native active documents already use native identifiers. */
import { validateDocumentStructure } from './document-json.js';

const IMPORT_NAMESPACE = 'com.gliffy.';
const IMPORT_CONTENT_TYPE = 'application/gliffy+json';
export const NATIVE_CONTENT_TYPE = 'application/vnd.gluffy+json';
const LITERAL = 'gluffy:literal/';
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function identifier(value, kind, direction) {
  if (typeof value !== 'string') return value;
  const prefix = `gluffy:${kind}/`;
  if (direction === 'encode') {
    if (value.startsWith(IMPORT_NAMESPACE)) return prefix + value.slice(IMPORT_NAMESPACE.length);
    // An imported opaque ID may already use our namespace. Escape it rather
    // than treating it as one of our generated IDs when reopening the file.
    if (value.startsWith('gluffy:')) return LITERAL + value;
  } else {
    if (value.startsWith(LITERAL)) {
      const original = value.slice(LITERAL.length);
      if (!original.startsWith('gluffy:')) throw new Error('This native file has an invalid literal identifier.');
      return original;
    }
    if (value.startsWith(prefix)) return IMPORT_NAMESPACE + value.slice(prefix.length);
    if (value.startsWith(IMPORT_NAMESPACE)) throw new Error('This native file contains a legacy structural identifier. Import the original file or open a version-1 native copy.');
  }
  return value;
}

/** Mutates only the supplied private copy, never the active document. */
export function translateDocumentIdentifiers(doc, direction) {
  if (!record(doc)) return doc;
  if (direction === 'encode') {
    if (doc.contentType === IMPORT_CONTENT_TYPE) doc.contentType = NATIVE_CONTENT_TYPE;
  } else {
    if (doc.contentType === NATIVE_CONTENT_TYPE) doc.contentType = IMPORT_CONTENT_TYPE;
    else if (doc.contentType === IMPORT_CONTENT_TYPE) throw new Error('This version-2 native file uses a legacy content type. Import the original file or open a version-1 native copy.');
  }
  // Bound malformed input before walking it; identifiers do not affect the raw
  // model's structural validation. Encoding is validated by its caller.
  if (direction === 'decode') validateLegacyDocument(doc);
  const visit = objects => {
    if (!Array.isArray(objects)) return;
    for (const object of objects) {
      if (!record(object)) continue;
      if (Object.hasOwn(object, 'uid')) object.uid = identifier(object.uid, 'object', direction);
      const shape = object.graphic?.Shape;
      if (object.graphic?.type === 'Shape' && record(shape) && Object.hasOwn(shape, 'tid')) shape.tid = identifier(shape.tid, 'stencil', direction);
      visit(object.children);
    }
  };
  visit(doc.stage?.objects);
  return doc;
}

/** No global replacements: original text and opaque source metadata stay intact. */
export function containsSourceReferences(nativeDocument) {
  return /gliffy/i.test(JSON.stringify(nativeDocument));
}

/** Validate legacy payloads before their identifiers enter the native model. */
export function validateLegacyDocument(doc) {
  validateDocumentStructure(doc);
  if (doc.contentType != null && doc.contentType !== IMPORT_CONTENT_TYPE) throw new Error('Unsupported imported document content type.');
  return doc;
}

/** Check native v2 markers without decoding or mutating the active document. */
export function validateNativeIdentifiers(doc) {
  validateDocumentStructure(doc);
  if (doc.contentType === IMPORT_CONTENT_TYPE) throw new Error('This version-2 native file uses a legacy content type. Import the original file or open a version-1 native copy.');
  if (doc.contentType != null && doc.contentType !== NATIVE_CONTENT_TYPE) throw new Error('Unsupported document content type.');
  const visit = objects => {
    for (const object of objects) {
      if (Object.hasOwn(object, 'uid')) identifier(object.uid, 'object', 'decode');
      if (object.graphic?.type === 'Shape' && record(object.graphic.Shape) && Object.hasOwn(object.graphic.Shape, 'tid')) identifier(object.graphic.Shape.tid, 'stencil', 'decode');
      if (object.children) visit(object.children);
    }
  };
  visit(doc.stage.objects);
  return doc;
}
