/** Bounded, deterministic orthogonal routing. No document mutation or external data. */
export const ROUTING_LIMITS = Object.freeze({ obstacles: 64, nodes: 8192, checks: 250000, batchChecks: 1000000 });
const EPS = 1e-7;
const valid = p => Array.isArray(p) && p.length === 2 && p.every(n => Number.isFinite(n) && Math.abs(n) <= 1e7);
const inside = (p, r) => p[0] > r.left + EPS && p[0] < r.right - EPS && p[1] > r.top + EPS && p[1] < r.bottom - EPS;
export function segmentCrossesBox(a, b, r) {
  if (Math.abs(a[1] - b[1]) <= EPS) return a[1] > r.top + EPS && a[1] < r.bottom - EPS && Math.max(a[0], b[0]) > r.left + EPS && Math.min(a[0], b[0]) < r.right - EPS;
  if (Math.abs(a[0] - b[0]) <= EPS) return a[0] > r.left + EPS && a[0] < r.right - EPS && Math.max(a[1], b[1]) > r.top + EPS && Math.min(a[1], b[1]) < r.bottom - EPS;
  return true;
}
function simplify(points) {
  const out = [];
  for (const p of points) {
    if (out.length && Math.abs(p[0] - out.at(-1)[0]) < EPS && Math.abs(p[1] - out.at(-1)[1]) < EPS) continue;
    while (out.length > 1) {
      const a = out.at(-2), b = out.at(-1);
      // Keep reversals: deleting one could change the occupied path.
      if ((a[0] === b[0] && b[0] === p[0] && (b[1] - a[1]) * (p[1] - b[1]) >= 0) ||
          (a[1] === b[1] && b[1] === p[1] && (b[0] - a[0]) * (p[0] - b[0]) >= 0)) out.pop();
      else break;
    }
    out.push(p);
  }
  return out;
}
class Heap {
  data = [];
  less(a, b) { return a.score < b.score || (a.score === b.score && a.order < b.order); }
  push(item) {
    const a = this.data; let i = a.length; a.push(item);
    while (i) { const p = (i - 1) >> 1; if (!this.less(item, a[p])) break; a[i] = a[p]; i = p; } a[i] = item;
  }
  pop() {
    const a = this.data, first = a[0], last = a.pop(); if (!a.length) return first;
    let i = 0;
    while (i * 2 + 1 < a.length) { let j = i * 2 + 1; if (j + 1 < a.length && this.less(a[j + 1], a[j])) j++; if (!this.less(a[j], last)) break; a[i] = a[j]; i = j; }
    a[i] = last; return first;
  }
}
/** Returns null on crowded, blocked or invalid geometry. Callers keep a legacy fallback.
 * Boxes are already inflated. Endpoint boxes allow only their own escape segment.
 * A shared budget bounds work across a scene update as well as each route.
 */
