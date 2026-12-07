import { syncColourPicker, closeColourPicker } from './colour-picker.js';
import { applyInlineFormat, parseRichText } from './richtext.js';

/** Keep an explicit text selection while native toolbar controls take focus.
 * The bookmark is scoped to one edit session and never selects other labels. */
export function createInlineFormatting({ editor, toolbar, finish, message, focusInvalid = field => field.focus({ preventScroll: true }), change = () => {}, navigationControls = [], readHTML = () => editor.innerHTML }) {
  const document = editor.ownerDocument;
  const fields = [...toolbar.querySelectorAll('[data-inline-style]')];
  const buttons = [...toolbar.querySelectorAll('[data-inline-format]')];
  let active = false, bookmark = null, values = {}, updating = false;
  const dirty = new Set();
  const controls = [toolbar, ...navigationControls];
  const inControls = node => !!node && controls.some(control => control.contains(node));
  const inside = range => range && editor.contains(range.startContainer) && editor.contains(range.endContainer);

  function selectionValues(range) {
    const prefix = range.cloneRange();
    prefix.selectNodeContents(editor); prefix.setEnd(range.startContainer, range.startOffset);
    const start = prefix.toString().length, end = start + range.toString().length;
    let offset = 0;
    const selected = parseRichText(readHTML()).filter(run => {
      if (run.break) return false;
      const from = offset; offset += run.text.length;
      return from < end && offset > start;
    });
    return Object.fromEntries(['fontFamily', 'fontSize', 'color', 'bold', 'italic', 'underline', 'strike'].map(key =>
      [key, selected.length && selected.every(run => run[key] === selected[0][key]) ? selected[0][key] : null]));
  }

  function refresh() {
    let selected = inside(bookmark) && !bookmark.collapsed;
    try { values = selected ? selectionValues(bookmark) : {}; }
    catch { bookmark = null; selected = false; values = {}; }
    for (const field of fields) {
      field.disabled = !selected;
      if (dirty.has(field)) { syncColourPicker(field); continue; }
      const value = values[field.dataset.inlineStyle];
      if (field.tagName === 'SELECT') {
        field.querySelector('[data-imported-font]')?.remove();
        if (value != null && ![...field.options].some(option => option.value === value)) {
          const option = document.createElement('option'); option.value = value; option.textContent = value;
          option.dataset.importedFont = 'true'; field.append(option);
        }
      }
      field.value = value ?? ''; field.placeholder = selected ? 'Mixed' : 'Select text';
      field.removeAttribute('aria-invalid');syncColourPicker(field);
    }
    for (const button of buttons) {
      button.disabled = !selected;
      const value = values[button.dataset.inlineFormat];
      button.setAttribute('aria-pressed', value == null && selected ? 'mixed' : String(value === true));
    }
  }

  function capture() {
    if (!active || updating) return;
    const selection = document.defaultView.getSelection(), range = selection?.rangeCount ? selection.getRangeAt(0) : null;
    if (inside(range)) bookmark = range.cloneRange();
    else if (!inControls(document.activeElement)) bookmark = null;
    refresh();
  }

  function apply(patch) {
    if (!active) return false;
    if (editor.contains(document.activeElement)) capture();
    if (!inside(bookmark) || bookmark.collapsed) { message('Select a word or range of text first.'); return false; }
    if (Object.entries(patch).every(([key, value]) => values[key] === value)) return true;
    const selection = document.defaultView.getSelection(), range = bookmark.cloneRange(), control = toolbar.contains(document.activeElement) ? document.activeElement : null;
    updating = true;
    try {
      selection.removeAllRanges(); selection.addRange(range);
      if (!applyInlineFormat(editor, patch, readHTML())) return false;
      bookmark = selection.getRangeAt(0).cloneRange(); refresh(); change();
      return true;
    } finally { updating = false; control?.focus({ preventScroll: true }); }
  }

  function flush() {
    if (!active) return true;
    for (const field of [...dirty]) {
      const key = field.dataset.inlineStyle, value = field.value.trim();
      try {
        if (!value || field.type === 'number' && !field.checkValidity()) throw new Error(key === 'fontSize' ? 'Choose a text size from 1 to 512.' : 'Enter a text colour.');
        dirty.delete(field);
        if (!apply({ [key]: key === 'fontSize' ? Number(value) : value })) { dirty.add(field); return false; }
      } catch (error) { dirty.add(field); field.setAttribute('aria-invalid', 'true'); message(error.message); focusInvalid(field); return false; }
    }
    return true;
  }
  function format(patch) { return flush() && apply(patch); }
  for (const field of fields) {
    field.addEventListener('input', () => { if (!active) return; dirty.add(field); field.removeAttribute('aria-invalid'); });
    field.addEventListener('change', () => { if (!active) return; dirty.add(field); flush(); });
  }
  for (const button of buttons) {
    button.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('click', () => format({ [button.dataset.inlineFormat]: values[button.dataset.inlineFormat] !== true }));
  }
  // Selection change after a control gains focus must not replace the bookmark
  // with the selection inside a numeric/colour field or another editor.
  document.addEventListener('selectionchange', () => { if (document.activeElement === editor) capture(); });
  for (const event of ['input', 'keyup', 'pointerup']) editor.addEventListener(event, capture);
  toolbar.addEventListener('pointerdown', () => { if (document.activeElement === editor) capture(); });
  editor.addEventListener('blur', event => {
    if (!active) return;
    if (!inControls(event.relatedTarget)) finish(false, false);
  });
  for (const control of controls) control.addEventListener('focusout', event => {
    if (active && !inControls(event.relatedTarget) && !editor.contains(event.relatedTarget)) finish(false, false);
  });

  return {
    start() { active = true; bookmark = null; dirty.clear(); capture(); },
    close() { fields.forEach(closeColourPicker); active = false; bookmark = null; values = {}; dirty.clear(); },
    format, flush,
    focus() { capture(); (fields.find(field => !field.disabled) || toolbar).focus({ preventScroll: true }); },
  };
}
