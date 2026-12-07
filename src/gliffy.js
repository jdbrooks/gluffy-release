/** Gliffy JSON import and legacy-record migration. The editor itself uses document.js. */
import { parseSafeJSON } from './document-json.js';
import { validateDocument } from './document.js';
import { translateDocumentIdentifiers, validateLegacyDocument, validateNativeIdentifiers } from './native-identifiers.js';

/** Convert a private full-record clone. Opaque fields and resource bytes remain untouched. */
export function importGliffyDocument(source) {
  validateLegacyDocument(source);
  const native = translateDocumentIdentifiers(structuredClone(source), 'encode');
  return validateDocument(native);
}
export function parseGliffy(text) { return importGliffyDocument(parseSafeJSON(text)); }

/** Compatibility diagnostic/fixture helper, not an application export action. */
export function legacyDocumentCopy(source) {
  validateDocument(source);
  validateNativeIdentifiers(source);
  return translateDocumentIdentifiers(structuredClone(source), 'decode');
}
export function serializeLegacyDocument(source) {
  const output = JSON.stringify(legacyDocumentCopy(source), null, 2) + '\n';
  if (new TextEncoder().encode(output).length > 25 * 1024 * 1024) throw new Error('This imported document exceeds the 25 MB limit.');
  return output;
}
