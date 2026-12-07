import test from 'node:test';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
import {readFileSync} from 'node:fs';
import {createToolbarOverflow} from '../src/toolbar-overflow.js';

async function fixture(run, options) {
  const win = new Window();
  try {
    win.document.body.innerHTML = `<div class="actionbar"><div class="toolbar-primary"><button id="select">Select</button><div class="toolbar-context"><div class="selection-tools"><form id="properties-form" class="selection-formatting"><button id="first" type="button">First</button><details id="last"><summary>Last</summary><input id="value" name="value"></details></form><div class="selection-actions-quick"><button id="delete">Delete</button></div></div></div></div><button id="toolbar-overflow-toggle" hidden></button></div><div contenteditable="true" id="editor"></div>`;
    const $ = id => win.document.getElementById(id), root = win.document.querySelector('.actionbar'), row = root.querySelector('.toolbar-primary');
    let width = 190;
    for (const id of ['select','first','last']) $(id).getBoundingClientRect = () => ({width:60,height:30});
    root.querySelector('.selection-actions-quick').getBoundingClientRect = () => ({width:60,height:30});
    Object.defineProperty(row, 'clientWidth', {get:()=>width - ($('toolbar-overflow-toggle').hidden ? 0 : 27)});
    $('toolbar-overflow-toggle').getBoundingClientRect = () => ({width:25,right:400,bottom:90});
    const api = createToolbarOverflow(root, options);
    await run({win,$,root,row,api,setWidth:value=>{width=value;api.update();}});
  } finally {await win.happyDOM.close();}
}

test('only trailing controls overflow, preserving original form membership and listeners', () => fixture(({win,$,row,api,setWidth}) => {
  assert.equal($('toolbar-overflow-toggle').hidden,false);
  assert.equal($('first').parentElement,$('properties-form'));
  assert.equal($('last').parentElement.className,'toolbar-overflow-clip');
  assert.equal($('value').form,$('properties-form'));
  assert.equal($('properties-form').querySelector('#value'),$('value'));
  let clicks=0;$('delete').addEventListener('click',()=>clicks++);
  $('editor').focus();
  const pointer = new win.MouseEvent('pointerdown',{bubbles:true,cancelable:true});
  $('toolbar-overflow-toggle').dispatchEvent(pointer);assert.equal(pointer.defaultPrevented,true);
  $('toolbar-overflow-toggle').dispatchEvent(new win.MouseEvent('click',{bubbles:true,detail:1}));
  assert.equal(win.document.activeElement,$('editor'));
  assert.equal($('toolbar-overflow-panel').hidden,false);
  assert.equal(row.scrollLeft,0);
  $('delete').click();assert.equal(clicks,1);
  setWidth(500);
  assert.equal($('toolbar-overflow-toggle').hidden,true);
  assert.equal($('toolbar-overflow-panel').hidden,true);
  assert.equal($('last').parentElement,$('properties-form'));
  assert.equal(win.document.querySelectorAll('#value').length,1);
  setWidth(190);api.open();assert.equal($('toolbar-overflow-panel').hidden,false);
}));

test('keyboard opening, nested disclosures, Escape and outside dismissal', () => fixture(({win,$,api}) => {
  const key=(node,value)=>node.dispatchEvent(new win.KeyboardEvent('keydown',{key:value,bubbles:true,cancelable:true}));
  $('toolbar-overflow-toggle').focus();key($('toolbar-overflow-toggle'),'ArrowDown');
  assert.equal($('toolbar-overflow-toggle').getAttribute('aria-expanded'),'true');
  assert.equal(win.document.activeElement.tagName,'SUMMARY');
  $('last').open=true;
  const nested=new win.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true});
  $('value').dispatchEvent(nested);assert.equal(nested.defaultPrevented,false,'Nested disclosure owns its first Escape');
  $('last').open=false;key($('value'),'Escape');
  assert.equal($('toolbar-overflow-panel').hidden,true);
  assert.equal(win.document.activeElement,$('toolbar-overflow-toggle'));
  api.open();$('editor').dispatchEvent(new win.MouseEvent('pointerdown',{bubbles:true}));
  assert.equal($('toolbar-overflow-panel').hidden,true);
  api.open();$('editor').focus();assert.equal($('toolbar-overflow-panel').hidden,true);
}));

test('hidden controls do not consume space and resizing preserves keyboard focus', () => fixture(({win,$,api,setWidth,row}) => {
  api.open();$('delete').focus();setWidth(180);
  assert.equal(win.document.activeElement,$('delete'));
  assert.equal(row.scrollLeft,0);
  $('last').hidden=true;$('delete').parentElement.hidden=true;setWidth(190);
  assert.equal($('toolbar-overflow-toggle').hidden,true);
  $('last').hidden=false;setWidth(170);assert.equal($('toolbar-overflow-toggle').hidden,false);
}));

