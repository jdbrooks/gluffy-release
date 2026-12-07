// Label backgrounds are opt-in native style metadata, separate from shape fill.
// Imported HTML is never used as CSS or a resource URL.
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export function textLabels(raw) {
  return raw?.graphic?.type === 'Text' ? [raw] : (raw?.children || []).filter(child => child.graphic?.type === 'Text' && record(child.graphic.Text));
}
export function checkedTextBackground(value) {
  if (typeof value !== 'string') throw new Error('Choose a text background colour or No Fill.');
  value = value.trim();
  if (/^(none|transparent)$/i.test(value)) return 'none';
  if (!/^(?:#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%]+\)|[a-z]{1,24})$/i.test(value) || /^(inherit|initial|unset|revert|currentcolor)$/i.test(value)) throw new Error('Choose a text background colour or No Fill.');
  return value;
}
export function textBackground(raw) {
  try { return checkedTextBackground(textLabels(raw)[0]?.gluffy?.style?.textBackground ?? 'none'); }
  catch { return 'none'; }
}
export function writeTextBackground(label, value) {
  const colour = checkedTextBackground(value);
  if (label.gluffy != null && !record(label.gluffy) || label.gluffy?.style != null && !record(label.gluffy.style)) throw new Error('This label has conflicting preserved style metadata.');
  // Reading, editing text and choosing its existing colour are lossless no-ops.
  if (textBackground(label) === colour) return;
  label.gluffy ??= {}; label.gluffy.style ??= {}; label.gluffy.style.textBackground = colour;
}
export function textBackgroundBounds(layout, x, y) {
  const runs = layout.lines.flatMap(line => line.runs);
  if (!runs.length) return null;
  const left = Math.min(...runs.map(run => run.x)), right = Math.max(...runs.map(run => run.x + run.width));
  const top = Math.min(...layout.lines.map(line => line.y)), bottom = Math.max(...layout.lines.map(line => line.y + line.height));
  return {x: x + left - 4, y: y + top - 2, width: Math.max(8, right - left + 8), height: Math.max(4, bottom - top + 4)};
}
