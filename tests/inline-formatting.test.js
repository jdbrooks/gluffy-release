import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { readFile } from 'node:fs/promises';
import { createInlineFormatting } from '../src/inline-formatting.js';
import { parseRichText, sanitizeRichText } from '../src/richtext.js';

const source = await readFile(new URL('../index.html', import.meta.url), 'utf8');
async function setup(run) {
  const win = new Window({ settings: { disableCSSFileLoading: true, disableJavaScriptFileLoading: true, disableJavaScriptEvaluation: true } });
  win.document.write(source);
  const $ = id => win.document.getElementById(id), editor = $('inline-editor'), toolbar = $('inline-formatting'), messages = [], finishes = [];
  const ui = createInlineFormatting({ editor, toolbar, message: text => messages.push(text), finish: (...args) => finishes.push(args) });
  function select(start, end) {
    const walker = win.document.createTreeWalker(editor, 4), range = win.document.createRange();
    let node, offset = 0, began = false;
    while ((node = walker.nextNode())) {
      if (!began && start <= offset + node.length) { range.setStart(node, start - offset); began = true; }
      if (end <= offset + node.length) { range.setEnd(node, end - offset); break; }
      offset += node.length;
    }
    const selection = win.getSelection(); selection.removeAllRanges(); selection.addRange(range);
    win.document.dispatchEvent(new win.Event('selectionchange'));
  }
  const start = (html, from = 0, to) => { editor.innerHTML = sanitizeRichText(html); editor.hidden = false; toolbar.hidden = false; editor.focus(); select(from, to ?? editor.textContent.length); ui.start(); };
  const change = (id, value) => { $(id).focus(); $(id).value = value; $(id).dispatchEvent(new win.Event('change', { bubbles: true })); };
  try { await run({ win, $, editor, toolbar, ui, select, start, change, messages, finishes }); }
  finally { await win.happyDOM.close(); }
}

test('contextual font size and colour preserve the bookmarked text when controls own focus', () => setup(({ win, $, editor, start, change, finishes }) => {
  start('<p>Start <b>middle</b> end</p>', 6, 12);
  change('inline-font', 'Georgia'); change('inline-size', '23.5'); change('inline-color', '#aabbcc');
  const runs = parseRichText(editor.innerHTML);
  assert.deepEqual(runs.map(run => [run.text, run.fontFamily, run.fontSize, run.color, run.bold]), [
    ['Start ', 'Arial', 16, '#314d53', false], ['middle', 'Georgia', 23.5, '#aabbcc', true], [' end', 'Arial', 16, '#314d53', false],
  ]);
  assert.equal(win.document.activeElement, $('inline-color'));
  assert.equal(win.getSelection().toString(), 'middle'); assert.deepEqual(finishes, []);
}));

test('mixed values are explicit; changing one property keeps all other run formatting', () => setup(({ $, editor, start, change }) => {
  start('<p><span style="font-family:Georgia;font-size:12px;color:red">One</span><i style="font-family:Verdana;font-size:25px;color:rgb(1, 2, 3)">Two</i></p>');
  for (const id of ['inline-font', 'inline-size', 'inline-color']) assert.equal($(id).value, '');
  assert.equal($('inline-size').placeholder, 'Mixed');
  change('inline-color', '#123456');
  assert.deepEqual(parseRichText(editor.innerHTML).map(run => [run.text, run.fontFamily, run.fontSize, run.italic, run.color]), [
    ['One', 'Georgia', 12, false, '#123456'], ['Two', 'Verdana', 25, true, '#123456'],
  ]);
}));

test('imported font and colour are displayed and unchanged control events leave markup untouched', () => setup(({ $, editor, start, change, finishes }) => {
  start('<span style="font-family:Custom Font, serif;color:rgb(1, 2, 3);font-size:17.25px">Imported</span>');
  const before = editor.innerHTML;
  assert.equal($('inline-font').value, 'Custom Font, serif'); assert.equal($('inline-color').value, 'rgb(1, 2, 3)');
  change('inline-font', 'Custom Font, serif'); change('inline-size', '17.25'); change('inline-color', 'rgb(1, 2, 3)');
  assert.equal(editor.innerHTML, before); assert.deepEqual(finishes, []);
}));

