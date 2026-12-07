import { parseDocument, serializeDocument, objectKind, isObjectLocked, addShape, plainText } from './document.js';

// Imported markup is never inserted into a live DOM. Both Node and the browser
// use this small allowlist parser, and only its canonical output is editable.
const MAX_TEXT = 100000;
const DEFAULT = Object.freeze({ bold: false, italic: false, underline: false, strike: false, fontFamily: 'Arial', fontSize: 16, color: '#314d53' });
const TAGS = new Set(['p', 'div', 'span', 'b', 'strong', 'i', 'em', 'u', 's', 'br', 'a']);
const ACTIVE = new Set(['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'template', 'noscript', 'textarea', 'title']);
const esc = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const decode = text => plainText(String(text).replace(/</g, '&lt;').replace(/>/g, '&gt;') + '\u0001').slice(0, -1);
const safeColor = value => typeof value === 'string' && /^(?:#[\da-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%]+\)|[a-z]{1,25})$/i.test(value) ? value : undefined;
const safeFont = value => typeof value === 'string' && /^[\w\s,.'-]{1,100}$/.test(value) ? value.replace(/['"]/g, '').trim() : undefined;
function safeLink(value) {
  if (typeof value !== 'string' || value.length > 2000 || !/^(?:https?:\/\/|mailto:)/i.test(value) || /[\u0000-\u0020\u007f]/.test(value)) return undefined;
  try {
    // Reject encoded controls and invisible direction/format characters as well
    // as literal ones. Links require explicit navigation and are never fetched.
    if (/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/.test(decodeURIComponent(value))) return undefined;
    const url = new URL(value); return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? value : undefined;
  } catch { return undefined; }
}
function attributes(source) {
  const result = Object.create(null);
  const pattern = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
  for (const match of source.matchAll(pattern)) result[match[1].toLowerCase()] = decode(match[2] ?? match[3] ?? match[4] ?? '');
  return result;
}
function styled(parent, tag, attrs) {
  const style = { ...parent };
  if (['b', 'strong'].includes(tag)) style.bold = true;
  if (['i', 'em'].includes(tag)) style.italic = true;
  if (tag === 'u') style.underline = true;
  if (tag === 's') style.strike = true;
  if (tag === 'a') { const link = safeLink(attrs.href); if (link) style.link = link; }
  for (const declaration of (attrs.style ?? '').split(';')) {
    const colon = declaration.indexOf(':'); if (colon < 0) continue;
    const name = declaration.slice(0, colon).trim().toLowerCase(), value = declaration.slice(colon + 1).trim();
    if (name === 'font-family' && safeFont(value)) style.fontFamily = safeFont(value);
    if (name === 'font-size' && /^\d+(?:\.\d+)?(?:px|pt)?$/i.test(value)) {
      const size = parseFloat(value) * (/pt$/i.test(value) ? 4 / 3 : 1);
      if (Number.isFinite(size) && size >= 1 && size <= 512) style.fontSize = size;
    }
    if (name === 'color' && safeColor(value)) style.color = value;
    if (name === 'font-weight' && /^(?:normal|bold|[1-9]00)$/i.test(value)) style.bold = /bold/i.test(value) || Number(value) >= 600;
    if (name === 'font-style' && /^(normal|italic|oblique)$/i.test(value)) style.italic = value !== 'normal';
    if (name === 'text-decoration' && /^(?:none|underline|line-through|\s)+$/i.test(value)) { style.underline = value.includes('underline'); style.strike = value.includes('line-through'); }
    if (name === 'text-align' && ['left', 'center', 'right', 'justify'].includes(value)) style.align = value;
  }
  return style;
}
function matchingStyle(a, b) { return Object.keys({ ...a, ...b }).filter(k => k !== 'text').every(key => a[key] === b[key]); }
function append(runs, text, style) {
  if (!text) return;
  const last = runs.at(-1);
  if (last && !last.break && matchingStyle(last, style)) last.text += text;
  else runs.push({ ...style, text });
}
function breakLine(runs, style, explicit = false) {
  if (explicit || (runs.length && !runs.at(-1).break)) runs.push({ ...style, text: '\n', break: true });
}

export function parseRichText(html) {
  if (typeof html !== 'string' || html.length > MAX_TEXT) throw new Error('Rich text must be a string up to 100,000 characters.');
  const runs = [], stack = [{ tag: '', style: DEFAULT }], blocked = [];
  // Quotes are consumed as part of a tag so a > in an attribute cannot turn
  // the rest of that attribute into visible markup.
  const tokens = /<!--[\s\S]*?(?:-->|$)|<\/?(?:[^<>"']|"[^"]*"|'[^']*')*>|[^<]+|</g;
  for (const token of html.match(tokens) ?? []) {
    if (token.startsWith('<!--')) continue;
    const tagMatch = /^<\s*(\/?)\s*([a-z][\w:-]*)\b([\s\S]*?)>$/i.exec(token);
    if (!tagMatch) {
      if (!blocked.length && !(stack.length === 1 && runs.at(-1)?.break && /^\s+$/.test(token))) append(runs, decode(token), stack.at(-1).style);
      continue;
    }
    const [, close, rawTag, source] = tagMatch, tag = rawTag.toLowerCase();
    if (blocked.length) {
      if (!close && ACTIVE.has(tag)) blocked.push(tag);
      else if (close && tag === blocked.at(-1)) blocked.pop();
      continue;
    }
    if (ACTIVE.has(tag)) { if (!close && !/\/\s*$/.test(source)) blocked.push(tag); continue; }
    if (!TAGS.has(tag)) continue;
    if (close) {
      const at = stack.map(item => item.tag).lastIndexOf(tag);
      if (at > 0) {
        const frame = stack[at]; stack.length = at;
        if (tag === 'p' || tag === 'div') breakLine(runs, frame.style, runs.length === frame.start);
      }
      continue;
    }
    const style = styled(stack.at(-1).style, tag, attributes(source));
    if (tag === 'br') { breakLine(runs, style, true); continue; }
    if (tag === 'p' || tag === 'div') breakLine(runs, stack.at(-1).style);
    if (stack.length > 100) throw new Error('Rich text is nested too deeply.');
    if (!/\/\s*$/.test(source)) stack.push({ tag, style, start: runs.length });
  }
  // A block close marks a separator, while a trailing explicit BR is content.
  if (runs.at(-1)?.break && !/<br\b[^>]*\/?>(?:\s*<\/[^>]+>)*\s*$/i.test(html)) runs.pop();
  return runs;
}

function runsHTML(runs) {
  const paragraphs = [[]];
  for (const run of runs) { if (run.break) paragraphs.push([]); else paragraphs.at(-1).push(run); }
  return paragraphs.map(paragraph => {
    const align = paragraph[0]?.align;
    return `<p${align ? ` style="text-align:${align};"` : ''}>${paragraph.map(run => {
    const decoration = [run.underline && 'underline', run.strike && 'line-through'].filter(Boolean).join(' ') || 'none';
    const css = `font-family:${run.fontFamily};font-size:${run.fontSize}px;color:${run.color};font-weight:${run.bold ? 'bold' : 'normal'};font-style:${run.italic ? 'italic' : 'normal'};text-decoration:${decoration};white-space:pre-wrap;${run.align ? `text-align:${run.align};` : ''}`;
    const span = `<span style="${esc(css)}">${esc(run.text)}</span>`;
    return run.link ? `<a href="${esc(run.link)}">${span}</a>` : span;
    }).join('')}</p>`;
  }).join('');
}
export function sanitizeRichText(html) { return runsHTML(parseRichText(html)); }

function replace(target, source) {
  for (const name of Object.keys(target)) delete target[name];
  for (const [name, value] of Object.entries(source)) Object.defineProperty(target, name, { value, enumerable: true, writable: true, configurable: true });
}
export function setRichText(doc, id, html) {
  const safe = sanitizeRichText(html), working = parseDocument(serializeDocument(doc));
  let entry;
  function visit(objects, ancestors = []) {
    for (const raw of objects) {
      if (raw.id != null && id != null && String(raw.id) === String(id)) entry = { raw, ancestors };
      if (Array.isArray(raw.children)) visit(raw.children, [...ancestors, raw]);
    }
  }
  visit(working.stage.objects);
  if (!entry) throw new Error('That diagram object no longer exists.');
  const { raw, ancestors } = entry;
  if ([raw, ...ancestors].some(value => isObjectLocked(working, value))) throw new Error('This text belongs to a locked object or layer.');
  if (objectKind(raw) === 'unsupported' || ancestors.some(value => objectKind(value) !== 'group')) throw new Error('Unsupported objects and their children are preserved read-only.');
  if (objectKind(raw) === 'group') throw new Error('Select a text label or shape inside this group.');
  let label = raw.graphic?.type === 'Text' ? raw : raw.children?.find(child => child.graphic?.type === 'Text' && objectKind(child) === 'text');
  if (label && isObjectLocked(working, label)) throw new Error('This text label is locked.');
  if (!label) {
    const added = addShape(working, 'text', { text: '', width: Math.max(1, (raw.width || 160) - 4), height: raw.height || 80 });
    label = working.stage.objects.pop();
    if (label.id !== added) throw new Error('Could not allocate a text label safely.');
    label.x = 2; label.y = 0; label.uid = null; label.order = 'auto'; label.layerId = raw.layerId;
    raw.children ??= []; raw.children.push(label);
  }
  label.graphic.Text.html = safe;
  serializeDocument(working);
  replace(doc, working);
  return safe;
}

function checkedPatch(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch) || ![Object.prototype, null].includes(Object.getPrototypeOf(patch))) throw new Error('Formatting must be a plain object.');
  const clean = Object.create(null);
  for (const [name, value] of Object.entries(patch)) {
    if (['bold', 'italic', 'underline', 'strike'].includes(name) && typeof value === 'boolean') clean[name] = value;
    else if (name === 'fontFamily' && safeFont(value)) clean[name] = safeFont(value);
    else if (name === 'fontSize' && typeof value === 'number' && Number.isFinite(value) && value >= 1 && value <= 512) clean[name] = value;
    else if (name === 'color' && safeColor(value)) clean[name] = value;
    else if (name === 'link' && (value === '' || value == null || safeLink(value))) clean[name] = value || undefined;
    else throw new Error(`Unsupported or unsafe inline format: ${name}.`);
  }
  return clean;
}

export function applyInlineFormat(element, patch, source = element?.innerHTML) {
  const clean = checkedPatch(patch), document = element?.ownerDocument, selection = document?.defaultView?.getSelection();
  if (!selection?.rangeCount) return false;
  const range = selection.getRangeAt(0);
  if (!element.contains(range.startContainer) || !element.contains(range.endContainer) || range.collapsed) return false;
  const prefix = range.cloneRange(); prefix.selectNodeContents(element); prefix.setEnd(range.startContainer, range.startOffset);
  const start = prefix.toString().length, end = start + range.toString().length;
  element.innerHTML = formatRichTextRange(source, start, end, clean);
  // Range.toString counts text nodes, so BRs deliberately do not consume an
  // offset. This also supports a selection crossing several paragraph lines.
  const walker = document.createTreeWalker(element, 4), restored = document.createRange();
  let node, total = 0, began = false;
  while ((node = walker.nextNode())) {
    const length = node.textContent.length;
    if (!began && start <= total + length) { restored.setStart(node, Math.max(0, start - total)); began = true; }
    if (end <= total + length) { restored.setEnd(node, Math.max(0, end - total)); break; }
    total += length;
  }
  if (began) { selection.removeAllRanges(); selection.addRange(restored); }
  return true;
}

/** Pure counterpart of the DOM selection operation; BRs consume no text offset. */
export function formatRichTextRange(html, start, end, patch) {
  const clean = checkedPatch(patch), runs = parseRichText(html), formatted = [];
  const length = runs.reduce((sum, run) => sum + (run.break ? 0 : run.text.length), 0);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end > length) throw new Error('Choose a valid rich text selection range.');
  let offset = 0;
  for (const run of runs) {
    if (run.break) { formatted.push(run); continue; }
    const a = Math.max(0, Math.min(run.text.length, start - offset)), b = Math.max(0, Math.min(run.text.length, end - offset));
    if (a > 0) formatted.push({ ...run, text: run.text.slice(0, a) });
    if (b > a) formatted.push({ ...run, ...clean, text: run.text.slice(a, b) });
    if (b < run.text.length) formatted.push({ ...run, text: run.text.slice(Math.max(a, b)) });
    offset += run.text.length;
  }
  return runsHTML(formatted);
}

export function layoutRichText(runs, options = {}) {
  if (!Array.isArray(runs) || runs.length > MAX_TEXT) throw new Error('Choose a valid list of rich text runs.');
  const numeric = (value, fallback, min, max) => value == null ? fallback : typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : (() => { throw new Error('Text layout dimensions must be finite bounded numbers.'); })();
  const width = numeric(options.width, 160, 1, 1e7), height = numeric(options.height, 80, 1, 1e7), fontSize = numeric(options.fontSize, 16, 1, 512);
  const measure = typeof options.measureText === 'function' ? options.measureText : (text, style) => [...text].reduce((sum, ch) => sum + (/\s/.test(ch) ? .32 : /[ilI.,!'|]/.test(ch) ? .28 : /[MW@]/.test(ch) ? .85 : .56) * style.fontSize * (style.bold ? 1.06 : 1), 0);
  const lines = []; let line = { runs: [], width: 0, height: fontSize * 1.25 };
  let totalText = 0;
  const finish = (paragraphEnd = false) => { line.paragraphEnd = paragraphEnd; lines.push(line); line = { runs: [], width: 0, height: fontSize * 1.25 }; };
  for (const source of runs) {
    if (!source || ![Object.prototype, null].includes(Object.getPrototypeOf(source)) || typeof source.text !== 'string') throw new Error('Text runs must be plain objects containing a text string.');
    if ((totalText += source.text.length) > MAX_TEXT) throw new Error('Rich text exceeds 100,000 characters.');
    const style = { ...DEFAULT, text: source.text, fontSize: numeric(source.fontSize, fontSize, 1, 512) };
    for (const key of ['bold', 'italic', 'underline', 'strike']) if (typeof source[key] === 'boolean') style[key] = source[key];
    if (safeFont(source.fontFamily)) style.fontFamily = safeFont(source.fontFamily);
    if (safeColor(source.color)) style.color = source.color;
    if (safeLink(source.link)) style.link = source.link;
    if (['left', 'center', 'right', 'justify'].includes(source.align)) style.align = source.align;
    if (source.break) { line.height = Math.max(line.height, style.fontSize * 1.25); finish(true); continue; }
    // Words remain intact where possible. Long unbroken words split by Unicode
    // code point so the editor remains usable for URLs and pasted identifiers.
    for (const token of source.text.split(/(\s+)/u).filter(Boolean)) {
      for (const part of token.split(/(\n)/)) {
        if (part === '\n') { finish(true); continue; }
        if (!part) continue;
        let measured = measure(part, style); if (measured && typeof measured === 'object') measured = measured.width;
        measured = numeric(measured, 0, 0, 1e9);
        if (line.width && line.width + measured > width) finish();
        const chunks = measured > width ? [...part] : [part];
        for (const text of chunks) {
          let size = measure(text, style); if (size && typeof size === 'object') size = size.width;
          size = numeric(size, 0, 0, 1e9);
          if (line.width && line.width + size > width) finish();
          line.runs.push({ ...style, text, x: line.width, width: size }); line.width += size; line.height = Math.max(line.height, style.fontSize * 1.25);
        }
      }
    }
  }
  if (line.runs.length || !lines.length || runs.at(-1)?.break) finish(true);
  const contentHeight = lines.reduce((sum, item) => sum + item.height, 0), vertical = options.verticalAlign ?? 'middle';
  let y = vertical === 'bottom' ? height - contentHeight : vertical === 'middle' ? (height - contentHeight) / 2 : 0;
  for (const item of lines) {
    const align = item.runs[0]?.align ?? options.align ?? 'left';
    if (align === 'justify' && !item.paragraphEnd && item.width < width) {
      const spaces = item.runs.reduce((sum, run) => sum + (run.text.match(/\s/g)?.length || 0), 0);
      if (spaces) {
        const extra = (width - item.width) / spaces; let shift = 0;
        for (const run of item.runs) { run.x += shift; const grow = (run.text.match(/\s/g)?.length || 0) * extra; run.width += grow; shift += grow; }
        item.width = width;
      }
    }
    item.x = align === 'right' ? width - item.width : align === 'center' ? (width - item.width) / 2 : 0;
    item.y = y; const baseline = y + item.height * .8;
    for (const run of item.runs) { run.x += item.x; run.y = baseline; run.height = item.height; }
    y += item.height;
  }
  return { lines, width: Math.max(0, ...lines.map(item => item.width)), height: contentHeight, overflow: contentHeight > height || lines.some(item => item.width > width) };
}
