import test from 'node:test';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
import {createFormattingToolbar} from '../src/formatting-toolbar.js';
import {createColourPicker} from '../src/colour-picker.js';

test('formatting disclosures reposition after overflow layout finishes', async () => {
  const win=new Window(), previousWindow=globalThis.window, previousDocument=globalThis.document;
  globalThis.window=win;globalThis.document=win.document;
  try {
    win.document.body.innerHTML='<div class="actionbar"><form><details class="format-popover"><summary>Format</summary><div class="format-popover-panel"><input></div></details></form></div>';
    const root=win.document.querySelector('form'),bar=root.parentElement,details=root.querySelector('details'),summary=root.querySelector('summary'),panel=root.querySelector('.format-popover-panel');
    let left=20,bottom=80;
    summary.getBoundingClientRect=()=>({left,bottom});
    createFormattingToolbar(root);summary.click();
    assert.equal(panel.style.left,'20px');assert.equal(panel.style.top,'85px');
    left=140;bottom=210;bar.dispatchEvent(new win.Event('toolbarlayout',{bubbles:true}));
    assert.equal(details.open,true);assert.equal(panel.style.left,'140px');assert.equal(panel.style.top,'215px');
  } finally {
    globalThis.window=previousWindow;globalThis.document=previousDocument;
    await win.happyDOM.close();
  }
});

test('open colour palettes reposition after overflow layout finishes', async () => {
  const win=new Window();
  try {
    win.document.body.innerHTML='<div class="actionbar"><label>Fill<input value="#ff0000" id="fill"></label></div>';
    const bar=win.document.querySelector('.actionbar');
    createColourPicker(win.document.getElementById('fill'));
    const button=bar.querySelector('.colour-trigger'),panel=bar.querySelector('.colour-picker');
    let left=20,bottom=80;
    button.getBoundingClientRect=()=>({left,bottom});panel.getBoundingClientRect=()=>({height:100});
    button.click();assert.equal(panel.style.left,'20px');assert.equal(panel.style.top,'85px');
    left=140;bottom=210;bar.dispatchEvent(new win.Event('toolbarlayout',{bubbles:true}));
    assert.equal(panel.hidden,false);assert.equal(panel.style.left,'140px');assert.equal(panel.style.top,'215px');
  } finally { await win.happyDOM.close(); }
});
