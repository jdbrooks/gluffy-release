import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { createTextAlignment } from '../src/text-alignment.js';
import { createFormattingToolbar } from '../src/formatting-toolbar.js';

function setup() {
 const win=new Window();
 win.document.body.innerHTML='<div id="bar"><label>Align<select id="source"><option value="left">Left</option><option value="center" selected>Centre</option><option value="right">Right</option></select></label><details class="format-popover"><summary><span class="text-alignment-preview"></span></summary><div class="format-popover-panel" data-panel-width="56"></div></details></div>';
 const doc=win.document,source=doc.querySelector('#source'),details=doc.querySelector('details');let allowed=true;
 const alignment=createTextAlignment(source,details,{flush:()=>allowed});
 return{win,doc,source,details,alignment,block:()=>allowed=false};
}
test('alignment menu shows three distinct icons and commits through the source field once',()=>{
 const{win,doc,source,details,alignment}=setup();let inputs=0,changes=0;
 source.addEventListener('input',()=>inputs++);source.addEventListener('change',()=>changes++);
 details.querySelector('summary').click();
 const choices=[...details.querySelectorAll('button')];assert.equal(choices.length,3);
 assert.equal(new Set(choices.map(button=>button.querySelector('path').getAttribute('d'))).size,3);
 assert.equal(choices[1].getAttribute('aria-pressed'),'true');choices[2].click();
 assert.equal(source.value,'right');assert.equal(inputs,1);assert.equal(changes,1);assert.equal(details.open,false);
 assert.equal(doc.activeElement,details.querySelector('summary'));assert.match(doc.activeElement.title,/Right/);
 source.value='left';alignment.sync();assert.equal(choices[0].getAttribute('aria-pressed'),'true');win.happyDOM.abort();
});
test('mixed, locked and invalid-pending text cannot silently change alignment',()=>{
 const{win,source,details,alignment,block}=setup();source.dataset.mixed='true';alignment.sync();details.querySelector('summary').click();
 assert.ok([...details.querySelectorAll('button')].every(b=>b.getAttribute('aria-pressed')==='false'));assert.match(details.querySelector('summary').title,/Mixed/);
 block();details.querySelector('button').click();assert.equal(source.value,'center');assert.equal(details.open,true);
 source.disabled=true;alignment.sync();assert.equal(details.open,false);assert.equal(details.querySelector('summary').tabIndex,-1);
 assert.ok([...details.querySelectorAll('button')].every(b=>b.disabled));win.happyDOM.abort();
});
test('alignment uses narrow clamped positioning and supports arrows, Home/End and Escape',()=>{
 const{win,doc,details}=setup(),oldDoc=globalThis.document,oldWindow=globalThis.window;
 globalThis.document=doc;globalThis.window=win;
 try{
  win.innerWidth=320;details.querySelector('summary').getBoundingClientRect=()=>({left:300,bottom:50});
  createFormattingToolbar(doc.querySelector('#bar'));
  const key=(node,key)=>node.dispatchEvent(new win.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
  key(details.querySelector('summary'),'ArrowDown');assert.equal(details.open,true);
  assert.equal(details.querySelector('.format-popover-panel').style.width,'56px');assert.equal(details.querySelector('.format-popover-panel').style.left,'256px');
  assert.equal(doc.activeElement.dataset.connectorValue,'center');key(doc.activeElement,'End');assert.equal(doc.activeElement.dataset.connectorValue,'right');
  key(doc.activeElement,'Home');assert.equal(doc.activeElement.dataset.connectorValue,'left');key(doc.activeElement,'Escape');assert.equal(details.open,false);assert.equal(doc.activeElement,details.querySelector('summary'));
 }finally{globalThis.document=oldDoc;globalThis.window=oldWindow;win.happyDOM.abort();}
});