export function avoidObstacles({ a, b, dirA, dirB, boxes, startBox, endBox, fallback, budget = { remaining: ROUTING_LIMITS.batchChecks } }) {
  if (!Array.isArray(fallback) || fallback.length < 2 || ![a, b, ...fallback].every(valid) || ![dirA, dirB].every(p => valid(p) && Math.abs(p[0]) + Math.abs(p[1]) === 1 && (p[0] === 0 || p[1] === 0))) return null;
  let checks = 0;
  const spend = () => ++checks <= ROUTING_LIMITS.checks && --budget.remaining >= 0;
  const clear = (p, q, ignored) => {
    for (const box of boxes) { if (!spend()) return false; if (box !== ignored && segmentCrossesBox(p, q, box)) return false; } return true;
  };
  const escape = (p, dir, box) => {
    let distance = 24;
    if (box) distance = Math.max(distance, dir[0] > 0 ? box.right - p[0] : dir[0] < 0 ? p[0] - box.left : dir[1] > 0 ? box.bottom - p[1] : p[1] - box.top);
    return [p[0] + dir[0] * distance, p[1] + dir[1] * distance];
  };
  const sa = escape(a, dirA, startBox), sb = escape(b, dirB, endBox);
  if (![sa, sb].every(valid) || !clear(a, sa, startBox) || !clear(sb, b, endBox)) return null;
  // Preserve a simple existing route if it already clears the whole scene.
  if (fallback.every((p, i) => !i || clear(fallback[i - 1], p, i === 1 ? startBox : i === fallback.length - 1 ? endBox : null))) return fallback;
  // Search only a bounded corridor. Obstacles remain un-clipped, so a wall
  // extending outside it cannot be incorrectly traversed at the window edge.
  const endpointBoxes = [startBox, endBox].filter(Boolean);
  const window = { left: Math.max(-1e7, Math.min(sa[0], sb[0], ...endpointBoxes.map(r => r.left)) - 128), right: Math.min(1e7, Math.max(sa[0], sb[0], ...endpointBoxes.map(r => r.right)) + 128), top: Math.max(-1e7, Math.min(sa[1], sb[1], ...endpointBoxes.map(r => r.top)) - 128), bottom: Math.min(1e7, Math.max(sa[1], sb[1], ...endpointBoxes.map(r => r.bottom)) + 128) };
  const nearby = [];
  for (const box of boxes) {
    if (!spend()) return null;
    if (box.right >= window.left && box.left <= window.right && box.bottom >= window.top && box.top <= window.bottom) nearby.push(box);
    if (nearby.length > ROUTING_LIMITS.obstacles) return null;
  }
  const xs = [...new Set([sa[0], sb[0], window.left, window.right, ...nearby.flatMap(r => [r.left, r.right])].filter(x => x >= window.left && x <= window.right))].sort((x, y) => x - y);
  const ys = [...new Set([sa[1], sb[1], window.top, window.bottom, ...nearby.flatMap(r => [r.top, r.bottom])].filter(y => y >= window.top && y <= window.bottom))].sort((x, y) => x - y);
  const count = xs.length * ys.length;
  if (count > ROUTING_LIMITS.nodes) return null;
  const blocked = new Int8Array(count), distances = new Float64Array(count * 2).fill(Infinity), parents = new Int32Array(count * 2).fill(-1);
  const point = id => [xs[id % xs.length], ys[Math.floor(id / xs.length)]];
  const available = id => {
    if (blocked[id]) return blocked[id] === 1;
    const p = point(id);
    for (const r of nearby) { if (!spend()) return false; if (inside(p, r)) { blocked[id] = -1; return false; } }
    blocked[id] = 1; return true;
  };
  const start = ys.indexOf(sa[1]) * xs.length + xs.indexOf(sa[0]), end = ys.indexOf(sb[1]) * xs.length + xs.indexOf(sb[0]);
  if (!available(start) || !available(end)) return null;
  const heap = new Heap(), initial = start * 2 + (dirA[0] ? 0 : 1), bend = 12;
  let order = 0;
  distances[initial] = 0; heap.push({ state: initial, cost: 0, score: 0, order: order++ });
  while (heap.data.length && checks <= ROUTING_LIMITS.checks && budget.remaining >= 0) {
    const current = heap.pop(), id = current.state >> 1, axis = current.state % 2;
    if (current.cost !== distances[current.state]) continue;
    if (id === end) {
      const path = []; for (let state = current.state; state >= 0; state = parents[state]) path.push(point(state >> 1));
      return simplify([a, ...path.reverse(), b]);
    }
    const col = id % xs.length, row = Math.floor(id / xs.length), p = point(id);
    for (const [next, nextAxis] of [[col ? id - 1 : -1, 0], [col + 1 < xs.length ? id + 1 : -1, 0], [row ? id - xs.length : -1, 1], [row + 1 < ys.length ? id + xs.length : -1, 1]]) {
      if (next < 0 || !available(next)) continue;
      const q = point(next); let safe = true;
      for (const box of nearby) { if (!spend() || segmentCrossesBox(p, q, box)) { safe = false; break; } }
      if (!safe) continue;
      const state = next * 2 + nextAxis, cost = current.cost + Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + (axis === nextAxis ? 0 : bend);
      if (cost >= distances[state]) continue;
      distances[state] = cost; parents[state] = current.state;
      heap.push({ state, cost, score: cost + Math.abs(q[0] - sb[0]) + Math.abs(q[1] - sb[1]), order: order++ });
    }
  }
  return null;
}
