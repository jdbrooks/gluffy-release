import { createDocument, addShape } from './document.js';
import { editableObjects, setObjectStyles } from './operations.js';
import { connectShapes, getConnector, setConnectorOptions } from './connectors.js';

/** Session-only creation defaults. Use the same model validation as real edits,
 * but never put these templates or preference changes in document history. */
export function createDrawingDefaults() {
  const document = createDocument();
  const shape = addShape(document, 'rect', {text:''});
  const target = addShape(document, 'rect', {x:400, text:''});
  const line = connectShapes(document, shape, target);
  const text = addShape(document, 'text');
  const ids = {shape, line, text}, styles = {line:{}, text:{textAlign:'left', verticalAlign:'middle'}};
  let lineOptions = {};
  setObjectStyles(document, [text], styles.text);
  return {
    object(kind) {
      const object = editableObjects(document).find(object => object.id === ids[kind]);
      return {...object, ...(kind === 'line' ? {kind:'line', connector:getConnector(document, line)} : {})};
    },
    style(kind, patch) {
      setObjectStyles(document, [ids[kind]], patch);
      Object.assign(styles[kind], patch);
    },
    line(patch) {
      setConnectorOptions(document, line, patch);
      lineOptions = {...lineOptions, ...patch};
    },
    apply(document, id, kind) {
      setObjectStyles(document, [id], styles[kind]);
      if (kind === 'line') setConnectorOptions(document, id, lineOptions);
    },
  };
}