test('shortcut reveal opens the original control and an unmeasured row stays untouched', () => fixture(({$,api,setWidth}) => {
  assert.equal($('toolbar-overflow-panel').hidden,true);
  api.reveal($('last'));
  assert.equal($('toolbar-overflow-panel').hidden,false);
  assert.equal($('value').form,$('properties-form'));
  api.close();setWidth(0);
  assert.equal($('value').form,$('properties-form'));
}));

test('ancestor CSS visibility is respected, and resizing a focused control opens overflow', () => fixture(({win,$,root,setWidth}) => {
  setWidth(500);$('first').focus();setWidth(70);
  assert.equal($('toolbar-overflow-panel').hidden,false);
  assert.equal(win.document.activeElement.id,'first');
  root.querySelector('.toolbar-context').style.display='none';setWidth(190);
  assert.equal($('toolbar-overflow-toggle').hidden,true);
}));

test('short viewports provide scrollable overflow and reveal scrolls the requested control into view', () => fixture(({win,$,api,setWidth}) => {
  win.innerWidth=120;win.innerHeight=140;setWidth(70);api.open();
  const panel=$('toolbar-overflow-panel');
  assert.ok(parseFloat(panel.style.top)>=8);
  assert.ok(parseFloat(panel.style.top)+parseFloat(panel.style.height)<=win.innerHeight-8);
  api.reveal($('delete'));
  assert.ok(panel.scrollTop>0);
  assert.equal($('delete').closest('.toolbar-overflow-clip').style.visibility,'');
  panel.dispatchEvent(new win.KeyboardEvent('keydown',{key:'Home',bubbles:true,cancelable:true}));
  assert.equal(panel.scrollTop,0);
}));

test('opening and closing do not cause a perpetual mutation/layout loop', () => fixture(async({win,api}) => {
  let frames=0;const request=win.requestAnimationFrame.bind(win);
  win.requestAnimationFrame=callback=>{frames++;return request(callback);};
  api.open();api.close();
  await new Promise(resolve=>setTimeout(resolve,60));
  assert.ok(frames<5,`Expected coalesced observer updates, got ${frames}`);
}));


