import test from 'node:test';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
import {createMenubar} from '../src/menubar.js';

function setup(t) {
  const window = new Window();
  t.after(() => window.happyDOM.close());
  window.document.body.innerHTML = `<nav class="menubar"><details><summary>File</summary><div class="menu"><button>Open</button><button>Save</button><details><summary>Submenu</summary><div><button>Nested item</button></div></details></div></details><details><summary>Edit</summary><div class="menu"><button>Undo</button></div></details><details><summary>Themes</summary><div class="menu"><select><option>Sea glass</option><option>Warm</option></select></div></details></nav><button id="outside">Canvas tool</button>`;
  const bar = window.document.querySelector('nav'), menus = [...bar.children];
  const [file, edit, themes] = menus, summary = file.querySelector('summary'), panel = file.querySelector('.menu'), button = panel.querySelector('button'), outside = window.document.getElementById('outside');
  let clock = 0, id = 0;
  const pending = new Map();
  window.setTimeout = (run, delay) => { pending.set(++id, {run, at: clock + delay}); return id; };
  window.clearTimeout = id => pending.delete(id);
  const advance = amount => {
    clock += amount;
    for (const [id, timer] of [...pending]) if (timer.at <= clock) {pending.delete(id); timer.run();}
  };
  const pointer = (node, type, pointerType = 'mouse', relatedTarget = null) => node.dispatchEvent(new window.PointerEvent(type, {bubbles: false, pointerType, relatedTarget}));
  const key = (node, key, options = {}) => {
    const event = new window.KeyboardEvent('keydown', {key, bubbles: true, cancelable: true, ...options});
    node.dispatchEvent(event); return event;
  };
  const api = createMenubar(bar);
  const open = (menu = file, mode = 'mouse') => {
    const trigger = menu.querySelector('summary');
    if (mode === 'keyboard') key(trigger, 'Enter');
    else menu.dispatchEvent(new window.PointerEvent('pointerdown', {bubbles: true, pointerType: mode}));
    trigger.focus();
    trigger.dispatchEvent(new window.MouseEvent('click', {bubbles: true, detail: mode === 'keyboard' ? 0 : 1}));
    // Happy DOM does not implement native summary activation.
    menu.open = true;
    menu.dispatchEvent(new window.Event('toggle'));
  };
  return {window, bar, file, edit, themes, summary, panel, button, outside, advance, pointer, key, open, api};
}

test('mouse exit closes a menu after a short grace period and keeps focus on its summary', t => {
  const {window, file, summary, button, outside, advance, pointer, open} = setup(t);
  open(); button.focus(); pointer(file, 'pointerleave', 'mouse', outside);
  advance(179); assert.equal(file.open, true);
  advance(1); assert.equal(file.open, false); assert.equal(window.document.activeElement, summary);
});

test('crossing the summary-panel gap or returning before the delay keeps the menu usable', t => {
  const {file, panel, outside, advance, pointer, open} = setup(t);
  open(); pointer(file, 'pointerleave', 'mouse', outside); advance(100);
  pointer(file, 'pointerenter', 'mouse', outside); advance(500); assert.equal(file.open, true);
  pointer(file, 'pointerleave', 'mouse', panel); advance(500); assert.equal(file.open, true);
  pointer(file, 'pointerleave', 'mouse', outside); advance(180); assert.equal(file.open, false);
});

test('moving between the panel and a nested submenu does not dismiss the parent', t => {
  const {file, panel, advance, pointer, open} = setup(t);
  open(); const nested = panel.querySelector('details'); nested.open = true;
  pointer(file, 'pointerleave', 'mouse', nested.querySelector('button'));
  advance(200); assert.equal(file.open, true);
  pointer(file, 'pointerleave', 'mouse', panel); advance(200); assert.equal(file.open, true);
});