test('range formatting preserves paragraphs, Unicode, safe links, and repeated operations', () => setup(({ editor, start, change }) => {
  start('<p>A😀</p><p><a href="https://example.com">B</a>C</p>', 1, 4);
  change('inline-font', 'Courier New'); change('inline-size', '32');
  const runs = parseRichText(editor.innerHTML);
  assert.equal(runs.map(run => run.text).join(''), 'A😀\nBC');
  assert.equal(runs.find(run => run.text === '😀').fontSize, 32);
  const linked = runs.find(run => run.text === 'B'); assert.equal(linked.fontFamily, 'Courier New'); assert.equal(linked.link, 'https://example.com');
  assert.equal(runs.at(-1).fontSize, 16);
}));

test('collapsed selection cannot format a previous range and a new edit session clears the bookmark', () => setup(({ $, editor, ui, select, start, change, messages }) => {
  start('First'); select(2, 2);
  assert.equal($('inline-font').disabled, true); assert.equal(ui.format({ fontSize: 40 }), false);
  assert.match(messages.at(-1), /Select a word/); assert.equal(parseRichText(editor.innerHTML)[0].fontSize, 16);
  ui.close(); assert.equal(ui.format({ fontSize: 45 }), false);
  start('Second', 1, 3); change('inline-color', 'red');
  assert.deepEqual(parseRichText(editor.innerHTML).map(run => [run.text, run.color]), [['S', '#314d53'], ['ec', 'red'], ['ond', '#314d53']]);
}));

test('invalid sizes and unsafe colours are rejected atomically without losing the selected text', () => setup(({ $, editor, start, change, messages }) => {
  start('Safe'); const before = editor.innerHTML;
  for (const value of ['0', '513', '-1', '']) { change('inline-size', value); assert.equal(editor.innerHTML, before); assert.equal($('inline-size').getAttribute('aria-invalid'), 'true'); }
  change('inline-size', '16'); change('inline-color', 'url(https://example.com/leak)'); assert.equal(editor.innerHTML, before); assert.equal($('inline-color').getAttribute('aria-invalid'), 'true');
  assert.ok(messages.length >= 5); change('inline-color', '#314d53'); change('inline-size', '24'); assert.equal(parseRichText(editor.innerHTML)[0].fontSize, 24);
}));

test('keyboard focus enters the existing toolbar and leaving the session finishes once', () => setup(({ win, $, editor, toolbar, ui, start, finishes }) => {
  start('Focus'); ui.focus(); assert.equal(win.document.activeElement, $('inline-font')); assert.deepEqual(finishes, []);
  $('inline-size').focus(); $('inline-color').focus(); editor.focus(); assert.deepEqual(finishes, []);
  ui.focus(); $('document-name').focus(); assert.deepEqual(finishes, [[false, false]]);
  ui.close(); toolbar.dispatchEvent(new win.FocusEvent('focusout', { relatedTarget: $('document-name') })); assert.equal(finishes.length, 1);
}));

test('bold button toggles only the selected range and announces mixed state', () => setup(({ editor, toolbar, start }) => {
  start('<b>One</b> two'); const button = toolbar.querySelector('[data-inline-format="bold"]');
  assert.equal(button.getAttribute('aria-pressed'), 'mixed'); button.click(); assert.ok(parseRichText(editor.innerHTML).every(run => run.bold), editor.innerHTML);
  assert.equal(button.getAttribute('aria-pressed'), 'true'); button.click(); assert.ok(parseRichText(editor.innerHTML).every(run => !run.bold));
}));

