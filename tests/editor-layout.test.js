/** Structural UI regressions. These do not replace real-browser layout checks. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Window} from 'happy-dom';

test('Shapes starts beside the canvas toolbar, below the application menus', async()=>{
 const win=new Window({settings:{disableCSSFileLoading:true,disableJavaScriptFileLoading:true,disableJavaScriptEvaluation:true}});
 try {
  win.document.write(await readFile(new URL('../index.html',import.meta.url),'utf8'));
  const $=selector=>win.document.querySelector(selector),shell=$('.editor-shell'),palette=$('.palette'),column=$('.canvas-column'),toolbar=$('.actionbar'),viewport=$('#canvas-viewport');
  assert.equal($('.menubar').nextElementSibling,shell,'No full-width toolbar row pushes Shapes down');
  assert.deepEqual([...shell.children],[palette,column],'Shapes and the canvas column remain adjacent');
  assert.equal(column.firstElementChild,toolbar,'The toolbar belongs to the right-hand canvas column');
  assert.equal(viewport.parentElement,column);
  assert.ok(toolbar.compareDocumentPosition(viewport)&win.Node.DOCUMENT_POSITION_FOLLOWING);
  assert.equal($('.palette .panel-title').textContent,'Shapes');
  for(const id of ['shape-search','library-picker','shape-library'])assert.ok(palette.contains($(`#${id}`)));
  for(const id of ['select-tool','connect-tool','straight-line-tool','undo','redo','selection-tools'])assert.ok(toolbar.contains($(`#${id}`)));
  assert.equal(toolbar.closest('.canvas-viewport'),null,'Toolbar actions stay outside the canvas keyboard/gesture scope');
  assert.equal(palette.getAttribute('aria-label'),'Shape library');
  assert.equal(column.getAttribute('aria-label'),'Diagram workspace');
 } finally {await win.happyDOM.close();}
});

test('selection and inline text controls belong to the same primary row', async()=>{
 const win=new Window({settings:{disableCSSFileLoading:true,disableJavaScriptFileLoading:true,disableJavaScriptEvaluation:true}});
 try {
  win.document.write(await readFile(new URL('../index.html',import.meta.url),'utf8'));
  const $=s=>win.document.querySelector(s),bar=$('.actionbar'),row=$('.toolbar-primary');
  for(const selector of ['#select-tool','#text-tool','#selection-tools','#inline-formatting'])assert.ok(row.contains($(selector)),selector);
  assert.equal($('.toolbar-context').parentElement,row);
  assert.equal($('#inline-formatting').closest('.canvas-viewport'),null);
  assert.equal(bar.querySelector('#insert-tools'),null);assert.equal(bar.querySelector('#style-properties'),null);
  assert.ok($('#insert-tools').closest('.menubar'));assert.ok($('#style-commands').closest('.menubar'));
  assert.equal($('#toolbar-scroll-left'),null);assert.equal($('#toolbar-overflow-toggle').getAttribute('aria-controls'),'toolbar-overflow-panel');assert.equal($('#toolbar-overflow-toggle').getAttribute('aria-expanded'),'false');
  for(const selector of ['#appearance-properties','#text-properties','#route-properties','#advanced-properties','#arrange-properties'])assert.ok($(selector+' > summary').getAttribute('aria-label'));
 } finally {await win.happyDOM.close();}
});


test('the application header explains local diagram editing without interrupting the workspace', async()=>{
 const win=new Window({settings:{disableCSSFileLoading:true,disableJavaScriptFileLoading:true,disableJavaScriptEvaluation:true}});
 try {
  win.document.write(await readFile(new URL('../index.html',import.meta.url),'utf8'));
  const $=selector=>win.document.querySelector(selector),header=$('.app-header'),description=$('.app-description');
  assert.ok(description,'The introduction is visible in the initial HTML');
  assert.equal(description.tagName,'P');
  assert.equal(description.parentElement,header,'The introduction stays inside the compact header');
  assert.equal(description.hidden,false);
  assert.equal(description.textContent,'Create and edit flowcharts, mind maps and other diagrams.');
  assert.ok(header.contains($('#document-name')),'The document title remains available');
  assert.ok(header.contains($('#save-status')),'The save status remains available');
  assert.equal(header.nextElementSibling,$('.menubar'));
  assert.equal($('.menubar').nextElementSibling,$('.editor-shell'));
 } finally {await win.happyDOM.close();}
});


test('simplified toolbar keeps object actions after Hand and connector controls before fonts',async()=>{
 const win=new Window({settings:{disableCSSFileLoading:true,disableJavaScriptFileLoading:true,disableJavaScriptEvaluation:true}});
 try{
  win.document.write(await readFile(new URL('../index.html',import.meta.url),'utf8'));
  const $=s=>win.document.querySelector(s),actions=$('.selection-actions-quick');
  assert.equal($('#hand-tool').nextElementSibling,actions);
  assert.deepEqual([...actions.children].map(node=>node.id||node.dataset.command),['arrange-properties','selection-lock','duplicate','delete']);
  for(const id of ['mindmap-properties','specialist-properties','inline-done'])assert.equal($('#'+id),null);
  const order=['line-thickness-properties','line-start-properties','line-end-properties','line-style-properties','route-properties','swap-line-ends','fill-properties','stroke-properties','inline-formatting'];
  for(let i=0;i<order.length-1;i++)assert.equal($('#'+order[i]).nextElementSibling?.id,order[i+1]);
  assert.equal($('#inline-formatting').getAttribute('tabindex'),'-1');
  assert.ok($('#inline-editor').getAttribute('aria-describedby').includes('inline-edit-hint'));
 }finally{await win.happyDOM.close();}
});