test('keyboard and touch menus ignore incidental mouse and touch exits', t => {
  const {file, outside, advance, pointer, open, api} = setup(t);
  for (const mode of ['keyboard', 'touch', 'pen']) {
    open(file, mode);
    pointer(file, 'pointerleave', mode, outside); advance(300); assert.equal(file.open, true, mode);
    pointer(file, 'pointerleave', 'mouse', outside); advance(300); assert.equal(file.open, true, mode);
    api.closeAll();
  }
});

test('keyboard use cancels a pending mouse dismissal and Escape returns focus', t => {
  const {window, file, summary, button, outside, advance, pointer, key, open} = setup(t);
  open(); button.focus(); pointer(file, 'pointerleave', 'mouse', outside);
  const tab = key(button, 'Tab'); advance(300);
  assert.equal(tab.defaultPrevented, false); assert.equal(file.open, true);
  const escape = key(button, 'Escape'); assert.equal(escape.defaultPrevented, true);
  assert.equal(file.open, false); assert.equal(window.document.activeElement, summary);
});

test('native menu controls keep keys without triggering canvas shortcuts', t => {
  const {window, file, themes, button, key, open} = setup(t);
  const received = []; window.document.addEventListener('keydown', event => received.push(event.key));
  open(); button.focus();
  for (const name of ['Enter', ' ', 'ArrowDown', 'Delete', 'Tab']) assert.equal(key(button, name).defaultPrevented, false);
  assert.deepEqual(received, []);
  open(themes, 'keyboard'); const select = themes.querySelector('select'); select.focus();
  assert.equal(key(select, 'ArrowDown').defaultPrevented, false); assert.deepEqual(received, []);
  key(select, 's', {ctrlKey: true}); assert.deepEqual(received, ['s']); assert.equal(file.open, false);
});

test('native select popup interaction is not interrupted by mouse exit and reopening resets dismissal', t => {
  const {window, themes, outside, advance, pointer, open} = setup(t);
  const select = themes.querySelector('select'), summary = themes.querySelector('summary');
  open(themes); select.focus();
  select.dispatchEvent(new window.PointerEvent('pointerdown', {bubbles: true, pointerType: 'mouse'}));
  pointer(themes, 'pointerleave', 'mouse', outside); advance(300); assert.equal(themes.open, true);
  outside.click(); assert.equal(themes.open, false);
  summary.dispatchEvent(new window.PointerEvent('pointerdown', {bubbles: true, pointerType: 'mouse'}));
  open(themes); pointer(themes, 'pointerleave', 'mouse', outside); advance(180); assert.equal(themes.open, false);
});

test('switching menus, outside clicks, and tabbing away close without stealing outside focus', t => {
  const {window, file, edit, button, outside, advance, pointer, open} = setup(t);
  open(); pointer(file, 'pointerleave', 'mouse', edit); open(edit);
  advance(300); assert.equal(file.open, false); assert.equal(edit.open, true);
  outside.focus(); outside.click(); assert.equal(edit.open, false); assert.equal(window.document.activeElement, outside);
  open(); button.focus(); outside.focus(); assert.equal(file.open, false); assert.equal(window.document.activeElement, outside);
  open(); outside.click(); assert.equal(file.open, false);
});

test('closing then reopening does not retain a stale mouse exit timer', t => {
  const {file, summary, outside, advance, pointer, open, api} = setup(t);
  open(); pointer(file, 'pointerleave', 'mouse', outside); advance(100); api.closeAll();
  open(file, 'keyboard'); advance(300); assert.equal(file.open, true);
  summary.click(); file.open = false; file.dispatchEvent(new file.ownerDocument.defaultView.Event('toggle'));
  advance(300); assert.equal(file.open, false);
});

test('window blur closes menus and cancels pending work', t => {
  const {window, file, summary, outside, advance, pointer, open} = setup(t);
  open(); pointer(file, 'pointerleave', 'mouse', outside); window.dispatchEvent(new window.Event('blur'));
  assert.equal(file.open, false); assert.equal(window.document.activeElement, summary); advance(300); assert.equal(file.open, false);
});