test('pending colour and size flush before another format or completion without native change', () => setup(({ win, $, editor, toolbar, ui, start }) => {
  start('Pending'); $('inline-color').focus(); $('inline-color').value = '#ff0000'; $('inline-color').dispatchEvent(new win.Event('input'));
  toolbar.querySelector('[data-inline-format="bold"]').click();
  assert.ok(parseRichText(editor.innerHTML).every(run => run.bold && run.color === '#ff0000'));
  $('inline-size').focus(); $('inline-size').value = '28'; $('inline-size').dispatchEvent(new win.Event('input')); assert.equal(ui.flush(), true);
  assert.ok(parseRichText(editor.innerHTML).every(run => run.fontSize === 28 && run.color === '#ff0000'));
}));

test('oversized typed content disables formatting safely instead of throwing from selection events', () => setup(({ win, $, editor, ui, start }) => {
  start('Short'); editor.textContent = 'X'.repeat(100001);
  const range = win.document.createRange(); range.selectNodeContents(editor); win.getSelection().removeAllRanges(); win.getSelection().addRange(range);
  assert.doesNotThrow(() => editor.dispatchEvent(new win.Event('input'))); assert.equal($('inline-font').disabled, true); assert.equal(ui.format({ fontSize: 24 }), false);
}));

test('formatting notifies the in-place layout after a changed range without mutating on no-op', () => setup(({ editor, toolbar, start }) => {
  start('Resize');let layouts=0;
  const ui=createInlineFormatting({editor,toolbar,finish:()=>{},message:()=>{},change:()=>layouts++});ui.start();
  assert.equal(ui.format({fontSize:32}),true);assert.equal(layouts,1);
  assert.equal(ui.format({fontSize:32}),true);assert.equal(layouts,1);
  ui.close();assert.equal(ui.format({fontSize:40}),false);assert.equal(layouts,1);
}));


test('toolbar focus falls back safely for a caret without changing or finishing text', () => setup(({ win, $, editor, toolbar, ui, select, start, finishes }) => {
  start('Caret'); select(2, 2); const before = editor.innerHTML;
  assert.equal($('inline-done'), null);
  for (const field of toolbar.querySelectorAll('[data-inline-style]')) assert.equal(field.disabled, true);
  assert.doesNotThrow(() => ui.focus()); assert.equal(win.document.activeElement, toolbar);
  assert.equal(win.getSelection().isCollapsed, true); assert.equal(editor.innerHTML, before); assert.deepEqual(finishes, []);
  editor.focus(); select(0, 5); ui.focus(); assert.equal(win.document.activeElement, $('inline-font'));
  assert.deepEqual(finishes, []);
}));

test('empty editor focuses the toolbar without a Done button or range field', () => setup(({ win, editor, toolbar, ui, finishes }) => {
  editor.hidden = false; toolbar.hidden = false; editor.textContent = ''; editor.focus();
  const range = win.document.createRange(); range.selectNodeContents(editor); range.collapse(true);
  win.getSelection().removeAllRanges(); win.getSelection().addRange(range); ui.start();
  assert.doesNotThrow(() => ui.focus()); assert.equal(win.document.activeElement, toolbar);
  assert.equal(editor.innerHTML, ''); assert.equal(editor.hidden, false); assert.deepEqual(finishes, []);
}));

test('flushing an invalid pending size refocuses its field from another toolbar control', () => setup(({ win, $, editor, ui, start, finishes }) => {
  start('Preserve selection'); const before = editor.innerHTML, size = $('inline-size');
  for (const value of ['0', '513', '']) {
    size.focus(); size.value = value; size.dispatchEvent(new win.Event('input', { bubbles: true }));
    $('inline-font').focus(); assert.equal(win.document.activeElement, $('inline-font'));
    assert.equal(ui.flush(), false); assert.equal(win.document.activeElement, size);
    assert.equal(size.getAttribute('aria-invalid'), 'true'); assert.equal(editor.innerHTML, before);
    assert.equal(win.getSelection().toString(), 'Preserve selection'); assert.deepEqual(finishes, []);
  }
  size.value = '24'; size.dispatchEvent(new win.Event('input', { bubbles: true }));
  assert.equal(ui.flush(), true); assert.equal(size.hasAttribute('aria-invalid'), false);
  assert.ok(parseRichText(editor.innerHTML).every(run => run.fontSize === 24));
}));
