/** Gluffy's versioned file boundary. Editing still retains the complete raw document. */
import { validateNativeIdentifiers, containsSourceReferences } from './native-identifiers.js';
import { importGliffyDocument } from './gliffy.js';
import { parseSafeJSON, serializeDocument, validateDocument } from './document.js';

export const GLUFFY_FORMAT = 'gluffy';
export const GLUFFY_VERSION = 2;
export const GLUFFY_MIME_TYPE = 'application/vnd.gluffy+json';
const MAX_BYTES = 25 * 1024 * 1024;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function unwrap(file) {
  if (!record(file) || file.format !== GLUFFY_FORMAT) throw new Error('This is not a .gluffy document. Use Import for a .gliffy or other diagram file.');
  if (file.version !== GLUFFY_VERSION) throw new Error(`Unsupported Gluffy file version ${String(file.version).slice(0, 40)}. Open it in a compatible Gluffy version; your current diagram is unchanged.`);
  // The current format has a closed envelope. Refuse unfamiliar fields instead of silently
  // discarding them on save; future envelope features require a version bump.
  if (Object.keys(file).some(key => !['format', 'version', 'document'].includes(key))) throw new Error('This Gluffy file has unsupported envelope fields. It cannot be opened without risking data loss.');
  return validateDocument(validateNativeIdentifiers(file.document));
}

export function parseGluffy(text) {
  return unwrap(parseSafeJSON(text, { maxDepth: 101 }));
}

/** Content detection also supports .json copies; .gluffy is always strict. */
export function parseDiagramJSON(text, { requireNative = false } = {}) {
  const data = parseSafeJSON(text, { maxDepth: 101 });
  const native = requireNative || (record(data) && data.format === GLUFFY_FORMAT && !Object.hasOwn(data, 'stage'));
  return { doc: native ? unwrap(data) : importGliffyDocument(data), format: native ? 'gluffy' : 'gliffy' };
}

export function serializeGluffy(doc) {
  // The active document already has native identifiers. Never re-encode it as a legacy import.
  validateNativeIdentifiers(doc);
  const document = JSON.parse(serializeDocument(doc));
  const output = `{\n  "format": "${GLUFFY_FORMAT}",\n  "version": ${GLUFFY_VERSION},\n  "document": ${JSON.stringify(document, null, 2)}\n}\n`;
  if (new TextEncoder().encode(output).length > MAX_BYTES) throw new Error('This Gluffy file exceeds the 25 MB save limit.');
  return output;
}

export function nativeFileWarnings(text) {
  const file = parseSafeJSON(text, { maxDepth: 101 });
  return containsSourceReferences(file.document)
    ? ['Original text or imported metadata still contains source-format references; it has been preserved unchanged.']
    : [];
}