test('invalid pending fields block dismissal, while Escape explicitly cancels', async () => {
  let valid=false, cancels=0;
  await fixture(({win,$,api}) => {
    api.open();$('delete').focus();
    assert.equal(api.close(),false);
    const outside=new win.MouseEvent('pointerdown',{bubbles:true,cancelable:true});
    $('editor').dispatchEvent(outside);assert.equal(outside.defaultPrevented,true);
    assert.equal($('toolbar-overflow-panel').hidden,false);
    $('editor').focus();assert.equal(win.document.activeElement.id,'delete');
    $('delete').dispatchEvent(new win.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
    assert.equal(cancels,1);assert.equal($('toolbar-overflow-panel').hidden,true);
    api.open();valid=true;assert.equal(api.close(),true);
  }, {beforeClose:()=>valid,cancel:()=>cancels++});
});

test('ancestor-hidden controls add no dropdown rows or gaps', () => fixture(({root,$,api,setWidth}) => {
  root.querySelector('.toolbar-context').style.display='none';
  setWidth(50);api.open();
  assert.equal($('toolbar-overflow-panel').querySelector('.toolbar-overflow-spacer').style.height,'54px');
}));


test('oversized groups stay partially visible and reveal lower focused fields', () => fixture(({win,$,api,setWidth}) => {
  const group=$('delete').parentElement;
  const top=()=> (parseFloat(group.parentElement.style.top)||0)+(parseFloat(group.style.top)||0);
  group.getBoundingClientRect=()=>({width:60,height:300,top:top()});
  $('delete').getBoundingClientRect=()=>({width:50,height:30,top:top()+240});
  win.innerWidth=120;win.innerHeight=140;setWidth(70);api.open();
  api.reveal(group);
  const frame=group.parentElement,panel=$('toolbar-overflow-panel');
  assert.equal(frame.className,'toolbar-overflow-clip');
  assert.equal(frame.style.visibility,'');
  assert.ok(parseFloat(frame.style.height)>0);
  assert.ok(parseFloat(frame.style.height)<300);
  const before=panel.scrollTop;
  api.reveal($('delete'));
  assert.ok(panel.scrollTop>before,'A lower field scrolls beyond the tall group’s top');
  assert.equal(frame.style.visibility,'');
  const fieldTop=$('delete').getBoundingClientRect().top;
  assert.ok(fieldTop>=parseFloat(panel.style.top)+8);
  assert.ok(fieldTop+30<=parseFloat(panel.style.top)+parseFloat(panel.style.height)-8);
}));

test('layout notifications follow final control placement and scrolling', () => fixture(({win,$,root,api,setWidth}) => {
  let notifications=0,frameTop;
  root.addEventListener('toolbarlayout',()=>{notifications++;frameTop=$('last').closest('.toolbar-overflow-clip')?.style.top;});
  api.open();assert.ok(notifications>0);assert.ok(frameTop.endsWith('px'));
  const before=notifications;setWidth(150);assert.ok(notifications>before);
  $('toolbar-overflow-panel').dispatchEvent(new win.Event('scroll'));
  assert.ok(notifications>before+1);
}));


test('reused overflow frames preserve original form and tab order across resize cycles', () => fixture(({$,setWidth,api}) => {
  api.open();
  const originalLast=$('last'), originalFirst=$('first');
  const host=originalLast.closest('.toolbar-overflow-host');
  const order=()=>[...host.querySelectorAll('.toolbar-overflow-clip > *')].map(node=>node.id);
  assert.deepEqual(order(),['last']);
  for (const width of [130,500,190,100,190,130]) {
    setWidth(width);
    if (width<190) assert.deepEqual(order(),['first','last']);
    else if (width===190) assert.deepEqual(order(),['last']);
    else assert.deepEqual(order(),[]);
    assert.equal($('first'),originalFirst);assert.equal($('last'),originalLast);
    assert.equal($('value').form,$('properties-form'));
  }
}));

test('one-row dropdown spacer fits inside the panel borders without artificial scroll overflow', () => fixture(({win,$,api}) => {
  const style=win.document.createElement('style');
  style.textContent=readFileSync(new URL('../src/styles.css',import.meta.url),'utf8');
  win.document.head.append(style);api.update();api.open();
  const panel=$('toolbar-overflow-panel'),spacer=panel.querySelector('.toolbar-overflow-spacer'),css=win.getComputedStyle(panel);
  const borders=parseFloat(css.borderTopWidth)+parseFloat(css.borderBottomWidth);
  assert.equal(css.boxSizing,'border-box');assert.equal(css.paddingTop,'0px');assert.equal(css.paddingBottom,'0px');
  assert.equal(parseFloat(spacer.style.height),parseFloat(panel.style.height)-borders);
  assert.equal(panel.scrollTop,0);
}));


test('formatting may restore active editor focus without closing overflow, but outside pointerdown still closes', async () => {
  let editing=true;
  await fixture(({win,$,api}) => {
    const panel=$('toolbar-overflow-panel');
    $('delete').addEventListener('click',()=>{$('editor').focus();});
    api.open();$('delete').focus();$('delete').click();
    assert.equal(win.document.activeElement.id,'editor');assert.equal(panel.hidden,false);
    $('editor').dispatchEvent(new win.MouseEvent('pointerdown',{bubbles:true,cancelable:true}));
    assert.equal(panel.hidden,true,'Actual outside pointer interactions still dismiss');
    api.open();$('delete').focus();editing=false;$('editor').focus();
    assert.equal(panel.hidden,true,'Inactive editor focus is outside the popup');
  },{retainOnFocus:target=>editing&&target.id==='editor'});
});


test('screen-reader status does not become a measured overflow item', async()=>{
 const win=new Window();try{
  win.document.body.innerHTML='<div class="actionbar"><div class="toolbar-primary"><button id="first">First</button><span class="visually-hidden" id="status">Nothing selected</span><div class="toolbar-context"><form class="selection-formatting"><button id="last">Last</button></form></div></div><button id="toolbar-overflow-toggle"></button></div>';
  const root=win.document.querySelector('.actionbar'),row=root.querySelector('.toolbar-primary'),status=root.querySelector('#status');Object.defineProperty(row,'clientWidth',{value:70});
  for(const button of root.querySelectorAll('button'))button.getBoundingClientRect=()=>({width:40,height:30,right:100,bottom:90});
  const api=createToolbarOverflow(root);api.open();assert.equal(status.classList.contains('toolbar-overflow-item'),false);assert.equal(status.parentElement,row);
  const first=root.querySelector('#first'),last=root.querySelector('#last');assert.ok(first.compareDocumentPosition(last)&win.Node.DOCUMENT_POSITION_FOLLOWING,'Overflow Tab order follows the visual order across original form groups');
 }finally{await win.happyDOM.close();}
});

test('overflow shrinks to its controls and aligns each row to the right edge',()=>fixture(({$,api})=>{
 api.open();const panel=$('toolbar-overflow-panel'),width=parseFloat(panel.style.width),left=parseFloat(panel.style.left);
 assert.equal(width,180);const frame=$('delete').closest('.toolbar-overflow-clip');assert.equal(parseFloat(frame.style.left)+parseFloat(frame.style.width),left+width-12);
}));
