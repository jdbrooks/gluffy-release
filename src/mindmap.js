/** Mindmap workflows for Gluffy's own top-level nodes. Native connectors are
 * the hierarchy, so clipboard, deletion and save/reopen need no second tree.
 * Native relationships use supported shapes and connectors.
 */
import { addShape, parseDocument, serializeDocument } from './document.js';
import { connectShapes } from './connectors.js';
import { editableObjects, setObjectStyles } from './operations.js';

const shapeIds = new Set(['mindmap-central', 'mindmap-topic', 'mindmap-note']);
const directions = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
const key = id => String(id);
export function isMindmapNode(object) {
  const raw = object?.raw || object;
  return shapeIds.has(raw?.gluffy?.shapeId) && ['Shape', 'Svg'].includes(raw?.graphic?.type);
}
function directionVector(direction) {
  if (!Object.hasOwn(directions, direction)) throw new Error('Choose left, right, up or down.');
  return directions[direction];
}
function tree(doc, id) {
  const nodes = new Map(doc.stage.objects.filter(isMindmapNode).map(raw => [key(raw.id), raw]));
  if (!nodes.has(key(id))) throw new Error('Select a top-level Gluffy mindmap node. Ungroup it before extending the map.');
  const parents = new Map(), children = new Map();
  const stack = [...doc.stage.objects];
  while (stack.length) {
    const raw = stack.pop();
    if (Array.isArray(raw.children)) stack.push(...raw.children);
    if (raw.graphic?.type !== 'Line') continue;
    const from = raw.constraints?.startConstraint?.StartPositionConstraint?.nodeId;
    const to = raw.constraints?.endConstraint?.EndPositionConstraint?.nodeId;
    if (from == null || to == null || !nodes.has(key(from)) || !nodes.has(key(to))) continue;
    if (!parents.has(key(to))) parents.set(key(to), new Set());
    if (!children.has(key(from))) children.set(key(from), new Set());
    parents.get(key(to)).add(key(from)); children.get(key(from)).add(key(to));
  }
  // Validate only this component. An unrelated imported graph remains untouched.
  const component = new Set(), pending = [key(id)];
  while (pending.length) {
    const current = pending.pop();
    if (component.has(current)) continue;
    component.add(current);
    if ((parents.get(current)?.size || 0) > 1) throw new Error('This mindmap has multiple parents. Keep one parent per node before extending or navigating it.');
    pending.push(...(parents.get(current) || []), ...(children.get(current) || []));
  }
  // A connected directed graph with at most one parent is a tree iff it has a root.
  if (![...component].some(node => !parents.get(node)?.size)) throw new Error('This mindmap contains a cycle. Remove the cycle before extending or navigating it.');
  return { nodes, children, parent: node => [...(parents.get(key(node)) || [])][0] ?? null };
}
function requireEditable(views, id) {
  const view = views.find(o => key(o.id) === key(id));
  if (!view || view.parentId != null || view.locked || view.readOnly || view.kind === 'unsupported') {
    throw new Error('Choose a visible, unlocked, editable top-level mindmap node and parent.');
  }
  return view;
}
function bounds(view) {
  const radians = view.rotation * Math.PI / 180, c = Math.abs(Math.cos(radians)), s = Math.abs(Math.sin(radians));
  const width = view.width * c + view.height * s, height = view.width * s + view.height * c;
  return { x: view.x + (view.width - width) / 2, y: view.y + (view.height - height) / 2, width, height };
}
function freePosition(reference, width, height, direction, views) {
  const [dx, dy] = directionVector(direction), box = bounds(reference);
  const candidate = { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height };
  if (dx) candidate.x = dx > 0 ? box.x + box.width + 80 : box.x - width - 80;
  else candidate.y = dy > 0 ? box.y + box.height + 40 : box.y - height - 40;
  const obstacles = views.filter(o => o.parentId == null && o.kind !== 'line').map(bounds);
  const gap = 24;
  for (let i = 0; i <= obstacles.length; i++) {
    const overlaps = obstacles.filter(b => candidate.x < b.x + b.width + gap && candidate.x + width + gap > b.x && candidate.y < b.y + b.height + gap && candidate.y + height + gap > b.y);
    if (!overlaps.length) return candidate;
    if (dx > 0) candidate.x = Math.max(...overlaps.map(b => b.x + b.width + gap));
    if (dx < 0) candidate.x = Math.min(...overlaps.map(b => b.x - width - gap));
    if (dy > 0) candidate.y = Math.max(...overlaps.map(b => b.y + b.height + gap));
    if (dy < 0) candidate.y = Math.min(...overlaps.map(b => b.y - height - gap));
  }
  throw new Error('There is no free position in that direction. Move some objects and try again.');
}
/** Read-only menu availability, using the same structural guards as insertion. */
export function mindmapActionState(doc, referenceId, relation = 'child') {
  try {
    if (!['child', 'sibling'].includes(relation)) throw new Error('Choose a child or sibling node.');
    const graph = tree(doc, referenceId), views = editableObjects(doc);
    requireEditable(views, referenceId);
    const parentId = relation === 'child' ? key(referenceId) : graph.parent(referenceId);
    if (parentId == null) throw new Error('A root has no sibling. Add a child to start a new branch.');
    const parent = requireEditable(views, parentId);
    if (doc.stage.layers?.length && !doc.stage.layers.some(layer => layer.guid === parent.raw.layerId)) throw new Error('The parent has no available layer. Move it to an editable layer first.');
    return { enabled: true, reason: '' };
  } catch (error) { return { enabled: false, reason: error.message }; }
}
export function addMindmapNode(doc, referenceId, { relation = 'child', direction = relation === 'sibling' ? 'down' : 'right' } = {}) {
  directionVector(direction);
  if (!['child', 'sibling'].includes(relation)) throw new Error('Choose a child or sibling node.');
  const draft = parseDocument(serializeDocument(doc)), graph = tree(draft, referenceId), views = editableObjects(draft);
  const reference = requireEditable(views, referenceId), parentId = relation === 'child' ? key(referenceId) : graph.parent(referenceId);
  if (parentId == null) throw new Error('A root has no sibling. Add a child to start a new branch.');
  const parent = requireEditable(views, parentId);
  const layers = draft.stage.layers, layer = layers?.find(l => l.guid === parent.raw.layerId);
  if (layers?.length && !layer) throw new Error('The parent has no available layer. Move it to an editable layer first.');
  const shapeId = relation === 'sibling' && reference.raw.gluffy.shapeId === 'mindmap-note' ? 'mindmap-note' : 'mindmap-topic';
  const width = shapeId === 'mindmap-note' ? 180 : 170, height = shapeId === 'mindmap-note' ? 80 : 90;
  const position = freePosition(reference, width, height, direction, views);
  // Temporarily target the parent's layer, without changing saved active flags.
  if (layers) draft.stage.layers = layers.map(l => ({ ...l, active: l === layer }));
  const id = addShape(draft, 'rect', { ...position, text: shapeId === 'mindmap-note' ? 'Supporting idea' : 'Topic' });
  const added = draft.stage.objects.find(raw => raw.id === id);
  added.gluffy = { shapeId };
  added.layerId = parent.raw.layerId;
  for (const label of added.children) label.layerId = parent.raw.layerId;
  const style = reference.style;
  const styleKeys = ['fill', 'stroke', 'strokeWidth', 'opacity', 'fontFamily', 'fontSize', 'textColor', 'fontWeight', 'fontStyle', 'textDecoration', 'textAlign', 'verticalAlign'];
  setObjectStyles(draft, [id], Object.fromEntries(styleKeys.filter(name => style[name] != null).map(name => [name, style[name]])));
  const connectorId = connectShapes(draft, parent.id, id, { route: 'straight', startArrow: 'none', endArrow: 'none' });
  draft.stage.objects.find(raw => raw.id === connectorId).layerId = parent.raw.layerId;
  if (layers) draft.stage.layers = layers;
  serializeDocument(draft);
  for (const name of Object.keys(doc)) delete doc[name];
  Object.defineProperties(doc, Object.getOwnPropertyDescriptors(draft));
  return id;
}
export function navigateMindmap(doc, id, direction) {
  const [dx, dy] = directionVector(direction), graph = tree(doc, id), views = editableObjects(doc);
  const source = views.find(o => key(o.id) === key(id));
  if (!source) return null;
  const parentId = graph.parent(id), candidates = new Set(graph.children.get(key(id)) || []);
  if (parentId != null) { candidates.add(parentId); for (const sibling of graph.children.get(parentId) || []) candidates.add(sibling); }
  const center = o => [o.x + o.width / 2, o.y + o.height / 2], [x, y] = center(source);
  let best = null, score = Infinity;
  for (const view of views) {
    if (key(view.id) === key(id) || !candidates.has(key(view.id))) continue;
    const [cx, cy] = center(view), along = (cx - x) * dx + (cy - y) * dy, across = Math.abs((cx - x) * dy - (cy - y) * dx);
    if (along <= 0) continue;
    const distance = Math.hypot(cx - x, cy - y) + across * 2;
    if (distance < score) { best = view.id; score = distance; }
  }
  return best;
}
