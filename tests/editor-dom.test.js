/** DOM simulation of the actual editor module. This is not browser/visual QA.
 * Happy DOM has no SVG layout, canvas metrics, native dialogs or downloads;
 * the small platform shims below are deterministic and do not replace app logic.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {setImmediate as immediate} from 'node:timers/promises';
import {Window} from 'happy-dom';
import {MemoryStore,createWorkspace,workspace as localWorkspace} from '../src/workspace.js';
import {customLibraries} from '../src/custom-libraries.js';
import {parseGluffy, serializeGluffy, GLUFFY_MIME_TYPE} from '../src/native-file.js';
import {importGliffyDocument,legacyDocumentCopy} from '../src/gliffy.js';
import {createDocument,addShape,addConnector} from '../src/document.js';
import {parseRichText} from '../src/richtext.js';

const completeText=$=>$('inline-editor').dispatchEvent(new ($('inline-editor').ownerDocument.defaultView.KeyboardEvent)('keydown',{key:'Enter',ctrlKey:true,bubbles:true,cancelable:true}));
const source=await readFile(new URL('../index.html',import.meta.url),'utf8');
let sequence=0;
async function settle(){for(let i=0;i<8;i++)await immediate();}
async function simulated(run){
 // Each window is a fresh test profile. Do not retain every fixture's working copy across unrelated cases.
 Object.assign(localWorkspace,createWorkspace());
 const win=new Window({url:'http://localhost/',settings:{disableCSSFileLoading:true,disableJavaScriptFileLoading:true,disableJavaScriptEvaluation:true}}),errors=[],downloads=[],originals=new Map();
 const expose=(name,value)=>{originals.set(name,Object.getOwnPropertyDescriptor(globalThis,name));Object.defineProperty(globalThis,name,{value,writable:true,configurable:true});};
 const matrix={inverse(){return this;},a:1,b:0,c:0,d:1,e:0,f:0};
 class Point{constructor(x=0,y=0){this.x=x;this.y=y;}matrixTransform(m=matrix){return new Point(m.a*this.x+m.c*this.y+m.e,m.b*this.x+m.d*this.y+m.f);}}
 win.HTMLCanvasElement.prototype.getContext=()=>({font:'16px Arial',measureText:text=>({width:String(text).length*8})});
 win.Element.prototype.getBoundingClientRect=()=>({x:0,y:0,left:0,top:0,right:1000,bottom:700,width:1000,height:700,toJSON(){return this;}});
 win.SVGElement.prototype.getScreenCTM=()=>matrix;
 win.SVGElement.prototype.getBBox=function(){return{x:Number(this.getAttribute('x'))||0,y:Number(this.getAttribute('y'))||0,width:Number(this.getAttribute('width'))||100,height:Number(this.getAttribute('height'))||80};};
 const captured=new Set();win.Element.prototype.setPointerCapture=id=>captured.add(id);win.Element.prototype.hasPointerCapture=id=>captured.has(id);win.Element.prototype.releasePointerCapture=id=>captured.delete(id);
 win.HTMLDialogElement.prototype.showModal=function(){this.open=true;};win.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new win.Event('close'));};
 win.HTMLAnchorElement.prototype.click=function(){if(this.download)downloads.push({name:this.download,blob:blobs.get(this.href)});};
 const blobs=new Map(),create=URL.createObjectURL,revoke=URL.revokeObjectURL;
 URL.createObjectURL=blob=>{const url=`blob:http://localhost/${blobs.size}`;blobs.set(url,blob);return url;};URL.revokeObjectURL=url=>blobs.delete(url);
 win.addEventListener('error',event=>{errors.push(event.error??new Error(event.message));event.preventDefault();});
 win.document.write(source);
 for(const [name,value]of Object.entries({window:win,document:win.document,navigator:win.navigator,DOMPoint:Point,XMLSerializer:win.XMLSerializer,ResizeObserver:class{observe(){}disconnect(){}},setTimeout:win.setTimeout.bind(win),clearTimeout:win.clearTimeout.bind(win),confirm:()=>true,prompt:()=>null,requestAnimationFrame:win.requestAnimationFrame.bind(win),cancelAnimationFrame:win.cancelAnimationFrame.bind(win)}))expose(name,value);
 const $=id=>win.document.getElementById(id),q=selector=>win.document.querySelector(selector);
 const event=(node,type,options={})=>{const C=type.startsWith('pointer')?win.PointerEvent:['contextmenu','dblclick'].includes(type)?win.MouseEvent:type.startsWith('key')?win.KeyboardEvent:win.Event;const e=new C(type,{bubbles:true,cancelable:true,button:0,pointerId:1,clientX:100,clientY:100,...options});node.dispatchEvent(e);return e;};
 const key=(node,value,options={})=>event(node,'keydown',{key:value,...options});
 const command=name=>{const button=q(`[data-command="${name}"]`);assert.ok(button,`Command ${name} exists`);button.click();};
 const objects=()=>[...$('diagram-objects').children],selected=()=>objects().filter(o=>o.getAttribute('aria-pressed')==='true');
 const select=(node,options={})=>{node=q(`[data-object-id="${node.dataset.objectId}"]`)??node;event(node,'pointerdown',options);event($('diagram-canvas'),'pointerup',options);};
 const edit=(id,value)=>{const input=$(id);input.value=String(value);event(input,'input');event(input,'change');};
 const save=async()=>{command('save');assert.ok(downloads.length,'Native download created');return parseGluffy(await downloads.at(-1).blob.text());};
 const open=async(doc,name='Fixture.gluffy')=>{const bytes=new TextEncoder().encode(JSON.stringify(doc?.contentType===GLUFFY_MIME_TYPE?{format:'gluffy',version:2,document:doc}:doc));Object.defineProperty($('file-input'),'files',{configurable:true,value:[{name,size:bytes.length,arrayBuffer:async()=>bytes.buffer}]});event($('file-input'),'change');await settle();};
 const add=(shape='process')=>{if(!q(`[data-shape="${shape}"]`)){$('library-category').value='all';event($('library-category'),'change');}q(`[data-shape="${shape}"]`).click();return selected()[0];};
 try{await import(`../src/editor.js?dom-test=${++sequence}`);await settle();await run({win,$,q,event,key,command,objects,selected,select,edit,save,open,add,downloads});assert.deepEqual(errors,[],'No uncaught editor event errors');}
 finally{await win.happyDOM.close();URL.createObjectURL=create;URL.revokeObjectURL=revoke;for(const [name,descriptor]of originals)if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}
}

test('DOM simulation: actual editor starts, binds toolbar controls and generates searchable libraries',()=>simulated(async({$,q,event,command,objects})=>{
 assert.equal(objects().length,0);assert.equal($('object-count').textContent,'0 objects');assert.equal($('library-category').value,'common');assert.equal($('shape-library').querySelectorAll('button[data-shape]').length,15);for(const id of ['undo','redo','select-tool','connect-tool','zoom-in','zoom-out','perform-export','add-layer'])assert.equal(typeof $(id).onclick,'function',id);
 $('shape-search').value='database';event($('shape-search'),'input');assert.ok(q('[data-shape="database"]'));assert.equal(q('[data-shape="door"]'),null);command('help');assert.equal($('compatibility-dialog').open,true);$('close-help').click();assert.equal($('compatibility-dialog').open,false);
}));

test('DOM simulation: documents has one list and no folder or draft/trash navigation',()=>simulated(async({$,q,command})=>{
 const documents=q('[data-command="documents"]');assert.equal(documents.textContent,'Local documents…');assert.equal(documents.closest('details').querySelector('summary').textContent,'File');
 assert.equal(q('[data-command="revisions"]'),null);command('documents');await settle();
 const labels=[...$('document-list').querySelectorAll('button')].map(button=>button.textContent);
 for(const removed of ['Documents','Drafts','Trash','Revisions','Folder','Discard'])assert.ok(!labels.includes(removed),removed);
 assert.equal(q('[aria-label="Filter documents by folder"]'),null);assert.doesNotMatch($('save-status').textContent,/draft/i);
}));

test('DOM simulation: library insertion selects real editable SVG object with resize handles',()=>simulated(async({$,add,objects,selected})=>{
 const node=add();assert.equal(objects().length,1);assert.equal(selected()[0],node);assert.match($('selection-status').textContent,/selected/);assert.equal($('properties-form').hidden,false);assert.equal($('selection-overlay').querySelectorAll('[data-resize]').length,8);assert.ok($('selection-overlay').querySelector('[data-rotate]'));
}));

test('DOM simulation: mouse context menu selects target and duplicate action changes document',()=>simulated(async({$,add,event,objects,save})=>{
 const node=add();event(node,'contextmenu',{clientX:220,clientY:180});assert.equal($('context-menu').hidden,false);const duplicate=[...$('context-menu').children].find(b=>b.textContent==='Duplicate');assert.ok(duplicate);duplicate.click();assert.equal($('context-menu').hidden,true);assert.equal(objects().length,2);assert.equal((await save()).stage.objects.length,2);
}));

test('DOM simulation: application menus dismiss on mouse exit and keep keyboard commands off the canvas',()=>simulated(async({win,$,q,add,event,key,save})=>{
 add(); const before=await save(),menu=q('.menubar details'),summary=menu.querySelector('summary'),button=menu.querySelector('[data-command="save"]');
 event(summary,'pointerdown',{pointerType:'mouse'});menu.open=true;summary.focus();
 event(menu,'pointerleave',{pointerType:'mouse',relatedTarget:$('canvas-viewport')});
 await new Promise(resolve=>win.setTimeout(resolve,220));assert.equal(menu.open,false);assert.equal(win.document.activeElement,summary);
 key(summary,'Enter');menu.open=true;button.focus();key(button,'ArrowRight');key(button,'Delete');
 assert.equal(menu.open,true);assert.deepEqual(await save(),before,'Menu keys must not move or delete the selected shape');
 menu.open=true;button.focus();key(button,'Escape');assert.equal(menu.open,false);assert.equal(win.document.activeElement,summary);
 menu.open=true;button.focus();button.click();assert.equal(menu.open,false);assert.equal(win.document.activeElement,summary);
 menu.open=true;$('zoom-in').click();assert.equal(menu.open,false);
}));

test('DOM simulation: Shift F10 opens menu; arrows/Home/End navigate and Escape restores focus',()=>simulated(async({win,$,add,key})=>{
 const node=add();node.focus();key(node,'F10',{shiftKey:true});const buttons=[...$('context-menu').children];assert.equal($('context-menu').hidden,false);assert.equal(win.document.activeElement,buttons[0]);key(buttons[0],'ArrowDown');assert.equal(win.document.activeElement,buttons[1]);key(buttons[1],'End');assert.equal(win.document.activeElement,buttons.at(-1));key(buttons.at(-1),'Home');assert.equal(win.document.activeElement,buttons[0]);key(buttons[0],'Escape');assert.equal($('context-menu').hidden,true);assert.equal(win.document.activeElement,node);
}));

test('DOM simulation: focused semantic menu button activates after Enter default is emulated',()=>simulated(async({win,$,add,key,objects})=>{
 const node=add();node.focus();key(node,'ContextMenu');while(win.document.activeElement.textContent!=='Duplicate')key(win.document.activeElement,'ArrowDown');const focused=win.document.activeElement;assert.equal(focused.tagName,'BUTTON');const pressed=key(focused,'Enter');
 // Happy DOM does not perform the browser's default Enter-to-button click.
 if(!pressed.defaultPrevented)focused.click();assert.equal(objects().length,2);assert.equal($('context-menu').hidden,true);
}));

test('DOM simulation: background menu offers document actions without destructive object commands',()=>simulated(async({$,event})=>{
 event($('page-background'),'contextmenu');const labels=[...$('context-menu').children].map(b=>b.textContent);assert.ok(labels.includes('Paste here'));assert.ok(labels.includes('Page settings'));assert.ok(!labels.includes('Delete'));$('context-menu').children[4].click();assert.equal($('page-dialog').open,true);
}));

test('DOM simulation: shift multiselect groups and ungroups through delegated toolbar commands',()=>simulated(async({$,add,select,objects,selected,command,save})=>{
 const first=add('process');add('decision');select(first,{shiftKey:true});assert.equal(selected().length,2);command('group');assert.equal(selected().length,1);assert.match($('selection-status').textContent,/Group/);const grouped=await save();assert.equal(grouped.stage.objects.length,1);assert.equal(grouped.stage.objects[0].children.length,2);command('ungroup');assert.equal(objects().length,2);assert.equal(selected().length,2);
}));

test('DOM simulation: numeric inspector moves resizes and rotates selected geometry',()=>simulated(async({add,edit,save})=>{
 add();edit('shape-x',123.25);edit('shape-y',234.5);edit('shape-width',240);edit('shape-height',130);edit('shape-rotation',37);const raw=(await save()).stage.objects[0];assert.ok(Math.abs(raw.x-123.25)<1e-8);assert.ok(Math.abs(raw.y-234.5)<1e-8);assert.ok(Math.abs(raw.width-240)<1e-8);assert.ok(Math.abs(raw.height-130)<1e-8);assert.equal(raw.rotation,37);
}));

test('DOM simulation: group numeric resize and rotate update descendants without flattening hierarchy',()=>simulated(async({add,select,command,edit,save})=>{
 const first=add();add('decision');select(first,{shiftKey:true});command('group');edit('shape-width',320);edit('shape-height',180);edit('shape-rotation',90);const group=(await save()).stage.objects[0];assert.equal(group.rotation,90);assert.equal(group.width,320);assert.equal(group.height,180);assert.equal(group.children.length,2);assert.equal(group.graphic,null);
}));

test('DOM simulation: focus/blur and unchanged change events preserve imported colours precision and unknown fields',()=>simulated(async({$,event,open,select,objects,save})=>{
 const fixture=createDocument(),id=addShape(fixture,'rect',{x:12.3456789,y:98.7654321,width:172.1234567,height:92.7654321,text:'Imported'}),raw=fixture.stage.objects.find(o=>o.id===id);raw.graphic.Shape.fillColor='red';raw.graphic.Shape.strokeColor='rgb(1, 2, 3)';raw.future={keep:['opaque']};await open(fixture,'Precision.gluffy');select(objects()[0]);for(const name of ['shape-x','shape-y','shape-width','shape-height','shape-fill','shape-stroke']){const input=$(name);input.focus();event(input,'blur');event(input,'change');}const output=await save();assert.deepEqual(output,fixture);
}));

test('DOM simulation: inspector changes only requested field while preserving imported style and precision',()=>simulated(async({open,select,objects,edit,save})=>{
 const fixture=createDocument(),id=addShape(fixture,'rect',{x:12.3456789,y:23.456789,width:172.1234567,height:92.7654321,text:'Original'}),before=fixture.stage.objects.find(o=>o.id===id);before.graphic.Shape.fillColor='red';before.graphic.Shape.strokeColor='rgb(1, 2, 3)';before.future={keep:true};await open(fixture);select(objects()[0]);edit('shape-text','Edited');const output=(await save()).stage.objects[0];assert.equal(output.x,before.x);assert.equal(output.width,before.width);assert.equal(output.graphic.Shape.fillColor,'red');assert.equal(output.graphic.Shape.strokeColor,'rgb(1, 2, 3)');assert.deepEqual(output.future,{keep:true});assert.match(output.children[0].graphic.Text.html,/Edited/);
}));

test('DOM simulation: undo and redo restore inserted and deleted objects through real command handlers',()=>simulated(async({add,command,objects,$,select})=>{
 add();assert.equal($('undo').disabled,false);command('duplicate');assert.equal(objects().length,2);command('undo');assert.equal(objects().length,1);command('redo');assert.equal(objects().length,2);select(objects()[1]);command('delete');assert.equal(objects().length,1);command('undo');assert.equal(objects().length,2);
}));

for(const activation of ['Enter',' '])test(`DOM simulation: ${activation===' '?'Space':activation} selects a focused unselected shape and arrow keys move it`,()=>simulated(async({win,$,open,objects,selected,key,save})=>{
 const fixture=createDocument();addShape(fixture,'rect',{x:100,y:100,text:'Keyboard target'});await open(fixture);
 const node=objects()[0];assert.equal(node.getAttribute('tabindex'),'0');assert.equal(node.getAttribute('aria-pressed'),'false');node.focus();
 assert.equal(key(node,activation).defaultPrevented,true);assert.equal(node.getAttribute('aria-pressed'),'true');assert.equal(selected()[0],node);assert.equal(win.document.activeElement,node);assert.equal($('inline-editor').hidden,true);assert.equal($('canvas-viewport').style.cursor,'');
 key(node,'ArrowRight');assert.equal((await save()).stage.objects[0].x,101);assert.equal(win.document.activeElement,objects()[0]);key(objects()[0],'ArrowDown',{shiftKey:true});assert.equal((await save()).stage.objects[0].y,110);
}));

for(const activation of ['Enter',' '])test(`DOM simulation: ${activation===' '?'Space':activation} activates the focused shape rather than the previous selection`,()=>simulated(async({win,$,add,objects,selected,key})=>{
 const first=add();add('decision');const focused=objects().find(node=>node.dataset.objectId===first.dataset.objectId);focused.focus();
 key(focused,activation);assert.deepEqual(selected(),[focused]);assert.equal(win.document.activeElement,focused);assert.equal($('inline-editor').hidden,true);
}));

test('DOM simulation: Shift Space toggles focused selection once and plain Space does not start panning',()=>simulated(async({$,add,objects,selected,key,event,save})=>{
 const first=add();add('decision');const focused=objects().find(node=>node.dataset.objectId===first.dataset.objectId);focused.focus();
 key(focused,' ',{shiftKey:true});assert.equal(selected().length,2);key(focused,' ',{shiftKey:true,repeat:true});assert.equal(selected().length,2);key(focused,' ',{shiftKey:true});assert.equal(selected().length,1);key(focused,' ');assert.deepEqual(selected(),[focused]);
 const before=await save(),view=$('diagram-canvas').getAttribute('viewBox');event($('diagram-canvas'),'pointerdown');event($('diagram-canvas'),'pointermove',{clientX:150,clientY:150});event($('diagram-canvas'),'pointerup',{clientX:150,clientY:150});assert.equal($('diagram-canvas').getAttribute('viewBox'),view);assert.deepEqual(await save(),before);
 key($('canvas-viewport'),' ');assert.equal($('canvas-viewport').style.cursor,'grab');event($('canvas-viewport'),'keyup',{key:' '});assert.equal($('canvas-viewport').style.cursor,'');
}));

test('DOM simulation: selected focused shape retains Enter-to-edit without editing on key repeat',()=>simulated(async({$,open,objects,key})=>{
 const fixture=createDocument();addShape(fixture,'rect',{text:'Edit me'});await open(fixture);const node=objects()[0];node.focus();key(node,'Enter');key(node,'Enter',{repeat:true});assert.equal($('inline-editor').hidden,true);key(node,'Enter');assert.equal($('inline-editor').hidden,false);assert.match($('inline-editor').textContent,/Edit me/);key($('inline-editor'),'Escape');assert.equal($('inline-editor').hidden,true);
}));

test('DOM simulation: keyboard activation respects group selection and locked objects',()=>simulated(async({$,add,select,command,objects,selected,key,save})=>{
 const first=add();add('decision');select(first,{shiftKey:true});command('group');const group=selected()[0];const child=objects().find(node=>node.dataset.groupId===group.dataset.objectId);command('lock');const before=await save();const focused=objects().find(node=>node.dataset.objectId===child.dataset.objectId);focused.focus();key(focused,' ');assert.deepEqual(selected().map(node=>node.dataset.objectId),[group.dataset.objectId]);assert.match($('selection-status').textContent,/read-only/);key(focused,'ArrowRight');assert.deepEqual(await save(),before);
}));

test('DOM simulation: keyboard activation chooses source and destination in connector mode',()=>simulated(async({$,open,objects,key,save})=>{
 const fixture=createDocument(),a=addShape(fixture,'rect',{x:100,y:100,text:'A'}),b=addShape(fixture,'rect',{x:500,y:100,text:'B'});await open(fixture);$('connect-tool').click();objects()[0].focus();key(objects()[0],'Enter');assert.equal($('connect-tool').getAttribute('aria-pressed'),'true');objects()[1].focus();key(objects()[1],' ');const saved=await save(),line=saved.stage.objects.find(o=>o.graphic?.type==='Line');assert.ok(line);assert.equal(line.constraints.startConstraint.StartPositionConstraint.nodeId,a);assert.equal(line.constraints.endConstraint.EndPositionConstraint.nodeId,b);assert.equal($('connect-tool').getAttribute('aria-pressed'),'false');
}));

test('DOM simulation: keyboard nudge and duplicate shortcuts mutate selected document',()=>simulated(async({add,key,save,objects})=>{
 const node=add(),before=(await save()).stage.objects[0];node.focus();key(node,'ArrowRight',{shiftKey:true});const moved=(await save()).stage.objects[0];assert.equal(moved.x,before.x+10);key(objects()[0],'d',{ctrlKey:true});assert.equal(objects().length,2);
}));

test('DOM simulation: selected shape lock disables destructive menu actions and unlock restores editor',()=>simulated(async({$,add,command,event,objects})=>{
 add();command('lock');assert.match($('selection-status').textContent,/read-only/);event(objects()[0],'contextmenu');const buttons=[...$('context-menu').children];assert.ok(!buttons.some(b=>b.textContent==='Delete'||b.textContent==='Cut'));const unlock=buttons.find(b=>b.textContent==='Unlock object');assert.ok(unlock);unlock.click();assert.equal($('properties-form').hidden,false);assert.equal(objects()[0].getAttribute('data-readonly'),'false');
}));

test('DOM simulation: renamed document download uses new name and native payload',()=>simulated(async({$,event,add,save,downloads})=>{
 add();$('document-name').value='Renamed / diagram';event($('document-name'),'change');assert.match(document.title,/Renamed \/ diagram/);const doc=await save();assert.equal(downloads.at(-1).name,'Renamed _ diagram.gluffy');assert.equal(doc.stage.objects.length,1);
}));

test('DOM simulation: local library row details hold revisions and restore the chosen document',()=>simulated(async({$,add,event,command,objects})=>{
 add();$('document-name').value=`DOM library ${sequence}`;event($('document-name'),'change');command('save-local');await settle();
 assert.match($('save-status').textContent,/Revision saved in this browser|Session only/);
 add();command('save-local');await settle();command('documents');await settle();
 const row=[...$('document-list').querySelectorAll('.document-row')].find(e=>e.textContent.includes(`DOM library ${sequence}`));assert.ok(row);
 const details=row.querySelector('details');details.open=true;event(details,'toggle');await settle();
 assert.equal(row.querySelectorAll('.document-revision').length,2);
 const restore=[...row.querySelectorAll('button')].find(b=>b.textContent==='Restore');restore.click();await settle();assert.equal(objects().length,1);
 const refreshed=[...$('document-list').querySelectorAll('.document-row')].find(e=>e.textContent.includes(`DOM library ${sequence}`));
 assert.equal(refreshed.querySelector('details').open,true);assert.equal(refreshed.querySelectorAll('.document-revision').length,3);
 assert.match(refreshed.textContent,/Current saved version/);
 command('new');await settle();assert.equal($('documents-dialog').open,false);assert.equal(objects().length,0);
 command('documents');await settle();const reopened=[...$('document-list').querySelectorAll('.document-row')].find(e=>e.textContent.includes(`DOM library ${sequence}`));
 [...reopened.querySelectorAll('button')].find(b=>b.textContent==='Open').click();await settle();assert.equal(objects().length,1);
}));

test('DOM simulation: imported active markup is preserved raw while rendered labels remain inert',()=>simulated(async({$,open,select,objects,save})=>{
 const fixture=createDocument();addShape(fixture,'rect',{text:'safe'});fixture.stage.objects[0].children[0].graphic.Text.html='<p><script>globalThis.injected=true</script><span onclick="bad()">Safe &amp; sound</span><img src="https://invalid.example/x" onerror="bad()"></p>';await open(fixture);assert.equal($('diagram-objects').querySelector('script,img,foreignObject'),null);assert.match($('diagram-objects').textContent,/Safe & sound/);assert.equal(globalThis.injected,undefined);select(objects()[0]);assert.deepEqual(await save(),fixture);
}));

test('DOM simulation: connector tool joins selected shapes and line context menu adds a bend',()=>simulated(async({$,add,edit,select,objects,event,save})=>{
 const first=add();edit('shape-x',100);const second=add('decision');edit('shape-x',500);$('straight-line-tool').click();select(first);select(second);assert.equal(objects().length,3);assert.equal($('connect-tool').getAttribute('aria-pressed'),'false');const line=objects().find(o=>o.getAttribute('aria-label').startsWith('line:'));assert.ok(line);event(line,'contextmenu',{clientX:350,clientY:200});const bend=[...$('context-menu').children].find(b=>b.textContent==='Add bend point');assert.ok(bend);bend.click();const saved=await save(),connector=saved.stage.objects.find(o=>o.graphic?.type==='Line');assert.equal(connector.graphic.Line.controlPath.length,3);assert.ok(connector.constraints.startConstraint);assert.ok(connector.constraints.endConstraint);
}));

function roundedConnectorFixture(){
 const doc=createDocument(),a=addShape(doc,'rect',{x:100,y:100,text:'Source'}),b=addShape(doc,'rect',{x:500,y:300,text:'Target'}),id=addConnector(doc,a,b),line=doc.stage.objects.find(o=>o.id===id);
 line.graphic.Line.ortho=true;line.graphic.Line.interpolationType='orthogonal';line.graphic.Line.cornerRadius=12;line.graphic.Line.controlPath=[[0,0],[150,0],[150,200],[340,200]];line.vendor={preserved:true};
 return {doc,id};
}

test('DOM simulation: native connector radius edits preserve bends and support undo redo',()=>simulated(async({$,open,select,q,event,edit,save,command})=>{
 const {doc,id}=roundedConnectorFixture(),line=()=>q(`[data-object-id="${id}"]`),path=()=>line().querySelector('path').getAttribute('d');
 await open(doc);select(line());assert.equal($('line-corner-radius').value,'12');assert.equal($('line-corner-radius').disabled,false);assert.equal($('shape-corner').closest('label').hidden,true);assert.match(path(),/ A 12 12 /);
 event($('line-corner-radius'),'blur');event($('line-corner-radius'),'change');assert.deepEqual(await save(),doc);assert.equal($('undo').disabled,true);
 edit('line-corner-radius',20);const expected=structuredClone(doc);expected.stage.objects.find(o=>o.id===id).graphic.Line.cornerRadius=20;assert.deepEqual(await save(),expected);assert.match(path(),/ A 20 20 /);
 command('undo');select(line());assert.equal($('line-corner-radius').value,'12');assert.match(path(),/ A 12 12 /);assert.deepEqual(await save(),doc);assert.equal($('undo').disabled,true);
 command('redo');select(line());assert.equal($('line-corner-radius').value,'20');assert.deepEqual(await save(),expected);
 edit('line-corner-radius',1001);assert.match($('toast').textContent,/corner radius/);assert.deepEqual(await save(),expected);
}));

test('DOM simulation: connector radius availability follows the selected route and restores rounded geometry',()=>simulated(async({$,open,select,q,edit,save})=>{
 const {doc,id}=roundedConnectorFixture(),line=()=>q(`[data-object-id="${id}"]`);await open(doc);select(line());
 edit('line-route','straight');assert.equal($('line-corner-radius').disabled,true);assert.equal($('line-corner-radius').value,'12');assert.doesNotMatch(line().querySelector('path').getAttribute('d'),/ A /);
 edit('line-route','rounded');assert.equal($('line-corner-radius').disabled,false);assert.match(line().querySelector('path').getAttribute('d'),/ A 12 12 /);assert.equal((await save()).stage.objects.find(o=>o.id===id).graphic.Line.cornerRadius,12);
 select(q(`[data-object-id="${doc.stage.objects[0].id}"]`));assert.equal($('connector-properties').hidden,true);assert.equal($('shape-corner').closest('label').hidden,false);
}));

test('DOM simulation: rounded connector canvas hit path and SVG export share safe geometry',()=>simulated(async({$,open,select,q,command,downloads,save})=>{
 const {doc,id}=roundedConnectorFixture();await open(doc);const line=q(`[data-object-id="${id}"]`);select(line);const paths=[...line.querySelectorAll('path')],geometry=paths[0].getAttribute('d');assert.match(geometry,/ A 12 12 /);assert.equal(paths[1].getAttribute('d'),geometry);
 command('export');$('export-format').value='svg';$('export-area').value='selection';$('perform-export').click();await settle();const markup=await downloads.at(-1).blob.text();assert.ok(markup.includes(`d="${geometry}"`));assert.ok(!markup.includes('<script'));assert.deepEqual(await save(),doc);
}));

test('DOM simulation: independent rotated resize preserves rounded attached connectors through history',()=>simulated(async({$,open,select,q,edit,save,command})=>{
 const {doc,id}=roundedConnectorFixture(),shape=doc.stage.objects[0];shape.rotation=37;await open(doc);select(q(`[data-object-id="${shape.id}"]`));edit('shape-height',shape.height+80);
 const resized=await save(),target=resized.stage.objects.find(o=>o.id===shape.id);assert.equal(target.width,shape.width);assert.equal(target.height,shape.height+80);assert.equal(target.x,shape.x);assert.equal(target.y,shape.y);assert.equal(target.rotation,37);
 const line=resized.stage.objects.find(o=>o.id===id);assert.equal(line.graphic.Line.cornerRadius,12);assert.deepEqual(line.vendor,{preserved:true});select(q(`[data-object-id="${id}"]`));assert.equal($('line-corner-radius').value,'12');assert.match(q(`[data-object-id="${id}"] path`).getAttribute('d'),/ A /);
 command('undo');assert.deepEqual(await save(),doc);command('redo');assert.deepEqual(await save(),resized);
}));

test('DOM simulation: pointer resize handle commits a reversible geometry change',()=>simulated(async({$,add,event,save,command})=>{
 add();const before=(await save()).stage.objects[0],handle=$('selection-overlay').querySelector('[data-resize="se"]');event(handle,'pointerdown',{clientX:100,clientY:100});event($('diagram-canvas'),'pointermove',{clientX:160,clientY:140});event($('diagram-canvas'),'pointerup',{clientX:160,clientY:140});const after=(await save()).stage.objects[0];assert.ok(Math.abs(after.width-before.width-60)<1e-8);assert.ok(Math.abs(after.height-before.height-40)<1e-8);command('undo');const undo=(await save()).stage.objects[0];assert.equal(undo.width,before.width);assert.equal(undo.height,before.height);
}));

test('DOM simulation: on-canvas rich text edit commits safely while Escape cancels edits',()=>simulated(async({$,add,event,key,save,objects})=>{
 add();event(objects()[0],'dblclick');assert.equal($('inline-editor').hidden,false);$('inline-editor').innerHTML='<p><strong>Updated</strong> label</p><script>bad()</script>';completeText($);const saved=await save();assert.match(saved.stage.objects[0].children[0].graphic.Text.html,/Updated/);assert.ok(!saved.stage.objects[0].children[0].graphic.Text.html.includes('script'));event(objects()[0],'dblclick');$('inline-editor').innerHTML='<p>Cancelled</p>';key($('inline-editor'),'Escape');assert.deepEqual(await save(),saved);
}));

test('DOM simulation: invalid file import leaves the current document intact and explains failure',()=>simulated(async({$,add,event,save})=>{
 add();const before=await save(),bytes=new TextEncoder().encode('{invalid');Object.defineProperty($('file-input'),'files',{configurable:true,value:[{name:'Broken.gluffy',size:bytes.length,arrayBuffer:async()=>bytes.buffer}]});event($('file-input'),'change');await settle();assert.match($('toast').textContent,/Could not read|JSON/i);assert.deepEqual(await save(),before);
}));

test('DOM simulation: SVG selection export downloads standalone inert markup without modifying document',()=>simulated(async({$,add,command,save,downloads})=>{
 add();const before=await save();command('export');$('export-format').value='svg';$('export-area').value='selection';$('perform-export').click();await settle();assert.match(downloads.at(-1).name,/\.svg$/);const markup=await downloads.at(-1).blob.text();assert.match(markup,/<svg/);assert.ok(!markup.includes('data-object-id'));assert.ok(!markup.includes('<script'));assert.deepEqual(await save(),before);
}));

test('DOM simulation: activating Copy from context menu returns focus to its shape',()=>simulated(async({win,$,add,event})=>{
 const node=add();node.focus();event(node,'contextmenu');const copy=[...$('context-menu').children].find(button=>button.textContent==='Copy');assert.ok(copy);copy.click();await settle();assert.equal($('context-menu').hidden,true);assert.equal(win.document.activeElement,node);assert.ok(!win.document.activeElement.closest('#context-menu'));
}));

test('DOM simulation: theme selection updates only selected objects and undo restores their raw styles',()=>simulated(async({$,add,select,command,save})=>{
 const first=add('process');add('decision');select(first);const before=await save();$('theme-preset').value='blueprint';command('theme-selection');const after=await save();assert.notDeepEqual(after.stage.objects[0].graphic,before.stage.objects[0].graphic);assert.deepEqual(after.stage.objects[1],before.stage.objects[1]);command('undo');assert.deepEqual(await save(),before);
}));

test('DOM simulation: theme all includes hidden supported shapes while preserving locked and unknown objects',()=>simulated(async({$,open,command,save})=>{
 const fixture=createDocument(),first=addShape(fixture,'rect',{text:'Hidden'}),second=addShape(fixture,'rect',{text:'Locked'});fixture.stage.objects.find(object=>object.id===first).hidden=true;fixture.stage.objects.find(object=>object.id===second).lockShape=true;fixture.stage.objects.push({id:900,uid:'future.private-stencil',x:600,y:100,width:100,height:100,graphic:{type:'Future',Future:{opaque:true}}});await open(fixture);$('theme-preset').value='warm';command('theme-all');const after=await save();assert.notDeepEqual(after.stage.objects[0].graphic,fixture.stage.objects[0].graphic);assert.deepEqual(after.stage.objects[1],fixture.stage.objects[1]);assert.deepEqual(after.stage.objects[2],fixture.stage.objects[2]);
}));

test('DOM simulation: startup status makes no false download claim',()=>simulated(async({$})=>{
 assert.ok(!/Download requested|File saved/i.test($('save-status').textContent));
}));

test('DOM simulation: structurally invalid layer settings leave the current diagram intact',()=>simulated(async({$,add,save,open})=>{
 add();const before=await save(),invalid=createDocument();invalid.stage.layers={unsupported:true};await open(invalid);assert.match($('toast').textContent,/layer/i);assert.deepEqual(await save(),before);
}));

test('DOM simulation: unexpected candidate rendering failure rolls back the full open operation',()=>simulated(async({win,add,save,open})=>{
 add();const before=await save(),candidate=createDocument();addShape(candidate,'rect',{text:'Candidate image'});candidate.stage.objects[0].graphic={type:'Image',Image:{url:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='}};
 const create=win.document.createElementNS.bind(win.document);let failed=false;win.document.createElementNS=(namespace,name,...rest)=>{if(name==='image'&&!failed){failed=true;throw new Error('Synthetic image renderer failure');}return create(namespace,name,...rest);};
 await open(candidate);assert.equal(failed,true);assert.deepEqual(await save(),before);
}));





test('DOM simulation: delayed local save never marks later edits as saved',()=>simulated(async({$,add,event,command,edit})=>{
 add();$('document-name').value='Delayed edit '+sequence;event($('document-name'),'change');const name=$('document-name').value,original=MemoryStore.prototype.batch;let release;
 MemoryStore.prototype.batch=async function(changes){if(!release&&changes.some(change=>change.table==='documents'))await new Promise(resolve=>release=resolve);return original.call(this,changes);};
 try{command('save-local');await settle();assert.equal(typeof release,'function');edit('shape-text','Edited during save');release();await settle();
 assert.ok(!/Revision saved in this browser|Session only/.test($('save-status').textContent));
 const item=(await localWorkspace.listDocuments()).find(record=>record.name===name),record=await localWorkspace.loadDocument(item.id);assert.ok(!JSON.stringify(record.doc).includes('Edited during save'));
 }finally{release?.();MemoryStore.prototype.batch=original;}
}));

test('DOM simulation: New waits for pending local preservation and is not marked saved',()=>simulated(async({$,add,command,save,objects})=>{
 add();await save();const original=MemoryStore.prototype.batch;let release;
 MemoryStore.prototype.batch=async function(changes){if(!release&&changes.some(change=>change.table==='documents'))await new Promise(resolve=>release=resolve);return original.call(this,changes);};
 try{command('save-local');await settle();assert.equal(typeof release,'function');command('new');await settle();assert.equal(objects().length,1);release();await settle();assert.equal(objects().length,0);assert.ok(!/Revision saved in this browser|Session only/.test($('save-status').textContent));}finally{release?.();MemoryStore.prototype.batch=original;}
}));

test('DOM simulation: native File buttons retain Enter and Space defaults with a selection',()=>simulated(async({$,add,key})=>{
 add();$('documents').closest('details').open=true;$('documents').focus();for(const value of ['Enter',' '])assert.equal(key($('documents'),value).defaultPrevented,false);
 assert.equal($('inline-editor').hidden,true);$('documents').click();await settle();assert.equal($('documents-dialog').open,true);
}));



test('DOM simulation: clicking an attached endpoint without movement preserves its imported port',()=>simulated(async({win,$,open,objects,select,event,save})=>{
 const fixture=createDocument(),a=addShape(fixture,'rect',{x:100,y:100,text:'A'}),b=addShape(fixture,'rect',{x:500,y:100,text:'B'}),id=addConnector(fixture,a,b),line=fixture.stage.objects.find(o=>o.id===id);
 line.constraints.startConstraint.StartPositionConstraint.px=.23;line.constraints.startConstraint.StartPositionConstraint.py=.37;
 await open(fixture);select(objects().find(node=>node.dataset.objectId===String(id)));const before=await save();win.document.elementsFromPoint=()=>[objects().find(node=>node.dataset.objectId===String(a))];
 const handle=$('selection-overlay').querySelector('[data-line-point="0"]');assert.ok(handle);event(handle,'pointerdown',{clientX:125,clientY:125});event($('diagram-canvas'),'pointermove',{clientX:125,clientY:125});event($('diagram-canvas'),'pointerup',{clientX:125,clientY:125});assert.deepEqual(await save(),before);
}));

test('DOM simulation: selection export includes outside label bounds and excludes unrelated objects',()=>simulated(async({win,$,add,select,objects,command,downloads})=>{
 const first=add();add('decision');select(first);const chosen=objects().find(node=>node.dataset.objectId===first.dataset.objectId);
 chosen.getBBox=()=>({x:-100,y:-300,width:400,height:600});for(const node of objects())if(node!==chosen)node.getBBox=()=>({x:10000,y:10000,width:1000,height:1000});
 command('export');$('export-format').value='svg';$('export-area').value='selection';$('perform-export').click();await settle();
 const markup=await downloads.at(-1).blob.text(),svgDoc=new win.DOMParser().parseFromString(markup,'image/svg+xml'),bounds=svgDoc.documentElement.getAttribute('viewBox').split(/\s+/).map(Number);
 assert.ok(bounds[0]<=-124&&bounds[1]<=-324);assert.ok(bounds[2]>=448&&bounds[3]>=648);assert.ok(bounds[2]<2000&&bounds[3]<2000);
}));

test('DOM simulation: save shortcut commits an edited inspector field before downloading',()=>simulated(async({$,add,event,key,downloads})=>{
 add();const input=$('shape-text');input.focus();input.value='Inspector keyboard save';event(input,'input');assert.equal(key(input,'s',{ctrlKey:true}).defaultPrevented,true);assert.ok(downloads.length);assert.ok((await downloads.at(-1).blob.text()).includes('Inspector keyboard save'));
}));

test('DOM simulation: save shortcut commits inline rich text before downloading',()=>simulated(async({$,add,event,key,objects,downloads})=>{
 add();event(objects()[0],'dblclick');$('inline-editor').innerHTML='<p><strong>Inline keyboard save</strong></p>';assert.equal(key($('inline-editor'),'s',{ctrlKey:true}).defaultPrevented,true);assert.equal($('inline-editor').hidden,true);assert.ok(downloads.length);assert.ok((await downloads.at(-1).blob.text()).includes('Inline keyboard save'));
}));




if(process.env.GLUFFY_PRIVATE_FIXTURES) test('DOM simulation: supplied private exports open and download without any native JSON change',()=>simulated(async({$,open,save})=>{
 const directory=process.env.GLUFFY_PRIVATE_FIXTURES,files=(await readdir(directory)).filter(name=>name.toLowerCase().endsWith('.gliffy')).sort();assert.ok(files.length>0,'Private export directory contains Gliffy files');
 for(const [index,file]of files.entries()){
  const fixture=JSON.parse(await readFile(join(directory,file),'utf8'));await open(fixture,`Private sample ${index+1}.gliffy`);const output=await save();assert.ok(isDeepStrictEqual(output,importGliffyDocument(fixture)),`Private sample ${index+1}: the editor changed native JSON on an untouched save (private values omitted)`);assert.equal($('diagram-objects').querySelector('script,foreignObject'),null);for(const image of $('diagram-objects').querySelectorAll('image'))assert.match(image.getAttribute('href'),/^data:image\//);console.log(`Private sample ${index+1}: editor import/download structurally equal; ${$('diagram-objects').children.length} projected objects.`);
 }
}));


for(const rotation of [37,90,180])test(`DOM simulation: rotated ${rotation} degree inspector resize respects unlocked dimensions and position`,()=>simulated(async({open,select,objects,edit,save,command})=>{
 const fixture=createDocument(),id=addShape(fixture,'rect',{x:100,y:200,width:173.4582,height:100,text:'Rotated'});fixture.stage.objects[0].rotation=rotation;
 await open(fixture);select(objects()[0]);edit('shape-height',200);let after=(await save()).stage.objects[0];assert.equal(after.width,173.4582);assert.equal(after.height,200);assert.equal(after.x,100);assert.equal(after.y,200);assert.equal(after.rotation,rotation);
 edit('shape-width',240);after=(await save()).stage.objects[0];assert.equal(after.width,240);assert.equal(after.height,200);assert.equal(after.x,100);assert.equal(after.y,200);
 command('undo');after=(await save()).stage.objects[0];assert.equal(after.width,173.4582);assert.equal(after.height,200);command('redo');assert.equal((await save()).stage.objects[0].width,240);
}));

test('DOM simulation: rotated inspector still honors explicit aspect lock',()=>simulated(async({open,select,objects,edit,save})=>{
 const fixture=createDocument();addShape(fixture,'rect',{x:100,y:200,width:173.4582,height:100});fixture.stage.objects[0].rotation=90;fixture.stage.objects[0].lockAspectRatio=true;
 await open(fixture);select(objects()[0]);edit('shape-height',200);const after=(await save()).stage.objects[0];assert.equal(after.width,346.9164);assert.equal(after.height,200);assert.equal(after.x,100);assert.equal(after.y,200);
}));

for(const rotation of [37,90])test(`DOM simulation: rotated ${rotation} degree corner follows pointer, preserves anchor, and undoes as one edit`,()=>simulated(async({$,open,select,objects,event,save,command})=>{
 const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} ≈ ${b}`),fixture=createDocument();addShape(fixture,'rect',{x:120,y:80,width:160,height:100});fixture.stage.objects[0].rotation=rotation;const angle=rotation*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
 for(const corner of ['nw','se']){
  await open(fixture);select(objects()[0]);const h=$('selection-overlay').querySelector(`[data-resize="${corner}"]`),hx=Number(h.getAttribute('x'))+Number(h.getAttribute('width'))/2,hy=Number(h.getAttribute('y'))+Number(h.getAttribute('height'))/2,sign=corner==='se'?1:-1;
  near(hx,200+sign*(80*c-50*s));near(hy,130+sign*(80*s+50*c));
  const dx=sign*(60*c-25*s),dy=sign*(60*s+25*c);event(h,'pointerdown',{clientX:hx,clientY:hy});event($('diagram-canvas'),'pointermove',{clientX:hx+dx/2,clientY:hy+dy/2});event($('diagram-canvas'),'pointermove',{clientX:hx+dx,clientY:hy+dy});event($('diagram-canvas'),'pointerup',{clientX:hx+dx,clientY:hy+dy});
  const after=(await save()).stage.objects[0];near(after.width,220);near(after.height,125);near(after.rotation,rotation);
  const next=$('selection-overlay').querySelector(`[data-resize="${corner}"]`);near(Number(next.getAttribute('x'))+Number(next.getAttribute('width'))/2,hx+dx);near(Number(next.getAttribute('y'))+Number(next.getAttribute('height'))/2,hy+dy);
  const anchorX=after.x+after.width/2-sign*(after.width/2*c-after.height/2*s),anchorY=after.y+after.height/2-sign*(after.width/2*s+after.height/2*c);near(anchorX,200-sign*(80*c-50*s));near(anchorY,130-sign*(80*s+50*c));
  command('undo');assert.deepEqual(await save(),fixture);command('redo');assert.deepEqual((await save()).stage.objects[0],after);
 }
}));

test('DOM simulation: rotated edge changes one dimension and interrupted resize restores source',()=>simulated(async({$,open,select,objects,event,key,save})=>{
 const fixture=createDocument();addShape(fixture,'rect',{x:120,y:80,width:160,height:100});fixture.stage.objects[0].rotation=90;
 for(const cancellation of ['pointercancel','Escape']){
  await open(fixture);select(objects()[0]);const handle=$('selection-overlay').querySelector('[data-resize="e"]');event(handle,'pointerdown',{clientX:200,clientY:210});event($('diagram-canvas'),'pointermove',{clientX:200,clientY:270});const after=(await save()).stage.objects[0];assert.equal(after.width,220);assert.equal(after.height,100);
  if(cancellation==='Escape')key($('diagram-canvas'),'Escape');else event($('diagram-canvas'),cancellation);assert.deepEqual(await save(),fixture);
 }
}));

async function addCustomLibraryUI({ $, event }, { name = 'Local artwork', assetName = 'Wide icon.svg' } = {}) {
 $('manage-custom-libraries').click(); await settle(); $('new-custom-library').click();
 $('custom-library-name').value = name; event($('custom-library-name'), 'input');
 const source = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 160"><rect width="320" height="160" fill="#12ab34"/></svg>', bytes = new TextEncoder().encode(source);
 Object.defineProperty($('custom-assets-input'), 'files', { configurable: true, value: [{ name: assetName, size: bytes.length, arrayBuffer: async () => bytes.buffer }] });
 event($('custom-assets-input'), 'change'); await settle();
 assert.equal($('custom-library-assets').querySelectorAll('.custom-asset-row').length, 1);
 $('save-custom-library').click(); await settle();
 const id = $('library-category').value.slice('custom:'.length);
 $('close-custom-libraries').click(); return id;
}

test('DOM simulation: custom library creates a safe aspect-preserving reusable palette with history', () => simulated(async helpers => {
 const { $, event, q, objects, save, command } = helpers;
 const id = await addCustomLibraryUI(helpers);
 assert.equal($('custom-libraries-dialog').open, false);
 assert.ok(q(`[data-custom-library="${id}"]`));
 const asset = $('shape-library').querySelector('[data-custom-asset]'); assert.ok(asset);
 assert.equal(asset.querySelector('img').getAttribute('src').startsWith('data:image/svg+xml;base64,'), true);
 asset.click(); assert.equal(objects().length, 1); const inserted = await save();
 assert.equal(inserted.stage.objects[0].width, 240); assert.equal(inserted.stage.objects[0].height, 120);
 assert.equal(inserted.stage.objects[0].graphic.type, 'Svg'); assert.ok(inserted.embeddedResources.resources[0].data.includes('#12ab34'));
 command('undo'); assert.equal(objects().length, 0); command('redo'); assert.deepEqual(await save(), inserted);
 $('shape-search').value = 'local artwork'; event($('shape-search'), 'input'); assert.ok($('shape-library').querySelector('[data-custom-asset]'));
 $('shape-search').value = 'no such asset'; event($('shape-search'), 'input'); assert.equal($('shape-library').querySelector('[data-custom-asset]'), null);
}));

test('DOM simulation: custom library edit export trash restore and import leave diagram copies independent', () => simulated(async helpers => {
 const { $, event, q, save, downloads } = helpers;
 const id = await addCustomLibraryUI(helpers, { name: 'Independent custom library' });
 $('shape-library').querySelector('[data-custom-asset]').click(); const before = await save();
 $('manage-custom-libraries').click(); await settle();
 const row = () => q(`[data-library-id="${id}"]`), action = label => [...row().querySelectorAll('button')].find(node => node.textContent === label);
 action('Export').click(); await settle(); const backup = downloads.at(-1); assert.match(backup.name, /\.gluffy-library\.json$/);
 const exported = JSON.parse(await backup.blob.text()); assert.equal(exported.format, 'gluffy-library');
 action('Edit').click(); const name = $('custom-library-assets').querySelector('input[type=text]'); name.value = 'Updated label'; event(name, 'input');
 $('save-custom-library').click(); await settle(); action('Trash').click(); await settle();
 assert.equal(q(`[data-custom-library="${id}"]`), null); assert.deepEqual(await save(), before);
 $('custom-library-trash').checked = true; event($('custom-library-trash'), 'change'); action('Restore').click(); await settle();
 assert.ok(q(`[data-custom-library="${id}"]`));
 Object.defineProperty($('custom-library-import'), 'files', { configurable: true, value: [{ size: backup.blob.size, text: () => backup.blob.text() }] });
 event($('custom-library-import'), 'change'); await settle();
 const importedId = $('library-category').value.slice('custom:'.length); assert.notEqual(importedId, id);
 $('close-custom-libraries').click(); assert.deepEqual(await save(), before);
 assert.equal($('shape-library').querySelector('[data-custom-asset]').textContent, 'Wide icon');
}));

test('DOM simulation: cancelled custom edits preserve saved assets and focus, including Escape', () => simulated(async helpers => {
 const { $, event, q, win } = helpers; const id = await addCustomLibraryUI(helpers, { name: 'Cancelable artwork' });
 $('manage-custom-libraries').focus(); $('manage-custom-libraries').click(); await settle();
 [...q(`[data-library-id="${id}"]`).querySelectorAll('button')].find(node => node.textContent === 'Edit').click();
 $('custom-library-name').value = 'Unsaved rename'; event($('custom-library-name'), 'input');
 globalThis.confirm = () => false;
 $('cancel-custom-library').click(); assert.equal($('custom-library-editor').hidden, false);
 assert.equal(event($('custom-libraries-dialog'), 'cancel').defaultPrevented, true);
 assert.equal($('custom-libraries-dialog').open, true);
 globalThis.confirm = () => true; $('close-custom-libraries').click(); assert.equal($('custom-libraries-dialog').open, false);
 assert.equal(win.document.activeElement, $('manage-custom-libraries'));
 assert.equal(q(`[data-custom-library="${id}"]`).textContent, 'Cancelable artwork (custom)');
 $('manage-custom-libraries').click(); await settle(); assert.equal($('custom-library-editor').hidden, true);
}));

test('DOM simulation: malicious image batch is atomic and busy library controls prevent duplicate actions', () => simulated(async({ $, event }) => {
 $('manage-custom-libraries').click(); await settle(); $('new-custom-library').click();
 const good = new TextEncoder().encode('<svg viewBox="0 0 20 20"><rect width="20" height="20"/></svg>');
 let finish; const pending = new Promise(resolve => { finish = resolve; });
 Object.defineProperty($('custom-assets-input'), 'files', { configurable: true, value: [{ name: 'Good.svg', size: good.length, arrayBuffer: () => pending }] });
 event($('custom-assets-input'), 'change');
 assert.equal($('save-custom-library').disabled, true); assert.equal($('close-custom-libraries').disabled, true);
 assert.equal(event($('custom-libraries-dialog'), 'cancel').defaultPrevented, true);
 finish(good.buffer); await settle(); assert.equal($('save-custom-library').disabled, false);
 assert.equal($('custom-library-assets').querySelectorAll('.custom-asset-row').length, 1);
 const evil = new TextEncoder().encode('<svg><image href="https://example.invalid/private"/></svg>');
 Object.defineProperty($('custom-assets-input'), 'files', { configurable: true, value: [{ name: 'Safe.svg', size: good.length, arrayBuffer: async () => good.buffer }, { name: 'Unsafe.svg', size: evil.length, arrayBuffer: async () => evil.buffer }] });
 event($('custom-assets-input'), 'change'); await settle();
 assert.equal($('custom-library-assets').querySelectorAll('.custom-asset-row').length, 1);
 assert.match($('toast').textContent, /SVG|Unsupported/); assert.equal($('custom-library-assets').querySelector('image'), null);
 $('cancel-custom-library').click(); assert.equal($('custom-library-editor').hidden, true);
}));

test('DOM simulation: custom shape drag resolves only local identities and respects locked layers', () => simulated(async helpers => {
 const { $, event, objects, open, save } = helpers; await addCustomLibraryUI(helpers, { name: 'Drag artwork' });
 const asset = $('shape-library').querySelector('[data-custom-asset]'), values = new Map();
 const dataTransfer = { types: ['application/x-gluffy-custom-shape'], files: [], setData: (key, value) => values.set(key, value), getData: key => values.get(key) || '' };
 asset.ondragstart({ dataTransfer });
 const dispatch = () => { const e = new window.Event('drop', { bubbles: true, cancelable: true }); Object.defineProperties(e, { dataTransfer: { value: dataTransfer }, clientX: { value: 300 }, clientY: { value: 250 } }); $('canvas-viewport').dispatchEvent(e); };
 dispatch(); assert.equal(objects().length, 1); const inserted = await save(); assert.equal(inserted.stage.objects[0].x, 300); assert.equal(inserted.stage.objects[0].y, 250);
 values.set('application/x-gluffy-custom-shape', '{"libraryId":"https://example.invalid","assetId":"remote"}'); dispatch(); assert.equal(objects().length, 1); assert.match($('toast').textContent, /unavailable/);
 const locked = createDocument(); locked.stage.layers[0].locked = true; await open(locked); $('shape-library').querySelector('[data-custom-asset]').click(); assert.equal(objects().length, 0); assert.match($('toast').textContent, /unlocked layer/);
}));


test('DOM simulation: custom modal protects the diagram from shortcuts and saves its own draft with Ctrl S',()=>simulated(async({$,key,event,add,objects,save})=>{
 add();const before=await save();$('manage-custom-libraries').click();await settle();const target=$('new-custom-library');
 for(const [value,options]of [['Delete',{}],['Backspace',{}],['z',{ctrlKey:true}],['n',{ctrlKey:true}],['d',{ctrlKey:true}],['ArrowRight',{}]])key(target,value,options);
 assert.equal(objects().length,1);assert.deepEqual(await save(),before);
 target.click();$('custom-library-name').value='Keyboard saved library';event($('custom-library-name'),'input');
 const keyboard=key($('custom-library-name'),'s',{ctrlKey:true});assert.equal(keyboard.defaultPrevented,true);await settle();
 assert.equal($('custom-library-editor').hidden,true);assert.match($('library-category').selectedOptions[0].textContent,/Keyboard saved library/);assert.deepEqual(await save(),before);
}));

test('DOM simulation: unsaved library survives quota failure and can be exported without storage',()=>simulated(async({$,event,downloads,win})=>{
 $('manage-custom-libraries').click();await settle();$('new-custom-library').click();$('custom-library-name').value='Quota recovery';event($('custom-library-name'),'input');
 const unload=new win.Event('beforeunload',{cancelable:true});win.dispatchEvent(unload);assert.equal(unload.defaultPrevented,true);
 const original=customLibraries.save;customLibraries.save=async()=>{throw Object.assign(new Error('Local storage is full. Export your library.'),{code:'LIBRARY_QUOTA'});};
 try{$('save-custom-library').click();await settle();assert.equal($('custom-library-editor').hidden,false);assert.equal($('custom-library-name').value,'Quota recovery');assert.match($('toast').textContent,/storage is full/);
 $('export-custom-library-draft').click();await settle();const backup=JSON.parse(await downloads.at(-1).blob.text());assert.equal(backup.format,'gluffy-library');assert.equal(backup.library.name,'Quota recovery');assert.equal($('custom-library-editor').hidden,false);
 }finally{customLibraries.save=original;}
}));

test('DOM simulation: concurrent library edits preserve the local draft and refresh the saved record',()=>simulated(async helpers=>{
 const {$,event,q}=helpers,id=await addCustomLibraryUI(helpers,{name:'Concurrent original'});
 $('manage-custom-libraries').click();await settle();const edit=()=>[...q(`[data-library-id="${id}"]`).querySelectorAll('button')].find(node=>node.textContent==='Edit').click();edit();
 $('custom-library-name').value='Local unsaved';event($('custom-library-name'),'input');
 const latest=await customLibraries.load(id);await customLibraries.save({...latest,name:'Other tab wins'});
 $('save-custom-library').click();await settle();assert.equal($('custom-library-editor').hidden,false);assert.equal($('custom-library-name').value,'Local unsaved');assert.match($('toast').textContent,/another tab/);
 $('cancel-custom-library').click();edit();assert.equal($('custom-library-name').value,'Other tab wins');
}));

// Mindmap workflows deliberately keep Enter/Space/Tab and plain-arrow behavior.
for(const modifier of ['ctrlKey','metaKey'])test(`DOM simulation: ${modifier} arrow creates a mindmap child with focus and single-step history`,()=>simulated(async({win,$,add,key,selected,objects,save,command})=>{
 const root=add('mindmap-central');root.focus();const before=await save(),rootId=root.dataset.objectId;
 assert.equal($('mindmap-properties'),null);assert.equal(key(root,'ArrowRight',{[modifier]:true}).defaultPrevented,true);
 assert.equal(objects().length,3);const child=selected()[0],childId=child.dataset.objectId;assert.notEqual(childId,rootId);assert.equal(win.document.activeElement,child);assert.equal($('inline-editor').hidden,true);
 const after=await save(),line=after.stage.objects.find(o=>o.graphic?.type==='Line');assert.equal(String(line.constraints.startConstraint.StartPositionConstraint.nodeId),rootId);assert.equal(String(line.constraints.endConstraint.EndPositionConstraint.nodeId),childId);
 key(child,'ArrowRight',{[modifier]:true,repeat:true});assert.deepEqual(await save(),after);
 command('undo');assert.deepEqual(await save(),before);command('redo');assert.deepEqual(await save(),after);
}));

test('DOM simulation: mindmap siblings and directional navigation select connected family without moving it',()=>simulated(async({win,$,add,key,selected,save,objects})=>{
 add('mindmap-central').focus();key(selected()[0],'ArrowRight',{ctrlKey:true});const childId=selected()[0].dataset.objectId;
 key(selected()[0],'ArrowDown',{ctrlKey:true,shiftKey:true});const siblingId=selected()[0].dataset.objectId,before=await save();assert.equal(objects().length,5);
 const lines=before.stage.objects.filter(o=>o.graphic?.type==='Line');assert.equal(lines[0].constraints.startConstraint.StartPositionConstraint.nodeId,lines[1].constraints.startConstraint.StartPositionConstraint.nodeId);
 key(selected()[0],'ArrowUp',{altKey:true});assert.equal(selected()[0].dataset.objectId,childId);assert.equal(win.document.activeElement,selected()[0]);
 key(selected()[0],'ArrowDown',{altKey:true});assert.equal(selected()[0].dataset.objectId,siblingId);assert.deepEqual(await save(),before);
 key(selected()[0],'ArrowDown',{altKey:true});assert.match($('toast').textContent,/No connected/);assert.deepEqual(await save(),before);
}));

test('DOM simulation: mindmap Enter edits, arrows nudge, Tab remains native and inspectors do not insert nodes',()=>simulated(async({win,$,add,key,selected,save,objects,event})=>{
 add('mindmap-central').focus();const before=await save(),root=before.stage.objects[0];
 assert.equal(key(selected()[0],'Tab').defaultPrevented,false);key(selected()[0],'ArrowRight');key(selected()[0],'ArrowDown',{shiftKey:true});const moved=(await save()).stage.objects[0];assert.equal(moved.x,root.x+1);assert.equal(moved.y,root.y+10);
 key(selected()[0],'Enter');assert.equal($('inline-editor').hidden,false);assert.equal(win.document.activeElement,$('inline-editor'));key($('inline-editor'),'ArrowRight',{ctrlKey:true});assert.equal(objects().length,1);
 key($('inline-editor'),'Escape');$('shape-text').focus();key($('shape-text'),'ArrowRight',{ctrlKey:true});assert.equal(objects().length,1);
 $('documents').closest('details').open=true;$('documents').focus();key($('documents'),'ArrowRight',{ctrlKey:true});assert.equal(objects().length,1);
 $('zoom-in').focus();key($('zoom-in'),'ArrowRight',{ctrlKey:true});assert.equal(objects().length,1);
 // Native button activation is not performed by Happy DOM, so emulate it only if uncancelled.
 key(selected()[0],'F10',{shiftKey:true});const button=win.document.querySelector('[data-command="mindmap-child"]');button.focus();const pressed=key(button,'Enter');if(!pressed.defaultPrevented)button.click();assert.equal(objects().length,3);assert.equal(win.document.activeElement,selected()[0]);
}));

test('DOM simulation: mindmap buttons guard root siblings and create then select a child',()=>simulated(async({win,$,add,key,q,command,objects,selected,save})=>{
 add('mindmap-central');const before=await save();key(selected()[0],'F10',{shiftKey:true});const sibling=q('[data-command="mindmap-sibling"]');assert.equal(sibling.disabled,true);assert.match(sibling.title,/root has no sibling/);sibling.click();assert.equal(objects().length,1);
 command('mindmap-child');assert.equal(objects().length,3);assert.equal(win.document.activeElement,selected()[0]);key(selected()[0],'F10',{shiftKey:true});command('mindmap-sibling');assert.equal(objects().length,5);command('undo');command('undo');assert.deepEqual(await save(),before);
}));

test('DOM simulation: mindmap shortcuts never extend the previous selection from a different focused object',()=>simulated(async({add,key,objects,selected,save})=>{
 const root=add('mindmap-central');add('process');const focused=objects().find(o=>o.dataset.objectId===root.dataset.objectId);focused.focus();const count=objects().length;
 key(focused,'ArrowRight',{ctrlKey:true});assert.equal(objects().length,count);assert.notEqual(selected()[0].dataset.objectId,root.dataset.objectId);
 // The ordinary keyboard selection remains authoritative for non-mindmap commands.
 assert.equal((await save()).stage.objects.filter(o=>o.graphic?.type==='Line').length,0);
 const currentRoot=objects().find(o=>o.dataset.objectId===root.dataset.objectId);key(currentRoot,' ');const process=objects().find(o=>o.dataset.objectId!==root.dataset.objectId);process.focus();key(process,'ArrowRight',{ctrlKey:true});assert.equal(objects().length,count);
}));

test('DOM simulation: mindmap multi-selection, connect mode and locked objects cannot create a branch',()=>simulated(async({$,add,select,key,selected,objects,edit,command,save})=>{
 const root=add('mindmap-central');add('mindmap-topic');select(root,{shiftKey:true});assert.equal(selected().length,2);assert.equal($('mindmap-properties'),null);$('canvas-viewport').focus();key($('canvas-viewport'),'ArrowRight',{ctrlKey:true});assert.equal(objects().length,2);
 select(root);key(objects().find(o=>o.dataset.objectId===root.dataset.objectId),' ');assert.equal(selected().length,1);$('connect-tool').click();$('canvas-viewport').focus();key($('canvas-viewport'),'ArrowRight',{ctrlKey:true});assert.equal(objects().length,2);$('select-tool').click();
 command('lock');assert.equal($('mindmap-properties'),null);$('canvas-viewport').focus();const before=await save();key($('canvas-viewport'),'ArrowRight',{ctrlKey:true});assert.match($('toast').textContent,/visible, unlocked/);assert.deepEqual(await save(),before);
 command('undo');select(root);
}));

test('DOM simulation: custom libraries and mindmap shortcuts coexist through modal dismissal and undo',()=>simulated(async helpers=>{
 const {$,add,objects,key,q,save,command}=helpers;const root=add('mindmap-central'),rootId=root.dataset.objectId;
 await addCustomLibraryUI(helpers,{name:'Combined workflow artwork'});
 $('manage-custom-libraries').click();await settle();const before=await save();
 key($('new-custom-library'),'ArrowRight',{ctrlKey:true});key($('new-custom-library'),'ArrowDown',{ctrlKey:true,shiftKey:true});assert.deepEqual(await save(),before);
 $('close-custom-libraries').click();const rootNode=q(`[data-object-id="${rootId}"]`);rootNode.focus();key(rootNode,'ArrowRight',{ctrlKey:true});assert.equal(objects().length,3);
 const mindmap=await save();$('shape-library').querySelector('[data-custom-asset]').click();assert.equal(objects().length,4);
 const combined=await save();assert.equal(combined.stage.objects.filter(o=>o.gluffy?.image).length,1);assert.equal(combined.stage.objects.filter(o=>o.graphic?.type==='Line').length,1);
 command('undo');assert.deepEqual(await save(),mindmap);command('undo');assert.deepEqual(await save(),before);command('redo');command('redo');assert.deepEqual(await save(),combined);
}));

// Print configuration and output: DOM evidence, not a browser/PDF renderer.
test('DOM simulation: print setup stages choices, protects the document and restores focus on dismissal',()=>simulated(async({$,command,event,key,add,save,win})=>{
 add();const before=await save();$('document-name').focus();command('print');assert.equal($('print-dialog').open,true);assert.equal(win.document.activeElement,$('print-paper'));assert.match($('print-summary').textContent,/1 sheet/);
 $('print-paper').value='legal';event($('print-paper'),'input');$('print-mode').value='tile';event($('print-mode'),'input');
 key($('print-paper'),'Delete');key($('print-paper'),'z',{ctrlKey:true});key($('print-paper'),'n',{ctrlKey:true});assert.deepEqual(await save(),before);
 $('close-print').click();assert.equal($('print-dialog').open,false);assert.equal(win.document.activeElement,$('document-name'));command('print');assert.equal($('print-paper').value,'a4');assert.equal($('print-mode').value,'fit');assert.deepEqual(await save(),before);
}));
test('DOM simulation: applying print setup preserves native fields and supports single-step undo redo and reopen',()=>simulated(async({$,command,event,save,open})=>{
 const fixture=createDocument();fixture.stage.printSettings={opaque:'keep'};fixture.stage.gluffy={future:['keep'],print:{futureField:'retained'}};await open(fixture);const before=await save();command('print');
 for(const[id,value]of [['print-paper','tabloid'],['print-orientation','landscape'],['print-mode','tile'],['print-scale','150'],['print-margin','12.5'],['print-area','page']]){$(id).value=value;event($(id),'input');}
 $('print-breaks').checked=true;event($('print-breaks'),'input');$('apply-print').click();assert.equal($('print-dialog').open,false);
 const after=await save();assert.equal(after.stage.width,before.stage.width);assert.deepEqual(after.stage.printSettings,before.stage.printSettings);assert.deepEqual(after.stage.gluffy.future,['keep']);assert.equal(after.stage.gluffy.print.futureField,'retained');assert.equal(after.stage.gluffy.print.paper,'tabloid');assert.ok($('page-breaks').querySelectorAll('rect').length>1);
 command('undo');assert.deepEqual(await save(),before);assert.equal($('page-breaks').children.length,0);command('redo');assert.deepEqual(await save(),after);
 await open(after);command('print');assert.equal($('print-margin').value,'12.5');assert.equal($('print-paper').value,'tabloid');assert.equal($('print-breaks').checked,true);
}));
test('DOM simulation: invalid print setup and excessive tiling disable actions, and corrected choices recover',()=>simulated(async({$,command,event,save})=>{
 const before=await save();command('print');$('print-margin').value='51';event($('print-margin'),'input');assert.equal($('perform-print').disabled,true);assert.equal($('apply-print').disabled,true);assert.match($('print-summary').textContent,/Invalid/);
 $('print-margin').value='10';event($('print-margin'),'input');assert.equal($('perform-print').disabled,false);$('close-print').click();assert.deepEqual(await save(),before);
 $('page-width').value='20000';$('page-height').value='20000';$('apply-page').click();command('print');$('print-area').value='page';$('print-mode').value='tile';$('print-scale').value='400';event($('print-mode'),'input');assert.match($('print-summary').textContent,/maximum 100 sheets/);assert.equal($('perform-print').disabled,true);
 $('print-mode').value='fit';event($('print-mode'),'input');assert.equal($('perform-print').disabled,false);assert.equal($('print-scale').disabled,true);assert.match($('print-summary').textContent,/1 sheet/);
}));
test('DOM simulation: tiled print builds clipped numbered physical sheets without mutating the diagram or leaking editor chrome',()=>simulated(async({win,$,q,command,event,save,add})=>{
 add();const before=await save();let calls=0;win.print=()=>{calls++;};command('print');
 for(const[id,value]of [['print-paper','letter'],['print-margin','0'],['print-mode','tile'],['print-area','page']]){$(id).value=value;event($(id),'input');}
 $('perform-print').click();await settle();assert.equal(calls,1);assert.equal($('print-dialog').open,false);assert.equal(win.document.body.classList.contains('gluffy-printing'),true);assert.equal(q('.print-sheet').querySelectorAll('.print-page').length,2);assert.equal(q('.print-sheet [data-object-id]'),null);assert.ok(q('.print-sheet clipPath'));assert.equal(q('.print-sheet #page-breaks'),null);assert.deepEqual(await save(),before);
 // An asynchronous print dialog must retain its sheet until afterprint, not a timeout.
 await new Promise(resolve=>win.setTimeout(resolve,1100));assert.ok(q('.print-sheet'));win.dispatchEvent(new win.Event('afterprint'));assert.equal(q('.print-sheet'),null);assert.equal(win.document.body.classList.contains('gluffy-printing'),false);
 command('print');$('perform-print').click();await settle();assert.equal(calls,2);assert.equal(win.document.querySelectorAll('.print-sheet').length,1);win.dispatchEvent(new win.Event('afterprint'));assert.equal(q('.print-sheet'),null);
}));
test('DOM simulation: print preparation waits for images, blocks repeated actions and cancellation, then cleans failures',()=>simulated(async({win,$,q,command,event,open,save})=>{
 const fixture=createDocument();addShape(fixture,'rect');fixture.stage.objects[0].gluffy={imageData:'data:image/png;base64,iVBORw0KGgoAAAAA'};await open(fixture);const before=await save();let finish,calls=0;win.Image.prototype.decode=()=>new Promise(resolve=>{finish=resolve;});win.print=()=>{calls++;};command('print');$('perform-print').click();await settle();assert.equal($('perform-print').disabled,true);assert.equal($('close-print').disabled,true);assert.equal(event($('print-dialog'),'cancel').defaultPrevented,true);$('perform-print').click();assert.equal(calls,0);finish();await settle();assert.equal(calls,1);win.dispatchEvent(new win.Event('afterprint'));assert.deepEqual(await save(),before);
 command('print');win.Image.prototype.decode=async()=>{throw new Error('Image decode failed');};$('perform-print').click();await settle();assert.equal(q('.print-sheet'),null);assert.equal($('print-dialog').open,true);assert.equal($('perform-print').disabled,false);assert.match($('toast').textContent,/Image decode failed/);assert.equal(calls,1);
}));
test('DOM simulation: browser print failure cleans sheets and a later retry succeeds',()=>simulated(async({win,$,q,command,save})=>{
 const before=await save();win.print=()=>{throw new Error('Print not available');};command('print');$('perform-print').click();await settle();assert.equal(q('.print-sheet'),null);assert.equal(win.document.body.classList.contains('gluffy-printing'),false);assert.match($('toast').textContent,/Print not available/);assert.deepEqual(await save(),before);
 let count=0;win.print=()=>{count++;};command('print');$('perform-print').click();await settle();assert.equal(count,1);win.dispatchEvent(new win.Event('afterprint'));assert.equal(q('.print-sheet'),null);
}));
test('DOM simulation: native browser print uses saved setup and afterprint cleans it without affecting history',()=>simulated(async({win,$,q,command,event,save})=>{
 command('print');$('print-paper').value='letter';$('print-orientation').value='landscape';event($('print-paper'),'input');$('apply-print').click();const before=await save();win.dispatchEvent(new win.Event('beforeprint'));assert.equal(q('.print-page').style.width,'279.4mm');assert.match(q('.print-sheet style').textContent,/size: 279.4mm 215.9mm/);win.dispatchEvent(new win.Event('afterprint'));assert.equal(q('.print-sheet'),null);assert.deepEqual(await save(),before);
}));
test('DOM simulation: canvas page-break guides stay out of SVG exports and page preview keeps an explicit crop',()=>simulated(async({$,q,command,event,downloads,add})=>{
 add();command('print');$('print-mode').value='tile';$('print-area').value='page';$('print-breaks').checked=true;event($('print-mode'),'input');assert.equal(q('#print-preview svg svg').getAttribute('overflow'),'hidden');assert.equal(q('#print-preview svg svg').getAttribute('width'),'1600');$('apply-print').click();assert.ok($('page-breaks').children.length);
 command('export');$('export-format').value='svg';$('perform-export').click();const output=await downloads.at(-1).blob.text();assert.ok(!output.includes('Sheet 1'));assert.ok(!output.includes('page-breaks'));assert.ok(!output.includes('stroke-dasharray="8 5"'));
}));
test('DOM simulation: blank required margin is invalid instead of silently requesting edge-to-edge printing',()=>simulated(async({$,command,event})=>{
 command('print');$('print-margin').value='';event($('print-margin'),'input');assert.equal($('apply-print').disabled,true);assert.equal($('perform-print').disabled,true);assert.match($('print-summary').textContent,/Invalid print margin/);
}));
test('DOM simulation: native printing invalid saved tiling uses a safe error surface instead of exposing editor chrome',()=>simulated(async({win,$,q,command,event,open,save})=>{
 const fixture=createDocument();fixture.stage.width=20000;fixture.stage.height=20000;fixture.stage.gluffy={print:{paper:'a4',orientation:'portrait',margin:10,mode:'tile',scale:100,area:'page',showBreaks:true}};await open(fixture);const before=await save();win.dispatchEvent(new win.Event('beforeprint'));assert.equal(win.document.body.classList.contains('gluffy-printing'),true);assert.match(q('.print-error').textContent,/could not print.*maximum 100 sheets/);assert.equal(q('.print-sheet svg'),null);win.dispatchEvent(new win.Event('afterprint'));assert.equal(q('.print-sheet'),null);assert.deepEqual(await save(),before);command('print');$('print-mode').value='fit';event($('print-mode'),'input');assert.equal($('perform-print').disabled,false);
}));

// These mocks record canvas allocations/encoding, not rendered image pixels.
function mockRaster(win,{decode=async()=>{},encode=null,context=true}={}){
 const allocated=[],images=[],draws=[],fills=[];
 win.Image=class{constructor(){images.push(this);}src='';decode(){return decode(this);}};
 win.HTMLCanvasElement.prototype.getContext=function(){if(!context)return null;return {set fillStyle(value){},fillRect(...args){fills.push(args);},drawImage(...args){draws.push(args);}};};
 win.HTMLCanvasElement.prototype.toBlob=function(callback,type){allocated.push({canvas:this,width:this.width,height:this.height,type});if(encode)encode(callback,type);else callback(new Blob(['synthetic raster'],{type}));};
 return {allocated,images,draws,fills};
}

test('DOM simulation: export reports dimensions and 400 percent SVG preserves raw data',()=>simulated(async({$,edit,command,downloads,save,open})=>{
 const doc=createDocument();doc.stage.width=200;doc.stage.height=100;doc.future={unknown:'preserved'};await open(doc);command('export');edit('export-area','page');edit('export-scale','4');assert.match($('export-summary').textContent,/800 × 400 px · 400%/);assert.equal($('export-scale').querySelector('[value="fit"]').disabled,true);
 $('perform-export').click();const markup=await downloads.at(-1).blob.text();assert.match(markup,/width="800"/);assert.match(markup,/height="400"/);assert.match(markup,/viewBox="0 0 200 100"/);assert.deepEqual(await save(),doc);
}));

test('DOM simulation: 400 percent PNG allocates exact pixels and frees its surface',()=>simulated(async({win,$,edit,command,downloads,open,save})=>{
 const doc=createDocument();doc.stage.width=200;doc.stage.height=100;await open(doc);const raster=mockRaster(win);command('export');edit('export-area','page');edit('export-format','png');edit('export-scale','4');$('perform-export').click();await settle();
 assert.equal(downloads.at(-1).blob.type,'image/png');assert.equal(downloads.at(-1).name,'Fixture.png');assert.equal(raster.allocated.length,1);const allocation=raster.allocated[0];assert.equal(allocation.width,800);assert.equal(allocation.height,400);assert.equal(allocation.canvas.width,0);assert.equal(allocation.canvas.height,0);assert.equal(raster.images[0].src,'');assert.equal(raster.fills.length,0);assert.deepEqual(await save(),doc);
}));

test('DOM simulation: oversized raster is blocked until fit is chosen; JPEG has white alpha fallback',()=>simulated(async({win,$,edit,command,downloads,open})=>{
 const doc=createDocument();doc.stage.width=20000;doc.stage.height=20000;await open(doc);const raster=mockRaster(win);command('export');edit('export-area','page');edit('export-format','jpg');edit('export-scale','4');assert.equal($('perform-export').disabled,true);assert.match($('export-summary').textContent,/too large/);$('perform-export').click();assert.equal(raster.images.length,0);
 edit('export-scale','fit');edit('export-background','none');assert.equal($('perform-export').disabled,false);assert.match($('export-summary').textContent,/8,000 × 8,000 px · 40%/);$('perform-export').click();await settle();assert.equal(raster.allocated[0].width,8000);assert.equal(raster.allocated[0].height,8000);assert.deepEqual(raster.fills,[[0,0,8000,8000]]);assert.equal(downloads.at(-1).blob.type,'image/jpeg');
 command('export');edit('export-format','svg');assert.equal($('export-scale').value,'1');assert.equal($('perform-export').disabled,false);
}));

test('DOM simulation: selection and area changes refresh fit dimensions without a selection',()=>simulated(async({$,edit,command})=>{
 command('export');edit('export-format','png');edit('export-area','selection');edit('export-scale','fit');assert.equal($('perform-export').disabled,true);assert.match($('export-summary').textContent,/Select objects/);edit('export-area','viewport');assert.equal($('perform-export').disabled,false);assert.match($('export-summary').textContent,/Fit to Max Size/);
}));

test('DOM simulation: duplicate raster clicks make one job and close cancels without a stale download',()=>simulated(async({win,$,edit,command,downloads})=>{
 let finish;const raster=mockRaster(win,{decode:()=>new Promise(resolve=>{finish=resolve;})});command('export');edit('export-format','png');$('perform-export').click();await settle();$('perform-export').onclick();assert.equal(raster.images.length,1);assert.equal($('export-format').disabled,true);$('export-dialog').close();assert.equal(raster.images[0].src,'');command('export');assert.equal($('export-format').disabled,false);edit('export-format','svg');$('perform-export').click();assert.equal(downloads.length,1);finish();await settle();assert.equal(downloads.length,1);assert.equal(raster.allocated.length,0);
}));

test('DOM simulation: cancelling while encoding releases canvas and does not close a newer dialog',()=>simulated(async({win,$,edit,command,downloads})=>{
 let finish;const raster=mockRaster(win,{encode:(callback,type)=>{finish=()=>callback(new Blob(['late'],{type}));}});command('export');edit('export-format','png');$('perform-export').click();await settle();assert.equal(raster.allocated.length,1);$('export-dialog').close();assert.equal(raster.allocated[0].canvas.width,0);command('export');finish();await settle();assert.equal(downloads.length,0);assert.equal($('export-dialog').open,true);assert.equal($('perform-export').disabled,false);
}));

for(const failure of ['decode','context','encode','type'])test(`DOM simulation: raster ${failure} failure is recoverable with SVG and does not change the diagram`,()=>simulated(async({win,$,edit,command,downloads,save,add})=>{
 add();const before=await save();const raster=mockRaster(win,{decode:failure==='decode'?async()=>{throw Error('decode failed');}:async()=>{},context:failure!=='context',encode:failure==='encode'?callback=>callback(null):failure==='type'?callback=>callback(new Blob(['bad'],{type:'image/webp'})):null});command('export');edit('export-format','png');$('perform-export').click();await settle();assert.equal(downloads.length,1);assert.equal($('export-dialog').open,true);assert.equal($('perform-export').disabled,false);assert.match($('toast').textContent,/browser could not/);assert.equal(raster.images[0].src,'');edit('export-format','svg');$('perform-export').click();assert.match(downloads.at(-1).name,/\.svg$/);assert.deepEqual(await save(),before);
}));

test('DOM simulation: native queued close event cannot allow a late encoded download',()=>simulated(async({win,$,edit,command,downloads})=>{
 let finish;mockRaster(win,{encode:(callback,type)=>{finish=()=>callback(new Blob(['late'],{type}));}});command('export');edit('export-format','png');$('perform-export').click();await settle();
 // Real browsers remove open immediately but dispatch close in a later task.
 const dialog=$('export-dialog');dialog.open=false;finish();await settle();assert.equal(downloads.length,0);command('export');dialog.dispatchEvent(new win.Event('close'));assert.equal(dialog.open,true);assert.equal($('perform-export').disabled,false);
}));

async function obstacleConnectorFixture({manual=false,delayed=false}={}){
 const {connectShapes,setConnectorOptions}=await import('../src/connectors.js');
 const doc=createDocument(),a=addShape(doc,'rect',{x:0,y:100,width:80,height:60}),b=addShape(doc,'rect',{x:400,y:100,width:80,height:60});
 let obstacle;if(!delayed)obstacle=addShape(doc,'rect',{x:180,y:80,width:100,height:100});
 const id=connectShapes(doc,a,b,{startPort:'right',endPort:'left'});
 if(delayed)obstacle=addShape(doc,'rect',{x:180,y:80,width:100,height:100});
 if(manual)setConnectorOptions(doc,id,{manual:true});return{doc,a,b,obstacle,id};
}

test('DOM simulation: moving an obstacle reroutes once with exact undo redo and native reopen',()=>simulated(async({$,q,open,select,key,save,command})=>{
 const {doc,obstacle,id}=await obstacleConnectorFixture({delayed:true});const path=d=>d.stage.objects.find(o=>o.id===id).graphic.Line.controlPath;
 await open(doc);assert.deepEqual(await save(),doc,'Opening never normalizes saved routes');select(q(`[data-object-id="${obstacle}"]`));key($('canvas-viewport'),'ArrowRight');const changed=await save();assert.notDeepEqual(path(changed),path(doc));assert.equal(changed.stage.objects.find(o=>o.id===obstacle).x,181);
 command('undo');assert.deepEqual(await save(),doc);assert.equal($('undo').disabled,true);command('redo');assert.deepEqual(await save(),changed);await open(changed);assert.deepEqual(await save(),changed);
}));

test('DOM simulation: deleting an obstacle simplifies automatic routing in the same history step',()=>simulated(async({q,open,select,save,command,$})=>{
 const {doc,obstacle,id}=await obstacleConnectorFixture();await open(doc);select(q(`[data-object-id="${obstacle}"]`));command('delete');const deleted=await save(),line=deleted.stage.objects.find(o=>o.id===id);assert.ok(line.graphic.Line.controlPath.every(p=>p[1]===0));command('undo');assert.deepEqual(await save(),doc);assert.equal($('undo').disabled,true);command('redo');assert.deepEqual(await save(),deleted);
}));

test('DOM simulation: inserting an obstacle reroutes automatic lines but leaves manual lines untouched',()=>simulated(async({q,open,add,save,command})=>{
 for(const manual of [false,true]){
  const {doc,id}=await obstacleConnectorFixture({manual});const obstacle=doc.stage.objects.find(o=>o.graphic?.type==='Shape'&&o.x===180);doc.stage.objects=doc.stage.objects.filter(o=>o!==obstacle);await open(doc);const before=structuredClone(doc.stage.objects.find(o=>o.id===id));add('process');const after=(await save()).stage.objects.find(o=>o.id===id);if(manual)assert.deepEqual(after,before);else {assert.equal(after.gluffyConnector.manual,false);assert.notDeepEqual(after.graphic.Line.controlPath,before.graphic.Line.controlPath);}command('undo');assert.deepEqual(await save(),doc);
 }
}));

test('DOM simulation: context automatic reroute resets manual bends and undo restores them',()=>simulated(async({$,q,event,open,save,command})=>{
 const {doc,id}=await obstacleConnectorFixture({manual:true,delayed:true});await open(doc);const line=()=>q(`[data-object-id="${id}"]`);event(line(),'contextmenu');const item=[...$('context-menu').children].find(n=>n.textContent==='Reroute automatically');assert.ok(item);item.click();assert.equal($('context-menu').hidden,true);const routed=await save();assert.equal(routed.stage.objects.find(o=>o.id===id).gluffyConnector.manual,false);assert.notDeepEqual(routed.stage.objects.find(o=>o.id===id).graphic.Line.controlPath,doc.stage.objects.find(o=>o.id===id).graphic.Line.controlPath);command('undo');assert.deepEqual(await save(),doc);command('redo');assert.deepEqual(await save(),routed);
}));

test('DOM simulation: obstacle-aware canvas hit geometry and SVG export use the same native route',()=>simulated(async({$,q,open,select,command,downloads,save})=>{
 const {doc,id}=await obstacleConnectorFixture();await open(doc);const line=q(`[data-object-id="${id}"]`);select(line);const paths=[...line.querySelectorAll('path')],geometry=paths[0].getAttribute('d');assert.equal(paths[1].getAttribute('d'),geometry);command('export');$('export-format').value='svg';$('export-area').value='selection';$('perform-export').click();await settle();const markup=await downloads.at(-1).blob.text();assert.ok(markup.includes(`d="${geometry}"`));assert.deepEqual(await save(),doc);
}));

test('DOM simulation: locked automatic lines and imported manual bends survive unrelated obstacle edits',()=>simulated(async({$,q,open,select,key,save})=>{
 for(const mode of ['locked','imported']){
  const {doc,id,obstacle}=await obstacleConnectorFixture();const original=doc.stage.objects.find(o=>o.id===id);if(mode==='locked')original.lockShape=true;else delete original.gluffyConnector;await open(doc);select(q(`[data-object-id="${obstacle}"]`));key($('canvas-viewport'),'ArrowRight');const changed=await save();assert.deepEqual(changed.stage.objects.find(o=>o.id===id),original);assert.equal(changed.stage.objects.find(o=>o.id===obstacle).x,181);
 }
}));

test('DOM simulation: Border width reroutes automatic clearance and preserves manual native paths',()=>simulated(async({$,q,open,select,edit,save,command})=>{
 const {getConnector}=await import('../src/connectors.js'),{segmentCrossesBox}=await import('../src/routing.js');
 for(const manual of [false,true]){
  const {doc,id}=await obstacleConnectorFixture({manual});await open(doc);select(q(`[data-object-id="${id}"]`));edit('shape-stroke-width',100);const changed=await save(),line=changed.stage.objects.find(o=>o.id===id);assert.equal(line.graphic.Line.strokeWidth,100);
  if(manual)assert.deepEqual(line.graphic.Line.controlPath,doc.stage.objects.find(o=>o.id===id).graphic.Line.controlPath);
  else {assert.notDeepEqual(line.graphic.Line.controlPath,doc.stage.objects.find(o=>o.id===id).graphic.Line.controlPath);const points=getConnector(changed,id).points;for(let i=1;i<points.length;i++)assert.equal(segmentCrossesBox(points[i-1],points[i],{left:130,right:330,top:30,bottom:230}),false);}
  command('undo');assert.deepEqual(await save(),doc);assert.equal($('undo').disabled,true);command('redo');assert.deepEqual(await save(),changed);
 }
}));

test('DOM simulation: native save uses .gluffy envelope and MIME, reopen preserves unknown data and filename',()=>simulated(async({$,open,save,downloads})=>{
 const fixture=createDocument();fixture.vendor={preserve:['opaque',42]};addShape(fixture,'rect',{text:'Native file'});
 await open(JSON.parse(serializeGluffy(fixture)),'Example.GLUFFY');
 assert.equal($('document-name').value,'Example');assert.deepEqual(await save(),fixture);
 assert.equal(downloads.at(-1).name,'Example.gluffy');assert.equal(downloads.at(-1).blob.type,GLUFFY_MIME_TYPE);
 const envelope=JSON.parse(await downloads.at(-1).blob.text());assert.equal(envelope.format,'gluffy');assert.equal(envelope.version,2);assert.equal(envelope.document.contentType,GLUFFY_MIME_TYPE);assert.deepEqual(parseGluffy(JSON.stringify(envelope)),fixture);
 await open(envelope,'Reopened.gluffy');assert.deepEqual(await save(),fixture);
}));

test('DOM simulation: separate Open and Import pickers preserve legacy import and save only .gluffy',()=>simulated(async({$,event,command,save,downloads})=>{
 let opened=0,imported=0;$('file-input').click=()=>opened++;$('import-input').click=()=>imported++;
 command('open');command('import');assert.equal(opened,1);assert.equal(imported,1);
 assert.equal($('file-input').accept,'.gluffy');assert.ok($('import-input').accept.includes('.gliffy'));
 const fixture=createDocument();addShape(fixture,'rect',{text:'Imported'});const bytes=new TextEncoder().encode(JSON.stringify(legacyDocumentCopy(fixture)));
 Object.defineProperty($('import-input'),'files',{configurable:true,value:[{name:'Old file.gliffy',size:bytes.length,arrayBuffer:async()=>bytes.buffer}]});event($('import-input'),'change');await settle();
 assert.match($('toast').textContent,/Imported Old file.gliffy/);assert.deepEqual(await save(),fixture);assert.equal(downloads.at(-1).name,'Old file.gluffy');
 event($('import-input'),'change');await settle();assert.deepEqual(await save(),fixture,'The same legacy file can be imported again');
}));

test('DOM simulation: unsupported native versions and interrupted opens keep the active document unchanged',()=>simulated(async({$,open,save,add,event})=>{
 add();const before=await save();await open({format:'gluffy',version:3,document:createDocument()},'Future.gluffy');
 assert.match($('toast').textContent,/version/);assert.deepEqual(await save(),before);
 await open({format:'gluffy',version:2,document:createDocument(),future:'do not lose'},'Extended.gluffy');assert.match($('toast').textContent,/unsupported envelope/);assert.deepEqual(await save(),before);
 Object.defineProperty($('file-input'),'files',{configurable:true,value:[]});event($('file-input'),'change');await settle();assert.deepEqual(await save(),before);
 let finish;const bytes=new TextEncoder().encode(serializeGluffy(createDocument()));Object.defineProperty($('file-input'),'files',{configurable:true,value:[{name:'Slow.gluffy',size:bytes.length,arrayBuffer:()=>new Promise(resolve=>finish=resolve)}]});event($('file-input'),'change');await settle();
 const latest=createDocument();addShape(latest,'ellipse',{text:'Latest'});await open(JSON.parse(serializeGluffy(latest)),'Latest.gluffy');finish(bytes.buffer);await settle();assert.deepEqual(await save(),latest);
}));


test('DOM simulation: native v2 download removes generated source IDs and preserves explicitly entered source text',()=>simulated(async({add,save,downloads,$,open})=>{
 add();const raw=await save(),text=await downloads.at(-1).blob.text();assert.doesNotMatch(text,/gliffy/i);assert.ok(JSON.parse(text).document.stage.objects[0].uid.startsWith('gluffy:object/'));
 raw.metadata.note='Gliffy is named in my original content';await open({format:'gluffy',version:2,document:raw},'Current native.gluffy');assert.deepEqual(await save(),raw);assert.match($('toast').textContent,/preserved unchanged/);
 const native=JSON.parse(await downloads.at(-1).blob.text());assert.equal(native.version,2);assert.equal(native.document.metadata.note,raw.metadata.note);await open(native,'New native.gluffy');assert.deepEqual(await save(),raw);
}));


test('DOM simulation: workspace backup download contains native v2 document records',()=>simulated(async({$,add,command,downloads})=>{
 add();command('save-local');await settle();command('documents');await settle();
 const backup=[...$('document-list').querySelectorAll('button')].find(button=>button.textContent==='Backup all');assert.ok(backup);backup.click();await settle();
 assert.equal(downloads.at(-1).name,'gluffy-workspace-backup.json');const contents=JSON.parse(await downloads.at(-1).blob.text());assert.equal(contents.version,2);
 for(const table of ['documents','drafts','revisions'])for(const record of contents[table]){const native=JSON.parse(record.json);assert.equal(native.format,'gluffy');assert.equal(native.version,2);assert.ok(parseGluffy(record.json).stage);}
 assert.match($('toast').textContent,/Workspace backup download requested/);
}));


test('DOM simulation: external clipboard uses native v2 and pastes with legacy model behavior',()=>simulated(async({win,add,command,save,edit,$})=>{
 let copied='';win.navigator.clipboard.writeText=async text=>{copied=text;};add();command('copy');await settle();assert.equal(JSON.parse(copied).version,2);assert.doesNotMatch(copied,/gliffy/i);
 command('paste');await settle();assert.equal((await save()).stage.objects.length,2);
 edit('shape-text','Gliffy remains my original text');command('copy');await settle();assert.equal(JSON.parse(copied).sourceReferencesPreserved,true);assert.match($('toast').textContent,/preserved unchanged/);
 command('cut');await settle();assert.match($('toast').textContent,/Selection cut.*preserved unchanged/);assert.equal((await save()).stage.objects.length,1);
}));


test('DOM simulation: app metadata and visible source-brand references stay confined to import guidance',()=>simulated(async({win,$})=>{
 assert.doesNotMatch(win.document.querySelector('meta[name="description"]').content,/gliffy/i);
 assert.equal($('layer-actions-editor'),null);
 for(const element of win.document.querySelectorAll('*'))if(!element.children.length&&/gliffy/i.test(element.textContent))assert.match(element.textContent,/import/i,'Source-brand wording must explain an import');
 const project=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));assert.doesNotMatch(project.description,/gliffy/i);
}));


test('DOM simulation: failed local storage offers retry without an empty-library claim',()=>simulated(async({$,command})=>{
 const original=localWorkspace.listDocuments;let fail=true;
 localWorkspace.listDocuments=async()=>{if(fail)throw new Error('Local storage unavailable.');return [];};
 try{command('documents');await settle();assert.match($('document-list').textContent,/Local storage unavailable/);assert.doesNotMatch($('document-list').textContent,/No local documents/);
 fail=false;[...$('document-list').querySelectorAll('button')].find(button=>button.textContent==='Retry').click();await settle();assert.match($('document-list').textContent,/No local documents/);
 }finally{localWorkspace.listDocuments=original;}
}));

test('DOM simulation: closing Documents during a pending list read never reopens it',()=>simulated(async({$,command})=>{
 const original=localWorkspace.listDocuments;let finish;localWorkspace.listDocuments=()=>new Promise(resolve=>finish=resolve);
 try{command('documents');await settle();$('documents-dialog').close();finish([]);await settle();assert.equal($('documents-dialog').open,false);}
 finally{localWorkspace.listDocuments=original;}
}));

test('DOM simulation: newer searches supersede a pending document list',()=>simulated(async({$,command,event})=>{
 const original=localWorkspace.listDocuments,reads=[];localWorkspace.listDocuments=()=>new Promise(resolve=>reads.push(resolve));
 try{command('documents');await settle();$('document-search').value='new';event($('document-search'),'input');await settle();
 reads[1]([{id:'new',name:'New result',updatedAt:new Date().toISOString(),revisionCount:0,hasWorkingChanges:true}]);await settle();
 reads[0]([{id:'old',name:'Old result',updatedAt:new Date().toISOString(),revisionCount:0}]);await settle();
 assert.match($('document-list').textContent,/New result/);assert.doesNotMatch($('document-list').textContent,/Old result/);
 }finally{localWorkspace.listDocuments=original;}
}));

function lineHopFixture(){
 const doc=createDocument();
 const make=(id,points,hop='none')=>({id,x:0,y:0,width:300,height:300,rotation:0,order:id,layerId:doc.stage.layers[0].guid,uid:'gluffy:object/shape.basic.basic_v1.default.line',graphic:{type:'Line',Line:{controlPath:points,interpolationType:'linear',strokeWidth:2,strokeColor:'#334455',startArrow:0,endArrow:0,hopType:91,vendor:{keep:true}}},gluffyConnector:{manual:true,lineHop:hop},vendor:{keep:true}});
 doc.stage.objects=[make(1,[[200,50],[200,350]]),make(2,[[50,200],[350,200]])];doc.stage.nodeIndex=2;
 return doc;
}

test('DOM simulation: hop inspector preserves native paths with no-op, undo redo and reopen',()=>simulated(async({$,q,open,select,event,edit,save,command})=>{
 const doc=lineHopFixture(),node=()=>q('[data-object-id="2"]'),visible=()=>node().querySelector('[data-connector-visible]').getAttribute('d');await open(doc);select(node());assert.equal($('line-hop').value,'none');$('line-hop').focus();event($('line-hop'),'blur');event($('line-hop'),'change');assert.deepEqual(await save(),doc);
 edit('line-hop','arc');const hopped=visible();assert.match(hopped,/ A 6 6 /);assert.doesNotMatch(node().querySelector('path').getAttribute('d'),/ A /);assert.equal(node().querySelector('[data-connector-hop-hit]').getAttribute('d'),hopped);const expected=structuredClone(doc);expected.stage.objects[1].gluffyConnector.lineHop='arc';assert.deepEqual(await save(),expected);
 command('undo');assert.doesNotMatch(visible(),/ A /);command('redo');assert.equal(visible(),hopped);await open(expected);assert.equal(visible(),hopped);assert.deepEqual(await save(),expected);
}));

test('DOM simulation: stacking and visibility recalculate hops without changing paths',()=>simulated(async({$,q,open,select,command,save})=>{
 const doc=lineHopFixture();doc.stage.objects[1].gluffyConnector.lineHop='arc';await open(doc);const visible=()=>q('[data-object-id="2"] [data-connector-visible]').getAttribute('d');assert.match(visible(),/ A /);
 select(q('[data-object-id="2"]'));command('back');assert.doesNotMatch(visible(),/ A /);command('undo');assert.match(visible(),/ A /);
 const hidden=structuredClone(doc);hidden.stage.objects[0].hidden=true;await open(hidden);assert.doesNotMatch(visible(),/ A /);assert.deepEqual(await save(),hidden);
 const layered=structuredClone(doc);layered.stage.layers.push({guid:'under-layer',name:'Under',visible:false,locked:false});layered.stage.objects[0].layerId='under-layer';await open(layered);assert.doesNotMatch(visible(),/ A /);assert.deepEqual(await save(),layered);
}));

test('DOM simulation: curved route suppresses saved hops and makes the option unavailable',()=>simulated(async({$,q,open,select,edit,save,command})=>{
 const doc=lineHopFixture();doc.stage.objects[1].gluffyConnector.lineHop='arc';await open(doc);select(q('[data-object-id="2"]'));edit('line-route','curved');assert.equal($('line-hop').disabled,true);assert.doesNotMatch(q('[data-object-id="2"] [data-connector-visible]').getAttribute('d'),/ A /);assert.equal((await save()).stage.objects[1].gluffyConnector.lineHop,'arc');command('undo');select(q('[data-object-id="2"]'));assert.equal($('line-hop').disabled,false);assert.match(q('[data-object-id="2"] [data-connector-visible]').getAttribute('d'),/ A /);
}));

test('DOM simulation: SVG export keeps scene hops but recomputes them for a selection',()=>simulated(async({$,q,open,select,command,downloads,save})=>{
 const doc=lineHopFixture();doc.stage.objects[1].gluffyConnector.lineHop='arc';await open(doc);const hopped=q('[data-object-id="2"] [data-connector-visible]').getAttribute('d');
 command('export');$('export-format').value='svg';$('export-area').value='diagram';$('perform-export').click();await settle();let markup=await downloads.at(-1).blob.text();assert.ok(markup.includes(`d="${hopped}"`));assert.ok(!markup.includes('data-connector-visible'));
 select(q('[data-object-id="2"]'));command('export');$('export-format').value='svg';$('export-area').value='selection';$('perform-export').click();await settle();markup=await downloads.at(-1).blob.text();assert.ok(!markup.includes(`d="${hopped}"`));assert.ok(markup.includes('M 50 200 L 350 200'));
 select(q('[data-object-id="1"]'),{shiftKey:true});command('export');$('export-format').value='svg';$('export-area').value='selection';$('perform-export').click();await settle();markup=await downloads.at(-1).blob.text();assert.ok(markup.includes(`d="${hopped}"`));assert.deepEqual(await save(),doc);
}));

test('DOM simulation: effective invisible connector styles do not produce phantom hops',()=>simulated(async({q,open,save})=>{
 for(const patch of [{opacity:0},{strokeWidth:0},{stroke:'none'},{stroke:'transparent'},{stroke:'rgba(0,0,0,0)'},{stroke:'hsla(0,0%,0%,0)'},{stroke:'#00000000'},{stroke:'#fff0'}]){
  const doc=lineHopFixture();doc.stage.objects[1].gluffyConnector.lineHop='arc';doc.stage.objects[0].gluffy={style:patch};await open(doc);assert.doesNotMatch(q('[data-object-id="2"] [data-connector-visible]').getAttribute('d'),/ A /);assert.deepEqual(await save(),doc);
 }
}));

test('DOM simulation: selection formatting lives in the top bar with no Properties sidebar',()=>simulated(async({win,$,q,add,edit,command,event,select,save})=>{
 assert.equal($('inspector'),null);assert.equal(q('[data-command="properties"]'),null);assert.equal($('selection-tools').hidden,false);
 const first=add();assert.equal($('selection-tools').hidden,false);assert.equal($('properties-form').hidden,false);assert.ok(q('.actionbar').contains($('properties-form')));assert.equal($('layers-dialog').open,false);
 const summary=$('appearance-properties').querySelector('summary');summary.click();assert.equal($('appearance-properties').open,true);summary.click();assert.equal($('appearance-properties').open,false);
 edit('shape-text','Still selected');command('zoom-in');assert.equal($('layers-dialog').open,false);assert.equal($('selection-tools').hidden,false);
 add('decision');select(first);const before=await save();event($('page-background'),'pointerdown');event($('diagram-canvas'),'pointerup');assert.equal($('selection-tools').hidden,false);assert.deepEqual(await save(),before);
}));

test('DOM simulation: optional Layers dialog retains visibility, locks, actions and unknown imported data',()=>simulated(async({win,$,q,command,open,objects,select,save})=>{
 const fixture=createDocument(),id=addShape(fixture,'rect',{text:'Visible'}),hidden=addShape(fixture,'rect',{text:'Hidden'});
 fixture.stage.layers.push({guid:'hidden-details',name:'Details',visible:false,locked:true,order:4,future:{keep:'layer'}});
 fixture.stage.objects.find(o=>o.id===hidden).layerId='hidden-details';fixture.stage.objects.find(o=>o.id===id).gluffy={layerActions:[{type:'show',layerId:'hidden-details'}]};fixture.future={keep:['opaque']};
 await open(fixture);assert.equal($('layers-dialog').open,false);assert.equal(objects().length,1);select(objects()[0]);
 const opener=q('[data-command="layers"]'),viewMenu=opener.closest('details'),viewSummary=viewMenu.querySelector('summary');viewMenu.open=true;opener.focus();command('layers');assert.equal($('layers-dialog').open,true);assert.equal($('layers-heading').textContent,'Layers');assert.equal(opener.getAttribute('aria-expanded'),'true');assert.equal($('link-selection-layers'),null);assert.equal(win.document.activeElement,$('add-layer'));
 $('close-layers').click();assert.equal($('layers-dialog').open,false);assert.equal(opener.getAttribute('aria-expanded'),'false');assert.equal(win.document.activeElement,viewSummary);
 command('layers');$('close-layers').click();assert.deepEqual(await save(),fixture);assert.equal(objects().length,1);
}));

test('DOM simulation: document replacement closes formatting panels and never shows a sidebar',()=>simulated(async({$,add,open,objects,select,save})=>{
 add();$('appearance-properties').querySelector('summary').click();assert.equal($('appearance-properties').open,true);
 const fixture=createDocument();addShape(fixture,'rect',{text:'Other file'});await open(fixture);assert.equal($('selection-tools').hidden,false);assert.equal($('appearance-properties').open,false);select(objects()[0]);assert.equal($('selection-tools').hidden,false);assert.deepEqual(await save(),fixture);
}));

test('DOM simulation: Page settings Cancel and repeated opening leave the document untouched',()=>simulated(async({win,$,q,command,open,save})=>{
 const fixture=createDocument();fixture.stage.width=1432.5;fixture.stage.future={keep:'page'};await open(fixture);command('page');assert.equal($('page-dialog').open,true);assert.equal($('inspector'),null);
 $('page-width').value='900';$('page-background-color').value='#f00';q('#page-dialog [data-close-dialog]').click();assert.equal($('page-dialog').open,false);assert.equal(win.document.activeElement,$('canvas-viewport'));assert.deepEqual(await save(),fixture);
 command('page');assert.equal($('page-width').value,'1432.5');assert.equal($('page-background-color').value,fixture.stage.background||'#fff');command('page');assert.equal($('page-dialog').open,true);q('#page-panel [data-close-dialog]').click();assert.deepEqual(await save(),fixture);
}));

test('DOM simulation: Page settings apply is undoable and invalid changes keep the dialog open',()=>simulated(async({$ ,q,command,open,save})=>{
 const fixture=createDocument();fixture.future={keep:true};await open(fixture);command('page');$('page-width').value='-1';$('apply-page').click();assert.equal($('page-dialog').open,true);assert.match($('page-dialog').textContent,/positive|width/i);assert.deepEqual(await save(),fixture);
 $('page-width').value='1300';$('page-height').value='900';$('apply-page').click();assert.equal($('page-dialog').open,false);const changed=await save();assert.equal(changed.stage.width,1300);assert.equal(changed.stage.height,900);assert.deepEqual(changed.future,fixture.future);command('undo');assert.deepEqual(await save(),fixture);command('redo');assert.deepEqual(await save(),changed);
 command('page');q('#page-dialog [data-close-dialog]').click();assert.deepEqual(await save(),changed);
}));

test('DOM simulation: Themes lives in a menu and keeps selection and diagram actions undoable',()=>simulated(async({$,q,add,select,command,save})=>{
 assert.equal(q('.actionbar #theme-preset'),null);assert.equal(q('.actionbar [data-command="theme-all"]'),null);assert.equal(q('.menubar #theme-preset'),$('theme-preset'));assert.equal($('theme-preset').closest('details').querySelector('summary').textContent,'Themes');
 const first=add();add('decision');select(first);const before=await save();$('theme-preset').value='blueprint';const menu=$('theme-preset').closest('details');menu.open=true;command('theme-selection');assert.equal(menu.open,false);const themed=await save();assert.notDeepEqual(themed.stage.objects[0],before.stage.objects[0]);assert.deepEqual(themed.stage.objects[1],before.stage.objects[1]);command('undo');assert.deepEqual(await save(),before);
 $('theme-preset').value='warm';command('theme-all');const all=await save();assert.notDeepEqual(all.stage.objects[0],before.stage.objects[0]);assert.notDeepEqual(all.stage.objects[1],before.stage.objects[1]);command('undo');assert.deepEqual(await save(),before);
}));


test('DOM simulation: Page settings keeps staged fields after errors and clears them on Cancel or Escape',()=>simulated(async({win,$,q,event,command,save})=>{
 const before=await save();command('page');$('page-width').value='1300';$('page-height').value='-1';$('apply-page').click();assert.equal($('page-dialog').open,true);assert.equal($('page-width').value,'1300');assert.equal($('page-height').value,'-1');assert.ok(q('#page-dialog .dialog-message'));assert.deepEqual(await save(),before);
 q('#page-panel [data-close-dialog]').click();command('page');assert.equal(q('#page-dialog .dialog-message'),null);assert.equal($('page-width').value,String(before.stage.width));$('page-width').value='1700';command('page');assert.equal($('page-width').value,'1700');
 $('page-width').focus();event($('page-dialog'),'close');assert.equal(win.document.activeElement,$('page-width'));event($('page-dialog'),'cancel');assert.equal($('page-dialog').open,false);assert.equal(win.document.activeElement,$('canvas-viewport'));command('page');assert.equal($('page-width').value,String(before.stage.width));event($('page-dialog'),'cancel');assert.deepEqual(await save(),before);
}));

function portNode($,id,name){return [...$('connection-overlay').querySelectorAll('[data-connect-port]')].find(n=>n.dataset.connectId===String(id)&&n.dataset.connectPort===name);}
function portPointer(node){const hit=node.querySelector('.connection-hit');return {clientX:Number(hit.getAttribute('cx')),clientY:Number(hit.getAttribute('cy'))};}
function connectionFixture(){const doc=createDocument(),a=addShape(doc,'rect',{x:100,y:100,width:120,height:80,text:'Source'}),b=addShape(doc,'ellipse',{x:400,y:200,width:120,height:80,text:'Target'});return {doc,a,b};}

test('DOM simulation: hover and selection reveal twelve distinct actionable connection points without replacing resize handles',()=>simulated(async({$,open,objects,event,select})=>{
 const {doc,a}=connectionFixture();await open(doc);assert.equal($('connection-overlay').children.length,0);
 event(objects()[0],'pointermove');assert.equal($('connection-overlay').querySelectorAll('[data-connect-port]').length,12);
 const port=portNode($,a,'right');assert.equal(port.getAttribute('role'),'button');assert.equal(port.getAttribute('tabindex'),'0');assert.match(port.getAttribute('aria-label'),/right connection point: Source/);
 select(objects()[0]);assert.equal($('selection-overlay').querySelectorAll('[data-resize]').length,8);const resize=$('selection-overlay').querySelector('[data-resize=e]');assert.ok(portPointer(portNode($,a,'right')).clientX>Number(resize.getAttribute('x'))+Number(resize.getAttribute('width')));
 event($('diagram-canvas'),'pointerleave');assert.equal($('connection-overlay').querySelectorAll('[data-connect-port]').length,12,'selected ports stay visible');
}));

for(const route of ['straight','orthogonal','curved'])test(`DOM simulation: dragging fixed connection points creates one ${route} connector, keeps anchors and one undo step`,()=>simulated(async({$,open,objects,select,event,save,command,edit})=>{
 const {doc,a,b}=connectionFixture();await open(doc);select(objects()[0]);$('connector-route').value=route;
 const start=portNode($,a,'right'),from=portPointer(start);event(start,'pointerdown',from);assert.equal($('diagram-canvas').hasPointerCapture(1),true);
 assert.equal($('connection-overlay').querySelectorAll('[data-connect-port]').length,26);const to=portPointer(portNode($,b,'left'));
 event($('diagram-canvas'),'pointermove',to);assert.ok($('connection-overlay').querySelector('[data-connection-preview]'));assert.ok(portNode($,b,'left').classList.contains('connection-target'));assert.deepEqual(await save(),doc,'preview must not touch raw document');
 event($('diagram-canvas'),'pointerup',to);assert.equal($('diagram-canvas').hasPointerCapture(1),false);assert.equal($('connection-overlay').querySelector('[data-connection-preview]'),null);
 const result=await save(),line=result.stage.objects.find(o=>o.graphic?.type==='Line');assert.ok(line);assert.equal(line.gluffyConnector.route,route);assert.equal(line.gluffyConnector.startPort,'right');assert.equal(line.gluffyConnector.endPort,'left');assert.equal(line.constraints.startConstraint.StartPositionConstraint.nodeId,a);assert.equal(line.constraints.endConstraint.EndPositionConstraint.nodeId,b);
 command('undo');assert.deepEqual(await save(),doc,'one undo removes entire gesture');command('redo');assert.deepEqual(await save(),result);
 select(objects().find(n=>n.dataset.objectId===String(b)));edit('shape-y',300);const moved=await save(),movedLine=moved.stage.objects.find(o=>o.id===line.id);assert.equal(movedLine.gluffyConnector.endPort,'left');const {getConnector,portPosition}=await import('../src/connectors.js');assert.deepEqual(getConnector(moved,line.id).points.at(-1),portPosition(moved,b,'left'));
}));

for(const cancel of ['escape','pointercancel','lostpointercapture','blur','empty','source','tool'])test(`DOM simulation: ${cancel} cancels a connection gesture with no mutation or undo entry`,()=>simulated(async({win,$,open,objects,select,event,key,save})=>{
 const {doc,a,b}=connectionFixture();await open(doc);select(objects()[0]);const start=portNode($,a,'right'),from=portPointer(start);event(start,'pointerdown',from);const to=portPointer(portNode($,b,'left'));event($('diagram-canvas'),'pointermove',to);
 if(cancel==='escape')key($('diagram-canvas'),'Escape');else if(cancel==='blur')win.dispatchEvent(new win.Event('blur'));else if(cancel==='empty')event($('diagram-canvas'),'pointerup',{clientX:800,clientY:600});else if(cancel==='source')event($('diagram-canvas'),'pointerup',from);else if(cancel==='tool')$('select-tool').click();else event($('diagram-canvas'),cancel,to);
 assert.deepEqual(await save(),doc);assert.equal($('undo').disabled,true);assert.equal($('connection-overlay').querySelector('[data-connection-preview]'),null);assert.equal($('diagram-canvas').hasPointerCapture(1),false);
 event($('diagram-canvas'),'pointerup',to);assert.deepEqual(await save(),doc,'late pointerup cannot create a connection');
}));

for(const keyboard of [false,true])test(`DOM simulation: ${keyboard?'keyboard':'click'} activation can connect exact ports without dragging`,()=>simulated(async({$,open,objects,select,event,key,save})=>{
 const {doc,a,b}=connectionFixture();await open(doc);select(objects()[0]);
 for(const [id,name]of [[a,'bottom'],[b,'top']]){const port=portNode($,id,name);if(keyboard){port.focus();key(port,'Enter');key(port,'Enter',{repeat:true});}else{const p=portPointer(port);event(port,'pointerdown',p);event($('diagram-canvas'),'pointerup',p);}}
 const result=await save(),line=result.stage.objects.find(o=>o.graphic?.type==='Line');assert.ok(line);assert.equal(line.gluffyConnector.startPort,'bottom');assert.equal(line.gluffyConnector.endPort,'top');assert.equal($('connect-tool').getAttribute('aria-pressed'),'false');
}));

test('DOM simulation: other pointers cannot replace, move, complete or cancel a captured connection',()=>simulated(async({$,open,objects,select,event,save})=>{
 const {doc,a,b}=connectionFixture();await open(doc);select(objects()[0]);const start=portNode($,a,'right');event(start,'pointerdown',portPointer(start));const to=portPointer(portNode($,b,'left'));
 event(portNode($,b,'left'),'pointerdown',{...to,pointerId:2});event($('diagram-canvas'),'pointermove',{...to,pointerId:2});event($('diagram-canvas'),'pointerup',{...to,pointerId:2});event($('diagram-canvas'),'pointercancel',{...to,pointerId:2});assert.equal($('diagram-canvas').hasPointerCapture(1),true);assert.deepEqual(await save(),doc);
 event($('diagram-canvas'),'pointermove',to);event($('diagram-canvas'),'pointerup',to);assert.equal((await save()).stage.objects.length,3);
}));

test('DOM simulation: locked, text, hidden and unsupported shapes are not connection drop targets',()=>simulated(async({$,open,objects,select,event,save})=>{
 const {doc,a,b}=connectionFixture();doc.stage.objects.find(o=>o.id===b).lockShape=true;addShape(doc,'text',{x:400,y:400});const hidden=addShape(doc,'rect',{x:700,y:100});doc.stage.objects.find(o=>o.id===hidden).hidden=true;doc.stage.objects.push({id:999,x:600,y:100,width:100,height:100,uid:'unknown.stencil',graphic:{type:'Unknown'},children:[]});await open(doc);select(objects()[0]);const start=portNode($,a,'right');event(start,'pointerdown',portPointer(start));assert.equal($('connection-overlay').querySelectorAll('[data-connect-port]').length,13);event($('diagram-canvas'),'pointermove',{clientX:400,clientY:240});event($('diagram-canvas'),'pointerup',{clientX:400,clientY:240});assert.deepEqual(await save(),doc);
}));

test('DOM simulation: rotated group ports attach the group without flattening or targeting children',()=>simulated(async({$,open,objects,select,event,save})=>{
 const {doc,a,b}=connectionFixture(),ops=await import('../src/operations.js'),ports=await import('../src/connectors.js');const extra=addShape(doc,'rect',{x:120,y:220,width:80,height:40}),group=ops.groupObjects(doc,[a,extra]);ops.rotateObjects(doc,[group],45);await open(doc);select(objects().find(n=>n.dataset.objectId===String(a)));assert.ok(portNode($,group,'right'));assert.equal(portNode($,a,'right'),undefined);
 const start=portNode($,group,'right');event(start,'pointerdown',portPointer(start));const to=portPointer(portNode($,b,'left'));event($('diagram-canvas'),'pointermove',to);event($('diagram-canvas'),'pointerup',to);const message=$('toast').textContent,result=await save(),line=result.stage.objects.find(o=>o.graphic?.type==='Line');assert.ok(line,message);assert.equal(line.constraints.startConstraint.StartPositionConstraint.nodeId,group);assert.deepEqual(ports.getConnector(result,line.id).points[0],ports.portPosition(result,group,'right'));assert.deepEqual(result.stage.objects.find(o=>o.id===group),doc.stage.objects.find(o=>o.id===group));
}));

test('DOM simulation: changing the document during a connection cancels before committing unrelated edits',()=>simulated(async({$,open,objects,select,event,save,command})=>{
 const {doc,a,b}=connectionFixture();await open(doc);select(objects()[0]);event(portNode($,a,'right'),'pointerdown',portPointer(portNode($,a,'right')));const to=portPointer(portNode($,b,'left'));event($('diagram-canvas'),'pointermove',to);command('delete');event($('diagram-canvas'),'pointerup',to);const result=await save();assert.deepEqual(result.stage.objects,doc.stage.objects.filter(o=>o.id!==a));assert.equal($('diagram-canvas').hasPointerCapture(1),false);command('undo');assert.deepEqual(await save(),doc);
}));

test('DOM simulation: explicit center port attaches to the real center and remains fixed after moving',()=>simulated(async({$,open,objects,select,event,save,edit})=>{
 const {doc,a,b}=connectionFixture();await open(doc);select(objects()[0]);assert.equal(portNode($,a,'center'),undefined,'idle view stays uncluttered');const start=portNode($,a,'right');event(start,'pointerdown',portPointer(start));const to=portPointer(portNode($,b,'center'));event($('diagram-canvas'),'pointermove',to);event($('diagram-canvas'),'pointerup',to);
 const message=$('toast').textContent;let result=await save();const line=result.stage.objects.find(o=>o.graphic?.type==='Line');assert.ok(line,message);assert.equal(line.gluffyConnector.endPort,'center');select(objects().find(n=>n.dataset.objectId===String(b)));edit('shape-y',350);result=await save();const {getConnector,portPosition}=await import('../src/connectors.js');assert.deepEqual(getConnector(result,line.id).points.at(-1),portPosition(result,b,'center'));
}));

test('DOM simulation: drag uses the inverse canvas transform after zoom and pan',()=>simulated(async({$,open,objects,select,event,save})=>{
 const {doc,a,b}=connectionFixture();await open(doc);select(objects()[0]);$('zoom-out').click();$('zoom-out').click();
 const scale=.5,offset={x:80,y:40};$('diagram-canvas').getScreenCTM=()=>({a:scale,b:0,c:0,d:scale,e:offset.x,f:offset.y,inverse(){return{a:1/scale,b:0,c:0,d:1/scale,e:-offset.x/scale,f:-offset.y/scale};}});
 const screen=n=>{const p=portPointer(n);return{clientX:p.clientX*scale+offset.x,clientY:p.clientY*scale+offset.y};};const start=portNode($,a,'bottom');event(start,'pointerdown',screen(start));const to=screen(portNode($,b,'top'));event($('diagram-canvas'),'pointermove',to);event($('diagram-canvas'),'pointerup',to);const result=await save(),line=result.stage.objects.find(o=>o.graphic?.type==='Line');assert.equal(line.gluffyConnector.startPort,'bottom');assert.equal(line.gluffyConnector.endPort,'top');
}));

test('DOM simulation: line tool buttons and shortcuts select routes, expose ports, and keep curved available',()=>simulated(async({$,open,event,key})=>{
 const {doc}=connectionFixture();await open(doc);$('straight-line-tool').click();assert.equal($('straight-line-tool').getAttribute('aria-pressed'),'true');assert.equal($('connect-tool').getAttribute('aria-pressed'),'false');assert.equal($('connector-route').value,'straight');assert.equal($('connection-overlay').querySelectorAll('[data-connect-port]').length,26);
 $('connect-tool').click();assert.equal($('connector-route').value,'orthogonal');assert.equal($('connect-tool').getAttribute('aria-pressed'),'true');assert.equal($('straight-line-tool').getAttribute('aria-pressed'),'false');
 key($('canvas-viewport'),'6',{ctrlKey:true});assert.equal($('connector-route').value,'straight');key($('canvas-viewport'),'3',{metaKey:true});assert.equal($('connector-route').value,'orthogonal');
 $('line-route').value='curved';event($('line-route'),'input');event($('line-route'),'change');assert.equal($('connector-route').value,'curved');assert.equal($('connect-tool').getAttribute('aria-pressed'),'true');key($('canvas-viewport'),'Escape');assert.equal($('connect-tool').getAttribute('aria-pressed'),'false');assert.equal($('straight-line-tool').getAttribute('aria-pressed'),'false');
}));

test('DOM simulation: route defaults create rounded connectors while selected route editing stays separate',()=>simulated(async({$,open,objects,select,event,save,command,edit})=>{
 const {doc,a,b}=connectionFixture();await open(doc);edit('line-route','rounded');$('connect-tool').click();select(objects()[0]);select(objects()[1]);let result=await save();const line=result.stage.objects.find(o=>o.graphic?.type==='Line');assert.equal(line.gluffyConnector.route,'orthogonal');assert.equal(line.graphic.Line.cornerRadius,16);assert.equal($('connector-route').value,'rounded');const before=result;
 $('connect-tool').click();edit('line-route','curved');assert.deepEqual(await save(),before,'New connection default does not edit the selected line');$('select-tool').click();edit('line-route','curved');result=await save();assert.equal(result.stage.objects.length,3);assert.equal(result.stage.objects.find(o=>o.id===line.id).gluffyConnector.route,'curved');assert.deepEqual(result.stage.objects.find(o=>o.id===line.id).constraints,line.constraints);command('undo');assert.deepEqual(await save(),before);select(objects().find(o=>o.dataset.objectId===String(line.id)));
 edit('line-route','orthogonal');result=await save();assert.equal(result.stage.objects.find(o=>o.id===line.id).graphic.Line.cornerRadius,0);assert.equal($('connector-route').value,'curved','Editing preserves the new connection default');
}));

test('DOM simulation: hover connection handles remain reachable across the gap outside an unselected shape',()=>simulated(async({$,open,objects,event,save})=>{
 const {doc,a,b}=connectionFixture();await open(doc);event(objects()[0],'pointermove',{clientX:219,clientY:140});assert.ok(portNode($,a,'right'));
 const start=portPointer(portNode($,a,'right'));for(let x=221;x<start.clientX;x+=2){event($('page-background'),'pointermove',{clientX:x,clientY:140});assert.ok(portNode($,a,'right'),'port remains visible over the stem corridor');}
 event(portNode($,a,'right'),'pointerdown',start);const to=portPointer(portNode($,b,'left'));event($('diagram-canvas'),'pointermove',to);event($('diagram-canvas'),'pointerup',to);assert.equal((await save()).stage.objects.length,3);
}));

async function labelFixture(){const {connectShapes}=await import('../src/connectors.js');const doc=createDocument(),a=addShape(doc,'rect',{x:0,y:100,width:100,height:60,text:'A'}),b=addShape(doc,'rect',{x:500,y:100,width:100,height:60,text:'B'});return {doc,a,b,id:connectShapes(doc,a,b,{route:'straight',startPort:'right',endPort:'left'})};}
async function lineLabels(doc,id){const {getConnector}=await import('../src/connectors.js'),{connectorLabels}=await import('../src/connector-labels.js');return connectorLabels(getConnector(doc,id));}

test('DOM simulation: double-click creates independent connector labels at clicked path positions',()=>simulated(async({$,q,event,open,save})=>{
 const {doc,id}=await labelFixture();await open(doc);
 for(const [x,text]of [[180,'Yes'],[420,'No']]){event(q(`[data-object-id="${id}"] path`),'dblclick',{clientX:x,clientY:130});assert.equal($('inline-editor').hidden,false);assert.equal($('inline-editor').getAttribute('aria-label'),'Edit connector label');$('inline-editor').innerHTML=`<p>${text}</p>`;completeText($);}
 const saved=await save(),labels=await lineLabels(saved,id);assert.deepEqual(labels.map(l=>l.text),['Yes','No']);assert.ok(Math.abs(labels[0].position-.2)<1e-8);assert.ok(Math.abs(labels[1].position-.8)<1e-8);assert.equal(q(`[data-object-id="${id}"]`).querySelectorAll('[data-connector-label]').length,2);assert.match(q(`[data-object-id="${id}"]`).getAttribute('aria-label'),/Yes; No/);
 await open(saved,'Labels.gluffy');assert.equal(q(`[data-object-id="${id}"]`).querySelectorAll('[data-connector-label]').length,2);
}));
test('DOM simulation: label edits preserve other labels and are one undo step',()=>simulated(async({$,q,event,open,save,command})=>{
 const {doc,id}=await labelFixture(),{setConnectorLabel}=await import('../src/connector-labels.js');setConnectorLabel(doc,id,{position:.2,html:'Yes'});const second=setConnectorLabel(doc,id,{position:.8,html:'No'});await open(doc);event(q(`[data-connector-label="${second}"] rect`),'dblclick');$('inline-editor').innerHTML='<b>Maybe</b>';completeText($);assert.deepEqual((await lineLabels(await save(),id)).map(l=>l.text),['Yes','Maybe']);command('undo');assert.deepEqual(await save(),doc);command('redo');assert.deepEqual((await lineLabels(await save(),id)).map(l=>l.text),['Yes','Maybe']);
}));
test('DOM simulation: native click targets survive pointerup and capture starts only after dragging',()=>simulated(async({$,q,event,open})=>{
 const {doc,id}=await labelFixture();await open(doc);const path=q(`[data-object-id="${id}"] path`);event(path,'pointerdown',{clientX:180,clientY:130});assert.equal($('diagram-canvas').hasPointerCapture(1),false);event(path,'pointerup',{clientX:180,clientY:130});assert.equal(path.isConnected,true);assert.equal(q(`[data-object-id="${id}"] path`),path);
 event(path,'pointerdown',{clientX:180,clientY:130});event(path,'pointermove',{clientX:200,clientY:150});assert.equal($('diagram-canvas').hasPointerCapture(1),true);event($('diagram-canvas'),'pointerup',{clientX:200,clientY:150});assert.equal($('diagram-canvas').hasPointerCapture(1),false);
}));
test('DOM simulation: F2 down and up edits once, repeated keydown does not restart editing',()=>simulated(async({$,q,key,event,open,select,save})=>{
 const {doc,id}=await labelFixture();await open(doc);select(q(`[data-object-id="${id}"]`));key(q(`[data-object-id="${id}"]`),'F2');assert.equal($('inline-editor').hidden,false);$('inline-editor').innerHTML='<p>Pending</p>';event($('inline-editor'),'keyup',{key:'F2'});key($('inline-editor'),'F2',{repeat:true});assert.equal($('inline-editor').innerHTML,'<p>Pending</p>');assert.equal($('undo').disabled,true);key($('inline-editor'),'Enter',{ctrlKey:true});assert.equal((await lineLabels(await save(),id))[0].text,'Pending');
}));
test('DOM simulation: Escape and blank new labels leave no record or history; canvas click commits',()=>simulated(async({$,q,key,event,open,select,command,save})=>{
 const {doc,id}=await labelFixture();await open(doc);select(q(`[data-object-id="${id}"]`));command('add-line-label');$('inline-editor').innerHTML='<p>Cancelled</p>';key($('inline-editor'),'Escape');assert.deepEqual(await save(),doc);assert.equal($('undo').disabled,true);command('add-line-label');$('inline-editor').innerHTML='<p><br></p>';completeText($);assert.deepEqual(await save(),doc);assert.equal($('undo').disabled,true);command('add-line-label');$('inline-editor').innerHTML='<p>Committed</p>';event($('page-background'),'pointerdown');event($('page-background'),'pointerup');assert.equal((await lineLabels(await save(),id))[0].text,'Committed');
}));
test('DOM simulation: label list buttons edit the named label and export includes all labels',()=>simulated(async({$,q,open,select,save,command,downloads})=>{
 const {doc,id}=await labelFixture(),{setConnectorLabel}=await import('../src/connector-labels.js');setConnectorLabel(doc,id,{html:'First',position:.2});const second=setConnectorLabel(doc,id,{html:'Second',position:.8});await open(doc);select(q(`[data-object-id="${id}"]`));q(`[data-edit-connector-label="${second}"]`).click();assert.match($('inline-editor').textContent,/Second/);$('inline-editor').innerHTML='<i>Alternate</i>';completeText($);assert.deepEqual((await lineLabels(await save(),id)).map(l=>l.text),['First','Alternate']);command('export');$('export-format').value='svg';$('export-area').value='selection';$('perform-export').click();await settle();const markup=await downloads.at(-1).blob.text();assert.match(markup,/First/);assert.match(markup,/Alternate/);assert.doesNotMatch(markup,/data-connector-label/);
}));
test('DOM simulation: hidden individual labels stay out of canvas and SVG while data survives',()=>simulated(async({$,q,open,command,downloads,save})=>{
 const {doc,id}=await labelFixture(),{setConnectorLabel}=await import('../src/connector-labels.js');setConnectorLabel(doc,id,{html:'Shown'});setConnectorLabel(doc,id,{html:'HiddenSecret'});setConnectorLabel(doc,id,{html:'LayerSecret'});const raw=doc.stage.objects.find(o=>o.id===id);raw.children[1].hidden=true;raw.children[2].layerId='hidden-labels';doc.stage.layers.push({guid:'hidden-labels',visible:false});await open(doc);assert.equal(q(`[data-object-id="${id}"]`).querySelectorAll('[data-connector-label]').length,1);assert.doesNotMatch(q(`[data-object-id="${id}"]`).textContent,/HiddenSecret|LayerSecret/);command('export');$('export-format').value='svg';$('perform-export').click();await settle();assert.doesNotMatch(await downloads.at(-1).blob.text(),/HiddenSecret|LayerSecret/);assert.deepEqual(await save(),doc);
}));
test('DOM simulation: malformed imported label cannot throw from editor or overwrite its data',()=>simulated(async({$,q,event,open,select,key,save})=>{
 const {doc,id}=await labelFixture(),{setConnectorLabel}=await import('../src/connector-labels.js');const labelId=setConnectorLabel(doc,id,{html:'Keep'});doc.stage.objects.find(o=>o.id===id).children[0].graphic.Text.html='x'.repeat(100001);await open(doc);select(q(`[data-object-id="${id}"]`));key(q(`[data-object-id="${id}"]`),'F2');assert.equal($('inline-editor').hidden,true);assert.match($('toast').textContent,/cannot be edited safely/);assert.deepEqual(await save(),doc);
}));
test('DOM simulation: locked connector labels reject editing',()=>simulated(async({$,q,event,open,select,key,command,save})=>{
 const {doc,id}=await labelFixture(),{setConnectorLabel}=await import('../src/connector-labels.js');const labelId=setConnectorLabel(doc,id,{html:'Locked'});doc.stage.objects.find(o=>o.id===id).children[0].lockShape=true;await open(doc);select(q(`[data-object-id="${id}"]`));event(q(`[data-connector-label="${labelId}"] rect`),'dblclick');assert.equal($('inline-editor').hidden,true);assert.deepEqual(await save(),doc);
}));
test('DOM simulation: Find matches a second connector label',()=>simulated(async({q,open,command,selected})=>{
 const {doc,id}=await labelFixture(),{setConnectorLabel}=await import('../src/connector-labels.js');setConnectorLabel(doc,id,{html:'First'});setConnectorLabel(doc,id,{html:'Find second'});await open(doc);globalThis.prompt=()=> 'Find second';command('find');assert.deepEqual(selected().map(n=>n.dataset.objectId),[String(id)]);
}));


test('DOM simulation: hidden first label is omitted from title, accessible name and export',()=>simulated(async({$,q,open,command,downloads})=>{
 const {doc,id}=await labelFixture(),{setConnectorLabel}=await import('../src/connector-labels.js');setConnectorLabel(doc,id,{html:'HiddenFirst'});setConnectorLabel(doc,id,{html:'VisibleSecond'});doc.stage.objects.find(o=>o.id===id).children[0].hidden=true;await open(doc);let node=q(`[data-object-id="${id}"]`);assert.doesNotMatch(node.outerHTML,/HiddenFirst/);assert.match(node.getAttribute('aria-label'),/VisibleSecond/);command('export');$('export-format').value='svg';$('perform-export').click();await settle();assert.doesNotMatch(await downloads.at(-1).blob.text(),/HiddenFirst/);
}));
test('DOM simulation: stale label editor cannot overwrite another document with reused object IDs',()=>simulated(async({$,q,event,open,save})=>{
 const first=await labelFixture();await open(first.doc);event(q(`[data-object-id="${first.id}"] path`),'dblclick',{clientX:180,clientY:130});$('inline-editor').innerHTML='<p>Stale text</p>';const second=await labelFixture();second.doc.metadata.title='Another document';await open(second.doc);completeText($);assert.deepEqual(await save(),second.doc);assert.equal($('undo').disabled,true);
}));

for(const background of ['#ffffff','#f3d5b5','none'])test(`DOM simulation: connector text overlays its line without a painted background on ${background}`,()=>simulated(async({win,$,q,event,open,select,command,save,downloads})=>{
 const {doc,id}=await labelFixture(),{setConnectorLabel}=await import('../src/connector-labels.js');doc.stage.background=background;
 const labelId=setConnectorLabel(doc,id,{html:'<b>Overlay</b>',position:.5});await open(doc);
 const label=()=>q(`[data-connector-label="${labelId}"]`),hit=()=>label().querySelector('[data-label-background]');
 assert.equal(hit().getAttribute('fill'),'none','The label target must never paint over its line');assert.equal(hit().getAttribute('pointer-events'),'all','Transparent labels keep a usable hit target');
 const path=q(`[data-object-id="${id}"] [data-connector-visible]`).getAttribute('d');assert.match(label().textContent,/Overlay/);assert.equal(label().querySelector('text').getAttribute('font-weight'),'bold');assert.deepEqual(await save(),doc);
 event(hit(),'dblclick');assert.equal($('inline-editor').hidden,false);$('inline-editor').innerHTML='Changed';completeText($);assert.match(label().textContent,/Changed/);assert.equal(hit().getAttribute('fill'),'none');command('undo');assert.deepEqual(await save(),doc);
 select(q(`[data-object-id="${id}"]`));command('export');$('export-format').value='svg';$('export-area').value='selection';$('perform-export').click();await settle();
 const output=new win.DOMParser().parseFromString(await downloads.at(-1).blob.text(),'image/svg+xml'),exported=output.querySelector('.connector-label');assert.ok(exported);assert.match(exported.textContent,/Overlay/);for(const rect of exported.querySelectorAll('rect'))assert.equal(rect.getAttribute('fill'),'none');assert.ok([...output.querySelectorAll('path')].some(el=>el.getAttribute('d')===path));assert.deepEqual(await save(),doc);
}));

for(const blank of ['<p><br></p>', '<div><br></div>', '<p></p><p></p>', '<p> &nbsp; &#160; \t</p>'])test(`DOM simulation: cleared connector label ${JSON.stringify(blank)} leaves no line gap and supports undo`,()=>simulated(async({$,q,event,open,select,command,save,downloads})=>{
 const {doc,id}=await labelFixture(),{setConnectorLabel}=await import('../src/connector-labels.js');
 const labelId=setConnectorLabel(doc,id,{html:'<b>Remove me</b>',position:.7});
 const original=doc.stage.objects.find(o=>o.id===id).children[0];original.vendor={keep:true};original.gluffyConnectorLabel.offset={x:11,y:20};
 const line=()=>q(`[data-object-id="${id}"]`);
 await open(doc);const path=line().querySelector('[data-connector-visible]').getAttribute('d');
 event(q(`[data-connector-label="${labelId}"] rect`),'dblclick');$('inline-editor').innerHTML=blank;completeText($);
 assert.equal(line().querySelectorAll('[data-connector-label], [data-label-background]').length,0,'Empty rich text must not cover the connector');
 assert.equal(line().querySelector('[data-connector-visible]').getAttribute('d'),path);
 const cleared=await save(),label=(await lineLabels(cleared,id))[0];assert.equal(label.id,labelId);assert.equal(label.text.trim(),'');assert.deepEqual({...label.raw,graphic:original.graphic},original);
 command('export');$('export-format').value='svg';$('perform-export').click();await settle();assert.doesNotMatch(await downloads.at(-1).blob.text(),/class="connector-label"/);
 command('undo');assert.deepEqual(await save(),doc);assert.match(q(`[data-connector-label="${labelId}"]`).textContent,/Remove me/);
 command('redo');assert.equal(line().querySelector('[data-label-background]'),null);assert.deepEqual(await save(),cleared);
 await open(cleared);assert.equal(line().querySelector('[data-label-background]'),null);assert.deepEqual(await save(),cleared);
 select(line());q(`[data-edit-connector-label="${labelId}"]`).click();$('inline-editor').innerHTML='<i>Restored</i>';completeText($);assert.match(q(`[data-connector-label="${labelId}"]`).textContent,/Restored/);assert.equal((await lineLabels(await save(),id)).length,1);
}));

test('DOM simulation: imported whitespace labels remain unchanged and unpainted beside meaningful labels',()=>simulated(async({q,open,save})=>{
 const {doc,id}=await labelFixture(),{setConnectorLabel}=await import('../src/connector-labels.js');
 const visibleId=setConnectorLabel(doc,id,{html:'<b>  Meaningful label  </b>',position:.8}),raw=doc.stage.objects.find(o=>o.id===id),template=structuredClone(raw.children[0]);
 raw.children.unshift(...['<br>', '<p><br></p>', '<p>&nbsp;</p>', '<p>\n\t</p>'].map((html,i)=>({...structuredClone(template),id:100+i,graphic:{...template.graphic,Text:{...template.graphic.Text,html}},vendor:{preserve:i}})));
 await open(doc);const labels=q(`[data-object-id="${id}"]`).querySelectorAll('[data-connector-label]');assert.equal(labels.length,1);assert.equal(labels[0].dataset.connectorLabel,String(visibleId));assert.match(labels[0].textContent,/  Meaningful label  /);assert.deepEqual(await save(),doc);
}));


async function draggableLabelFixture(){const value=await labelFixture(),{setConnectorLabel}=await import('../src/connector-labels.js');return {...value,labelId:setConnectorLabel(value.doc,value.id,{html:'Drag label',position:.5})};}
function dragLabelEvents({$,q,event},labelId,from,to,pointerId=1){const node=q(`[data-connector-label="${labelId}"] rect`);event(node,'pointerdown',{clientX:from[0],clientY:from[1],pointerId});event($('diagram-canvas'),'pointermove',{clientX:to[0],clientY:to[1],pointerId});}

test('DOM simulation: label drag changes anchor and offset without dragging connector, undo restores one step',()=>simulated(async(api)=>{
 const {$,q,event,open,save,command}=api,{doc,id,labelId}=await draggableLabelFixture();await open(doc);const lineBefore=structuredClone(doc.stage.objects.find(o=>o.id===id));dragLabelEvents(api,labelId,[300,130],[400,180]);assert.equal($('diagram-canvas').hasPointerCapture(1),true);event($('diagram-canvas'),'pointerup',{clientX:400,clientY:180});const saved=await save(),line=saved.stage.objects.find(o=>o.id===id),label=(await lineLabels(saved,id))[0];assert.equal(label.position,.75);assert.equal(label.offsetY,50);assert.deepEqual({...line,children:lineBefore.children},lineBefore);assert.equal($('diagram-canvas').hasPointerCapture(1),false);command('undo');assert.deepEqual(await save(),doc);command('redo');assert.equal((await lineLabels(await save(),id))[0].offsetY,50);
}));
for(const cancellation of ['Escape','pointercancel','lostpointercapture','blur'])test(`DOM simulation: label drag ${cancellation} cancels without history`,()=>simulated(async(api)=>{
 const {win,$,event,key,open,save}=api,{doc,labelId}=await draggableLabelFixture();await open(doc);dragLabelEvents(api,labelId,[300,130],[400,200]);if(cancellation==='Escape')key($('diagram-canvas'),'Escape');else if(cancellation==='blur')win.dispatchEvent(new win.Event('blur'));else event($('diagram-canvas'),cancellation);assert.deepEqual(await save(),doc);assert.equal($('undo').disabled,true);assert.equal($('diagram-canvas').hasPointerCapture(1),false);
}));
test('DOM simulation: label click and out-and-back drag are no-ops and preserve double-click editing',()=>simulated(async(api)=>{
 const {$,q,event,open,save}=api,{doc,labelId}=await draggableLabelFixture();await open(doc);const node=q(`[data-connector-label="${labelId}"] rect`);event(node,'pointerdown',{clientX:300,clientY:130});assert.equal($('diagram-canvas').hasPointerCapture(1),false);event(node,'pointerup',{clientX:300,clientY:130});assert.equal(node.isConnected,true);assert.deepEqual(await save(),doc);dragLabelEvents(api,labelId,[300,130],[400,200]);event($('diagram-canvas'),'pointermove',{clientX:300,clientY:130});event($('diagram-canvas'),'pointerup',{clientX:300,clientY:130});assert.deepEqual(await save(),doc);assert.equal($('undo').disabled,true);event(q(`[data-connector-label="${labelId}"] rect`),'dblclick',{clientX:300,clientY:130});assert.equal($('inline-editor').hidden,false);assert.match($('inline-editor').textContent,/Drag label/);
}));
test('DOM simulation: label drag keeps grab offset, permits zoom and preserves repeated drags',()=>simulated(async(api)=>{
 const {$,q,event,open,command,save}=api,{doc,id,labelId}=await draggableLabelFixture();await open(doc);command('zoom-out');dragLabelEvents(api,labelId,[280,125],[330,150]);event($('diagram-canvas'),'pointerup',{clientX:330,clientY:150});let label=(await lineLabels(await save(),id))[0];assert.equal(label.position,.625);assert.equal(label.offsetY,25);dragLabelEvents(api,labelId,[330,150],[380,190]);event($('diagram-canvas'),'pointerup',{clientX:380,clientY:190});label=(await lineLabels(await save(),id))[0];assert.equal(label.position,.75);assert.equal(label.offsetY,65);
}));
test('DOM simulation: label drag ignores another pointer leaving, moving, ending or canceling',()=>simulated(async(api)=>{
 const {$,q,event,open,save}=api,{doc,id,labelId}=await draggableLabelFixture();await open(doc);event(q(`[data-connector-label="${labelId}"] rect`),'pointerdown',{clientX:300,clientY:130,pointerId:7});event($('diagram-canvas'),'pointerleave',{pointerId:8});event($('diagram-canvas'),'pointermove',{clientX:500,clientY:200,pointerId:8});event($('diagram-canvas'),'pointerup',{pointerId:8});event($('diagram-canvas'),'pointercancel',{pointerId:8});event($('diagram-canvas'),'pointermove',{clientX:400,clientY:180,pointerId:7});assert.equal($('diagram-canvas').hasPointerCapture(7),true);event($('diagram-canvas'),'pointerup',{clientX:400,clientY:180,pointerId:7});assert.equal((await lineLabels(await save(),id))[0].offsetY,50);
}));
test('DOM simulation: keyboard label movement preserves label focus and Enter edits that label',()=>simulated(async({win,$,q,key,open,save,command})=>{
 const {doc,id,labelId}=await draggableLabelFixture();await open(doc);let labelNode=q(`[data-connector-label="${labelId}"]`);assert.equal(labelNode.getAttribute('tabindex'),'0');labelNode.focus();key(labelNode,'ArrowRight');labelNode=q(`[data-connector-label="${labelId}"]`);assert.equal(win.document.activeElement,labelNode);key(labelNode,'ArrowUp',{shiftKey:true});let label=(await lineLabels(await save(),id))[0];assert.equal(label.offsetY,-10);assert.ok(Math.abs(label.position-.5025)<1e-8);key(q(`[data-connector-label="${labelId}"]`),'Enter');assert.equal($('inline-editor').hidden,false);key($('inline-editor'),'Escape');command('undo');label=(await lineLabels(await save(),id))[0];assert.equal(label.offsetY,0);
}));
test('DOM simulation: unrelated commit cancels label preview before capturing history',()=>simulated(async(api)=>{
 const {$,event,open,command,save}=api,{doc,id,labelId}=await draggableLabelFixture();await open(doc);dragLabelEvents(api,labelId,[300,130],[400,180]);$('grid-toggle').checked=!$('grid-toggle').checked;event($('grid-toggle'),'change');event($('diagram-canvas'),'pointercancel');let saved=await save();assert.equal((await lineLabels(saved,id))[0].offsetY,0);assert.equal(saved.stage.gridOn,false);command('undo');assert.deepEqual(await save(),doc);
}));
test('DOM simulation: saving during label preview discards the uncommitted drag',()=>simulated(async(api)=>{
 const {$,event,open,save}=api,{doc,labelId}=await draggableLabelFixture();await open(doc);dragLabelEvents(api,labelId,[300,130],[400,180]);assert.deepEqual(await save(),doc);event($('diagram-canvas'),'pointerup',{clientX:400,clientY:180});assert.deepEqual(await save(),doc);assert.equal($('undo').disabled,true);
}));
test('DOM simulation: replacing a document during label drag cannot resurrect or modify old data',()=>simulated(async(api)=>{
 const {$,event,open,save}=api,first=await draggableLabelFixture();await open(first.doc);dragLabelEvents(api,first.labelId,[300,130],[400,180]);const second=await draggableLabelFixture();second.doc.metadata.title='New document';await open(second.doc);event($('diagram-canvas'),'pointermove',{clientX:450,clientY:200});event($('diagram-canvas'),'pointercancel');assert.deepEqual(await save(),second.doc);assert.equal($('undo').disabled,true);
}));
test('DOM simulation: locked labels cannot be dragged or nudged',()=>simulated(async(api)=>{
 const {$,q,event,key,open,save}=api,{doc,id,labelId}=await draggableLabelFixture();doc.stage.objects.find(o=>o.id===id).children[0].lockShape=true;await open(doc);dragLabelEvents(api,labelId,[300,130],[400,180]);event($('diagram-canvas'),'pointerup');q(`[data-connector-label="${labelId}"]`).focus();key(q(`[data-connector-label="${labelId}"]`),'ArrowRight');assert.deepEqual(await save(),doc);
}));

test('DOM simulation: dragged label renders, reopens and exports at the offset location',()=>simulated(async(api)=>{
 const {$,q,event,open,save,command,downloads}=api,{doc,id,labelId}=await draggableLabelFixture();await open(doc);const oldY=Number(q(`[data-connector-label="${labelId}"] rect`).getAttribute('y'));dragLabelEvents(api,labelId,[300,130],[300,190]);event($('diagram-canvas'),'pointerup',{clientX:300,clientY:190});assert.equal(Number(q(`[data-connector-label="${labelId}"] rect`).getAttribute('y')),oldY+60);const saved=await save();await open(saved,'Dragged.gluffy');const rect=q(`[data-connector-label="${labelId}"] rect`);assert.equal(Number(rect.getAttribute('y')),oldY+60);command('export');$('export-format').value='svg';$('perform-export').click();await settle();const xml=await downloads.at(-1).blob.text();assert.ok(xml.includes(`y="${oldY+60}"`));assert.match(xml,/Drag label/);assert.deepEqual(await save(),saved);
}));
test('DOM simulation: Shift label drag constrains movement without changing another label',()=>simulated(async(api)=>{
 const {$,q,event,open,save}=api,{doc,id,labelId}=await draggableLabelFixture(),{setConnectorLabel}=await import('../src/connector-labels.js');setConnectorLabel(doc,id,{html:'Stay here',position:.8});const before=structuredClone((await lineLabels(doc,id))[1]);await open(doc);event(q(`[data-connector-label="${labelId}"] rect`),'pointerdown',{clientX:300,clientY:130});event($('diagram-canvas'),'pointermove',{clientX:400,clientY:150,shiftKey:true});event($('diagram-canvas'),'pointerup',{clientX:400,clientY:150,shiftKey:true});const labels=await lineLabels(await save(),id);assert.equal(labels[0].position,.75);assert.equal(labels[0].offsetY,0);assert.deepEqual(labels[1],before);
}));

test('DOM simulation: pending local-save completion cannot autosave a canceled label preview',()=>simulated(async(api)=>{
 const {win,$,event,open,command,save}=api,{doc,id,labelId}=await draggableLabelFixture();doc.metadata.title='Deferred label '+sequence;await open(doc);const original=MemoryStore.prototype.batch;let release;MemoryStore.prototype.batch=async function(changes){if(!release&&changes.some(c=>c.table==='documents'))await new Promise(resolve=>{release=resolve;});return original.call(this,changes);};
 try{command('save-local');await settle();assert.equal(typeof release,'function');dragLabelEvents(api,labelId,[300,130],[400,180]);release();await settle();event($('diagram-canvas'),'pointercancel');await new Promise(resolve=>win.setTimeout(resolve,600));const drafts=await localWorkspace.listDocuments();for(const draft of drafts){const loaded=await localWorkspace.loadDocument(draft.id);if(loaded.doc.metadata.title===doc.metadata.title&&loaded.doc.stage.objects.some(o=>o.id===id)){const labels=await lineLabels(loaded.doc,id);if(labels[0]?.text==='Drag label')assert.equal(labels[0].offsetY,0);}}assert.deepEqual(await save(),doc);
 }finally{release?.();MemoryStore.prototype.batch=original;}
}));

test('DOM simulation: imported labels without IDs cannot accidentally nudge their connector',()=>simulated(async({$,q,key,open,select,save})=>{
 const {doc,id}=await draggableLabelFixture();delete doc.stage.objects.find(o=>o.id===id).children[0].id;await open(doc);select(q(`[data-object-id="${id}"]`));const label=q('[data-connector-label=""]');assert.equal(label.getAttribute('tabindex'),'-1');label.focus();key(label,'ArrowRight');assert.deepEqual(await save(),doc);
}));


test('DOM simulation: fit diagram includes labels dragged beyond connector bounds',()=>simulated(async(api)=>{
 const {$,q,event,open,command}=api,{doc,labelId}=await draggableLabelFixture();await open(doc);dragLabelEvents(api,labelId,[300,130],[1300,600]);event($('diagram-canvas'),'pointerup',{clientX:1300,clientY:600});command('fit');const [x,y,width,height]=$('diagram-canvas').getAttribute('viewBox').split(' ').map(Number),rect=q(`[data-connector-label="${labelId}"] rect`),right=Number(rect.getAttribute('x'))+Number(rect.getAttribute('width')),bottom=Number(rect.getAttribute('y'))+Number(rect.getAttribute('height'));assert.ok(right<x+width&&bottom<y+height);assert.ok(x<0&&y<100);
}));

function selectInlineRange(win,editor,start,end){
 const walker=win.document.createTreeWalker(editor,4),range=win.document.createRange();let node,offset=0,began=false;
 while((node=walker.nextNode())){if(!began&&start<=offset+node.length){range.setStart(node,start-offset);began=true;}if(end<=offset+node.length){range.setEnd(node,end-offset);break;}offset+=node.length;}
 const selection=win.getSelection();selection.removeAllRanges();selection.addRange(range);win.document.dispatchEvent(new win.Event('selectionchange'));
}
const labelRuns=raw=>parseRichText(raw.children.find(child=>child.graphic?.type==='Text').graphic.Text.html);

test('DOM simulation: selected word font size and colour persist with unknown data and undo as one edit',()=>simulated(async({win,$,open,event,objects,edit,save,command})=>{
 const fixture=createDocument(),id=addShape(fixture,'rect',{text:'Start middle end'}),raw=fixture.stage.objects.find(o=>o.id===id);raw.future={opaque:[1,2]};raw.children[0].future={keep:true};raw.children[0].graphic.Text.html='<p>Start <b>middle</b> end</p>';const before=structuredClone(fixture);
 await open(fixture);event(objects()[0],'dblclick');selectInlineRange(win,$('inline-editor'),6,12);
 for(const [name,value]of [['inline-font','Georgia'],['inline-size',27],['inline-color','#aabbcc']]){$(name).focus();edit(name,value);}
 completeText($);const saved=await save(),runs=labelRuns(saved.stage.objects[0]);
 assert.deepEqual(runs.map(r=>[r.text,r.fontFamily,r.fontSize,r.color,r.bold]),[['Start ','Arial',16,'#314d53',false],['middle','Georgia',27,'#aabbcc',true],[' end','Arial',16,'#314d53',false]]);
 const expected=structuredClone(before);expected.stage.objects[0].children[0].graphic.Text.html=saved.stage.objects[0].children[0].graphic.Text.html;assert.deepEqual(saved,expected);
 command('undo');assert.deepEqual(await save(),before);command('redo');assert.deepEqual(await save(),saved);await open(saved,'Formatted.gluffy');assert.deepEqual(await save(),saved);
}));

test('DOM simulation: contextual formatting changes only the opened connector label and survives export',()=>simulated(async({win,$,q,open,event,edit,save,command,downloads})=>{
 const {doc,id}=await labelFixture(),{setConnectorLabel}=await import('../src/connector-labels.js');setConnectorLabel(doc,id,{html:'First',position:.2});const second=setConnectorLabel(doc,id,{html:'Second label',position:.8});const line=doc.stage.objects.find(o=>o.id===id);line.future={keep:true};line.children[1].future={keep:'second'};
 await open(doc);event(q(`[data-connector-label="${second}"] rect`),'dblclick');selectInlineRange(win,$('inline-editor'),0,6);$('inline-font').focus();edit('inline-font','Verdana');$('inline-size').focus();edit('inline-size',30);$('inline-color').focus();edit('inline-color','#ff0000');completeText($);
 const saved=await save(),labels=(await lineLabels(saved,id)),expected=structuredClone(doc);expected.stage.objects.find(o=>o.id===id).children[1].graphic.Text.html=labels[1].html;assert.deepEqual(saved,expected);assert.equal(parseRichText(labels[1].html)[0].fontFamily,'Verdana');assert.equal(parseRichText(labels[1].html).at(-1).fontSize,16);
 command('export');$('export-format').value='svg';$('export-area').value='selection';$('perform-export').click();await settle();const svg=await downloads.at(-1).blob.text();assert.match(svg,/font-family="Verdana"/);assert.match(svg,/fill="#ff0000"/);command('undo');assert.deepEqual(await save(),doc);
}));

for(const completion of ['Cmd+Enter','Ctrl+Enter','Ctrl+S','canvas','outside focus'])test(`DOM simulation: pending text size commits through ${completion} before native change`,()=>simulated(async({win,$,add,event,key,objects,save,downloads})=>{
 add();event(objects()[0],'dblclick');key($('inline-editor'),'F10',{altKey:true});assert.equal(win.document.activeElement,$('inline-font'));$('inline-size').focus();$('inline-size').value='29';event($('inline-size'),'input');
 if(completion==='Cmd+Enter')key($('inline-size'),'Enter',{metaKey:true});else if(completion==='Ctrl+Enter')key($('inline-size'),'Enter',{ctrlKey:true});else if(completion==='Ctrl+S')key($('inline-size'),'s',{ctrlKey:true});else if(completion==='canvas'){event($('page-background'),'pointerdown');event($('page-background'),'pointerup');}else $('document-name').focus();
 assert.equal($('inline-editor').hidden,true);const saved=completion==='Ctrl+S'?parseGluffy(await downloads.at(-1).blob.text()):await save();assert.ok(labelRuns(saved.stage.objects[0]).every(run=>run.fontSize===29));if(completion==='outside focus')assert.equal(win.document.activeElement,$('document-name'));
}));

test('DOM simulation: Escape from a formatting field cancels pending and applied changes, no-op controls preserve raw markup',()=>simulated(async({$,open,event,objects,edit,key,save})=>{
 const fixture=createDocument();addShape(fixture,'rect',{text:'Cancel'});fixture.stage.objects[0].children[0].graphic.Text.html='<b style="font-family:Custom Font;color:rgb(1, 2, 3);font-size:17.25px">Cancel</b>';await open(fixture);
 event(objects()[0],'dblclick');$('inline-size').focus();edit('inline-size',22);$('inline-color').focus();$('inline-color').value='red';event($('inline-color'),'input');key($('inline-color'),'Escape');assert.deepEqual(await save(),fixture);assert.equal($('undo').disabled,true);
 event(objects()[0],'dblclick');$('inline-font').focus();event($('inline-font'),'change');$('inline-size').focus();event($('inline-size'),'change');$('inline-color').focus();event($('inline-color'),'change');completeText($);assert.deepEqual(await save(),fixture);assert.equal($('undo').disabled,true);
}));

test('DOM simulation: invalid pending inline field blocks completion and remains cancellable',()=>simulated(async({$,add,event,objects,key,save})=>{
 add();const before=await save();event(objects()[0],'dblclick');$('inline-size').focus();$('inline-size').value='600';event($('inline-size'),'input');completeText($);assert.equal($('inline-editor').hidden,false);assert.equal($('inline-size').getAttribute('aria-invalid'),'true');key($('inline-size'),'Escape');assert.deepEqual(await save(),before);
}));

for(const route of ['Ctrl+S','menu Save','local Save'])test(`DOM simulation: ${route} cannot claim a save with invalid pending text formatting`,()=>simulated(async({$,add,event,objects,key,command,downloads})=>{
 add();event(objects()[0],'dblclick');$('inline-size').focus();$('inline-size').value='600';event($('inline-size'),'input');
 if(route==='Ctrl+S')key($('inline-size'),'s',{ctrlKey:true});else command(route==='menu Save'?'save':'save-local');await settle();assert.equal(downloads.length,0);assert.equal($('inline-editor').hidden,false);assert.match($('toast').textContent,/text size/);key($('inline-size'),'Escape');
}));

test('DOM simulation: mixed selected labels are read-only and ordinary formatting never copies text',()=>simulated(async({$,open,objects,select,edit,event,save})=>{
 const fixture=createDocument();addShape(fixture,'rect',{text:'Alpha'});addShape(fixture,'rect',{x:300,text:'Beta'});await open(fixture);select(objects()[0]);select(objects()[1],{shiftKey:true});const before=await save();
 assert.equal($('shape-text').readOnly,true);assert.equal($('shape-text').value,'');assert.equal($('shape-text').placeholder,'Mixed labels');assert.equal($('replace-selected-labels').hidden,false);
 event($('shape-text'),'blur');edit('shape-text','Accidental overwrite');assert.deepEqual(await save(),before);
 edit('text-size',24);const styled=await save();assert.match(styled.stage.objects[0].children[0].graphic.Text.html,/Alpha/);assert.match(styled.stage.objects[1].children[0].graphic.Text.html,/Beta/);
}));

test('DOM simulation: intentional batch replacement is explicit, cancellable, undoable and can clear labels',()=>simulated(async({win,$,open,objects,select,event,command,save})=>{
 const fixture=createDocument();addShape(fixture,'rect',{text:'Alpha'});addShape(fixture,'rect',{x:300,text:'Beta'});fixture.stage.objects[0].future={keep:true};await open(fixture);select(objects()[0]);select(objects()[1],{shiftKey:true});const before=await save();
 $('replace-selected-labels').click();assert.equal($('replace-labels-dialog').open,true);assert.equal(win.document.activeElement,$('replacement-label'));$('replacement-label').value='Cancelled';event($('replacement-label'),'input');event($('replacement-label'),'change');event($('replacement-label'),'blur');assert.deepEqual(await save(),before);$('cancel-replace-labels').click();assert.equal($('replace-labels-dialog').open,false);assert.deepEqual(await save(),before);
 $('replace-selected-labels').click();assert.equal($('replacement-label').value,'');$('replacement-label').value='Escape';event($('replace-labels-dialog'),'cancel');assert.equal($('replace-labels-dialog').open,false);assert.deepEqual(await save(),before);
 $('replace-selected-labels').click();$('replacement-label').value='Shared';$('apply-replacement-label').click();assert.equal($('replace-labels-dialog').open,false);const replaced=await save();for(const raw of replaced.stage.objects)assert.match(raw.children[0].graphic.Text.html,/Shared/);assert.deepEqual(replaced.stage.objects[0].future,{keep:true});assert.equal($('shape-text').value,'Shared');assert.equal($('shape-text').readOnly,true);
 command('undo');assert.deepEqual(await save(),before);command('redo');assert.deepEqual(await save(),replaced);
 select(objects()[0]);select(objects()[1],{shiftKey:true});$('replace-selected-labels').click();$('apply-replacement-label').click();for(const raw of (await save()).stage.objects)assert.ok(!raw.children[0].graphic.Text.html.includes('Shared'));command('undo');assert.deepEqual(await save(),replaced);
}));

test('DOM simulation: selected groups cannot implicitly replace descendant labels',()=>simulated(async({$,add,edit,select,command,event,save})=>{
 const a=add();edit('shape-text','Alpha');add();edit('shape-text','Beta');select(a,{shiftKey:true});command('group');const before=await save();assert.equal($('shape-text').readOnly,true);assert.equal($('replace-selected-labels').hidden,true);assert.match($('shape-text-hint').textContent,/individual object/);edit('shape-text','Overwrite');event($('shape-text'),'blur');assert.deepEqual(await save(),before);
 edit('text-size',24);const group=(await save()).stage.objects[0];assert.match(group.children[0].children[0].graphic.Text.html,/Alpha/);assert.match(group.children[1].children[0].graphic.Text.html,/Beta/);
}));

test('DOM simulation: selection changes discard focused text drafts and stale batch replacements',()=>simulated(async({$,open,objects,select,event,save})=>{
 const fixture=createDocument();addShape(fixture,'rect',{text:'Alpha'});addShape(fixture,'rect',{x:300,text:'Beta'});addShape(fixture,'rect',{x:600,text:'Gamma'});await open(fixture);select(objects()[0]);const before=await save();$('shape-text').focus();$('shape-text').value='Uncommitted';event($('shape-text'),'input');select(objects()[1],{shiftKey:true});assert.equal($('shape-text').value,'');event($('shape-text'),'blur');assert.deepEqual(await save(),before);
 $('replace-selected-labels').click();$('replacement-label').value='Stale';select(objects()[2]);$('apply-replacement-label').click();assert.equal($('replace-labels-dialog').open,false);assert.match($('toast').textContent,/selection or diagram changed/);assert.deepEqual(await save(),before);
}));

test('DOM simulation: batch replacement leaves locked labels unchanged without a partial edit',()=>simulated(async({$,open,objects,select,save})=>{
 const fixture=createDocument();addShape(fixture,'rect',{text:'Alpha'});addShape(fixture,'rect',{x:300,text:'Beta'});fixture.stage.objects[1].children[0].lockShape=true;await open(fixture);select(objects()[0]);select(objects()[1],{shiftKey:true});const before=await save();$('replace-selected-labels').click();$('replacement-label').value='Overwrite';$('apply-replacement-label').click();assert.equal($('replace-labels-dialog').open,true);assert.match($('replace-labels-dialog').querySelector('.dialog-message').textContent,/locked/);assert.deepEqual(await save(),before);$('cancel-replace-labels').click();
}));

test('DOM simulation: File menu owns file actions without duplicate IDs or header controls',()=>simulated(async({$,q})=>{
 const file=q('.menubar > details'),header=q('.app-header'),ids=[...document.querySelectorAll('[id]')].map(node=>node.id);
 assert.equal(file.querySelector('summary').textContent,'File');assert.equal(new Set(ids).size,ids.length);
 assert.equal(header.querySelectorAll('button').length,0);assert.equal($('save-file'),null);
 assert.equal($('save-status').getAttribute('role'),'status');assert.match(file.querySelector('[data-command="save"]').textContent,/Download \.gluffy/);assert.equal(document.querySelectorAll('[data-command="save"]').length,1);
 for(const [id,command]of [['open-file','open'],['import-file','import'],['documents','documents'],['export-svg','export']]){
  assert.ok(file.contains($(id)),id);assert.equal($(id).dataset.command,command);assert.equal(document.querySelectorAll(`[data-command="${command}"]`).length,1);assert.equal($(id).disabled,false);
 }
 assert.equal(q('.actionbar [data-command="export"]'),null);assert.match(file.querySelector('[data-command="save"]').textContent,/Download \.gluffy/);
 assert.equal($('file-input').accept,'.gluffy');assert.match($('import-input').accept,/\.gliffy/);assert.equal($('file-input').hidden,true);assert.equal($('import-input').hidden,true);
}));

test('DOM simulation: File open and import dispatch once, cancel safely and preserve keyboard opening',()=>simulated(async({$,q,add,event,key,save})=>{
 add();const before=await save(),file=q('.menubar > details');let opened=0,imported=0;
 $('file-input').addEventListener('click',()=>opened++);$('import-input').addEventListener('click',()=>imported++);
 for(let i=0;i<2;i++){
  file.open=true;$('open-file').focus();$('open-file').click();assert.equal(file.open,false);assert.equal(opened,i+1);assert.equal(document.activeElement,file.querySelector('summary'));
  event($('file-input'),'cancel');file.open=true;$('import-file').focus();$('import-file').click();assert.equal(file.open,false);assert.equal(imported,i+1);assert.equal(document.activeElement,file.querySelector('summary'));event($('import-input'),'cancel');
 }
 key($('canvas-viewport'),'o',{ctrlKey:true});assert.equal(opened,3);key($('canvas-viewport'),'o',{metaKey:true});assert.equal(opened,4);
 assert.deepEqual(await save(),before);assert.equal($('undo').disabled,false);
}));

test('DOM simulation: File save and shortcuts each download one unchanged native document',()=>simulated(async({$,q,open,key,downloads})=>{
 const fixture=createDocument();addShape(fixture,'rect',{text:'Keep this diagram'});fixture.vendorMetadata={unknown:['retain',42]};await open(fixture,'Menu preservation.gluffy');
 const file=q('.menubar > details'),actions=[()=>{file.open=true;q('.menubar [data-command="save"]').click();assert.equal(file.open,false);},()=>key($('canvas-viewport'),'s',{ctrlKey:true}),()=>key($('canvas-viewport'),'s',{metaKey:true})];
 for(const action of actions){const count=downloads.length;action();assert.equal(downloads.length,count+1);assert.deepEqual(parseGluffy(await downloads.at(-1).blob.text()),fixture);assert.equal(downloads.at(-1).name,'Menu preservation.gluffy');}
}));

test('DOM simulation: File import and native reopen preserve complete document data',()=>simulated(async({$,q,event,save,objects})=>{
 const legacy=JSON.parse(await readFile(new URL('../fixtures/imports/sample.gliffy',import.meta.url),'utf8'));legacy.unknownMenuImport={keep:true};
 const file=q('.menubar > details');file.open=true;$('import-file').click();
 const bytes=new TextEncoder().encode(JSON.stringify(legacy));Object.defineProperty($('import-input'),'files',{configurable:true,value:[{name:'Imported.gliffy',size:bytes.length,arrayBuffer:async()=>bytes.buffer}]});event($('import-input'),'change');await settle();
 const imported=await save();assert.deepEqual(imported,importGliffyDocument(legacy));assert.ok(objects().length>0);
 const nativeBytes=new TextEncoder().encode(serializeGluffy(imported));file.open=true;$('open-file').click();Object.defineProperty($('file-input'),'files',{configurable:true,value:[{name:'Reopened.gluffy',size:nativeBytes.length,arrayBuffer:async()=>nativeBytes.buffer}]});event($('file-input'),'change');await settle();assert.deepEqual(await save(),imported);
}));

test('DOM simulation: File local documents and save-local shortcut remain available after consolidation',()=>simulated(async({$,q,add,event,key,downloads})=>{
 add();$('document-name').value=`File menu ${sequence}`;event($('document-name'),'change');key($('canvas-viewport'),'s',{ctrlKey:true,shiftKey:true});await settle();assert.equal(downloads.length,0);
 const file=q('.menubar > details');let shown=0;const original=$('documents-dialog').showModal;$('documents-dialog').showModal=function(){shown++;original.call(this);};
 for(let i=0;i<2;i++){file.open=true;$('documents').focus();$('documents').click();await settle();assert.equal(file.open,false);assert.equal($('documents-dialog').open,true);assert.equal(shown,i+1);assert.match($('document-list').textContent,new RegExp(`File menu ${sequence}`));$('documents-dialog').close();}
}));

test('DOM simulation: File export and print open existing dialogs without changing document',()=>simulated(async({$,q,add,save,downloads})=>{
 add();const before=await save(),file=q('.menubar > details');file.open=true;$('export-svg').focus();$('export-svg').click();assert.equal(file.open,false);assert.equal($('export-dialog').open,true);
 assert.deepEqual([...$('export-format').options].map(option=>option.value),['svg','png','jpg']);const count=downloads.length;$('perform-export').click();assert.equal(downloads.length,count+1);assert.match(downloads.at(-1).name,/\.svg$/);assert.equal($('export-dialog').open,false);assert.equal(document.activeElement,file.querySelector('summary'));
 file.open=true;q('.menubar [data-command="print"]').click();assert.equal(file.open,false);assert.equal($('print-dialog').open,true);$('print-dialog').close();assert.deepEqual(await save(),before);
}));

for(const focus of ['undo','palette','selection-lock','zoom-in','route-properties','body'])test(`DOM simulation: ${focus} focus cannot trigger canvas edits or tools`,()=>simulated(async({win,$,q,add,key,save,selected})=>{
 add();const before=await save(),selection=selected().map(node=>node.dataset.objectId),target=focus==='palette'?q('[data-shape="process"]'):focus==='route-properties'?$('route-properties').querySelector('summary'):focus==='body'?win.document.body:$(focus);
 target.focus();
 for(const [value,options]of [['ArrowLeft'],['ArrowRight'],['ArrowUp'],['ArrowDown',{shiftKey:true}],['ArrowRight',{ctrlKey:true}],['Delete'],['Backspace'],['F2'],['c'],['v'],['t'],['ContextMenu'],['F10',{shiftKey:true}],['Enter'],[' ']]){
  const opensChoices=focus==='route-properties'&&['ArrowUp','ArrowDown'].includes(value);assert.equal(key(target,value,options).defaultPrevented,opensChoices,`${focus}: ${value} stays scoped to its control`);
  assert.deepEqual(await save(),before,`${focus}: ${value} must not change the diagram`);
  assert.deepEqual(selected().map(node=>node.dataset.objectId),selection);
  assert.equal($('inline-editor').hidden,true);assert.equal($('context-menu').hidden,true);assert.equal($('connect-tool').getAttribute('aria-pressed'),'false');assert.equal($('canvas-viewport').style.cursor,'');
 }
}));

test('DOM simulation: canvas refocus restores editing after toolbar navigation',()=>simulated(async({win,$,add,key,save,objects})=>{
 const node=add(),before=await save();$('undo').focus();key($('undo'),'ArrowRight');assert.deepEqual(await save(),before);
 $('canvas-viewport').focus();key($('canvas-viewport'),'ArrowRight',{shiftKey:true});assert.equal((await save()).stage.objects[0].x,before.stage.objects[0].x+10);
 key($('canvas-viewport'),'F2');assert.equal($('inline-editor').hidden,false);key($('inline-editor'),'Escape');assert.equal(win.document.activeElement,$('canvas-viewport'));
 key($('canvas-viewport'),'Delete');assert.equal(objects().length,0);key($('canvas-viewport'),'z',{ctrlKey:true});assert.equal(objects().length,1);
 const current=objects().find(item=>item.dataset.objectId===node.dataset.objectId);current.focus();key(current,' ');key(current,'Backspace');assert.equal(objects().length,0);key($('canvas-viewport'),'z',{ctrlKey:true});assert.equal(objects().length,1);
 key($('canvas-viewport'),'c');assert.equal($('connect-tool').getAttribute('aria-pressed'),'true');key($('canvas-viewport'),'v');assert.equal($('connect-tool').getAttribute('aria-pressed'),'false');
}));

test('DOM simulation: explicit command accelerators remain available from toolbar focus',()=>simulated(async({$,add,key,objects,downloads})=>{
 add();$('undo').focus();key($('undo'),'z',{ctrlKey:true});assert.equal(objects().length,0);key($('undo'),'z',{ctrlKey:true,shiftKey:true});assert.equal(objects().length,1);
 key(objects()[0],' ');$('undo').focus();key($('undo'),'d',{metaKey:true});assert.equal(objects().length,2);key($('undo'),'s',{ctrlKey:true});assert.equal(downloads.length,1);
}));

test('DOM simulation: all specialist formatting controls survive above the canvas',()=>simulated(async({$,q,add,save})=>{
 add();const before=await save();
 const ids=['shape-text','shape-x','shape-y','shape-width','shape-height','shape-rotation','shape-aspect','shape-fill','shape-stroke','shape-stroke-width','shape-opacity','shape-dash','shape-corner','shape-shadow','shape-gradient','shape-fill-picker','text-font','text-size','text-color','text-align','text-vertical','text-position','text-bold','text-italic','text-underline','line-route','line-start-arrow','line-end-arrow','line-corner-radius','line-hop','connector-label-list'];
 for(const id of ids)assert.ok(q('.actionbar').contains($(id)),id);
 for(const panel of q('.selection-formatting').querySelectorAll('.format-popover')){if(panel.hidden||panel.querySelector('summary').getAttribute('aria-disabled')==='true')continue;panel.querySelector('summary').click();assert.equal(panel.open,true);panel.querySelector('summary').click();assert.equal(panel.open,false);}
 assert.equal(q('.selection-formatting [data-command="duplicate"]'),null);assert.equal(q('.selection-formatting [data-command="align-left"]'),null);assert.deepEqual(await save(),before);
}));

test('DOM simulation: toolbar disclosure keyboard interaction never moves or deletes selected shapes',()=>simulated(async({win,$,add,key,save})=>{
 add();const before=await save(),summary=$('fill-properties').querySelector('summary');
 for(const control of [summary,$('selection-lock')]){control.focus();for(const name of ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Delete','Backspace','c','v','t'])key(control,name);assert.deepEqual(await save(),before);}
 summary.click();$('shape-fill').focus();key($('shape-fill'),'Escape');assert.equal($('fill-properties').open,false);assert.equal(win.document.activeElement,summary);assert.deepEqual(await save(),before);
}));

test('DOM simulation: pending formatting applies before outside selection and cannot leak to another object',()=>simulated(async({$,add,select,objects,event,save})=>{
 const first=add();const second=add('decision');select(first);$('fill-properties').querySelector('summary').click();$('shape-fill').focus();$('shape-fill').value='#abc123';event($('shape-fill'),'input');select(second);
 const output=await save();assert.equal(output.stage.objects.find(o=>String(o.id)===first.dataset.objectId).graphic.Shape.fillColor,'#abc123');assert.notEqual(output.stage.objects.find(o=>String(o.id)===second.dataset.objectId).graphic.Shape.fillColor,'#abc123');assert.equal($('fill-properties').open,false);
}));

test('DOM simulation: Escape cancels an uncommitted formatting field and invalid values block outside actions',()=>simulated(async({win,$,add,event,key,save,downloads,command})=>{
 add();const before=await save(),summary=$('advanced-properties').querySelector('summary');summary.click();$('shape-width').focus();$('shape-width').value='240';event($('shape-width'),'input');key($('shape-width'),'Escape');assert.deepEqual(await save(),before);assert.equal(win.document.activeElement,summary);
 summary.click();$('shape-width').focus();$('shape-width').value='-10';event($('shape-width'),'input');const count=downloads.length;command('save');assert.equal(downloads.length,count);assert.equal($('advanced-properties').open,true);assert.equal($('shape-width').getAttribute('aria-invalid'),'true');key($('shape-width'),'Escape');assert.deepEqual(await save(),before);
}));

test('DOM simulation: mixed formatting stays mixed until edited and writes only the chosen style field',()=>simulated(async({$,add,select,objects,edit,event,save,command})=>{
 const first=add();edit('shape-fill','#112233');$('shape-shadow').checked=true;event($('shape-shadow'),'change');const second=add('decision');select(first,{shiftKey:true});const before=await save();assert.equal($('shape-fill').value,'');assert.equal($('shape-fill').placeholder,'Mixed');assert.equal($('shape-shadow').indeterminate,true);
 $('appearance-properties').querySelector('summary').click();$('appearance-properties').querySelector('summary').click();assert.deepEqual(await save(),before);
 $('shape-shadow').checked=true;event($('shape-shadow'),'change');let after=await save();assert.ok(after.stage.objects.every(o=>o.graphic.Shape.dropShadow===true));assert.deepEqual(after.stage.objects.map(o=>o.graphic.Shape.fillColor),before.stage.objects.map(o=>o.graphic.Shape.fillColor));command('undo');assert.deepEqual(await save(),before);
}));

test('DOM simulation: top bar locks and unlocks objects without touching unsupported data',()=>simulated(async({$,add,save,command})=>{
 add();const before=await save();$('selection-lock').click();assert.equal($('selection-lock').getAttribute('aria-label'),'Unlock selected objects');assert.equal($('properties-form').hidden,false);assert.equal($('text-size').disabled,true);assert.equal($('selection-readonly').hidden,false);assert.equal((await save()).stage.objects[0].lockShape,true);
 $('selection-lock').click();assert.equal($('selection-lock').getAttribute('aria-label'),'Lock selected objects');assert.equal($('properties-form').hidden,false);const expected=structuredClone(before);expected.stage.objects[0].gluffy.style={};assert.deepEqual(await save(),expected);command('undo');assert.equal((await save()).stage.objects[0].lockShape,true);command('undo');assert.deepEqual(await save(),before);
}));

test('DOM simulation: invalid appearance draft survives field-to-field blur and can be corrected',()=>simulated(async({$,add,event,save,downloads,command})=>{
 add();const before=await save();$('appearance-properties').querySelector('summary').click();$('shape-fill').focus();$('shape-fill').value='not-a-colour';event($('shape-fill'),'input');$('shape-stroke').focus();
 assert.equal($('shape-fill').value,'not-a-colour');assert.equal($('shape-fill').dataset.changed,'true');assert.equal($('shape-fill').getAttribute('aria-invalid'),'true');const count=downloads.length;command('save');assert.equal(downloads.length,count);
 $('shape-fill').value='#123abc';event($('shape-fill'),'input');event($('shape-fill'),'change');const after=await save();assert.equal(after.stage.objects[0].graphic.Shape.fillColor,'#123abc');assert.equal(after.stage.objects[0].graphic.Shape.strokeColor,before.stage.objects[0].graphic.Shape.strokeColor);assert.equal($('shape-fill').hasAttribute('aria-invalid'),false);
}));

test('DOM simulation: reverting a draft clears validation and allows later toolbar refresh',()=>simulated(async({$,add,event,command,save})=>{
 add();$('appearance-properties').querySelector('summary').click();$('shape-fill').focus();const original=$('shape-fill').value;$('shape-fill').value='not-a-colour';event($('shape-fill'),'input');$('shape-stroke').focus();assert.equal($('shape-fill').getAttribute('aria-invalid'),'true');
 $('shape-fill').focus();$('shape-fill').value=original;event($('shape-fill'),'input');$('shape-stroke').focus();assert.equal($('shape-fill').dataset.changed,'false');assert.equal($('shape-fill').hasAttribute('aria-invalid'),false);command('theme-selection');assert.equal($('shape-fill').value,'#e3f1ee');assert.equal((await save()).stage.objects[0].graphic.Shape.fillColor,'#e3f1ee');
}));

test('DOM simulation: contextual Line controls preserve arrows radius hops and unrelated imported objects',()=>simulated(async({$,q,open,select,edit,save,command})=>{
 const {doc,id}=await labelFixture();doc.stage.objects.find(o=>o.id===id).future={keep:'line metadata'};await open(doc);select(q(`[data-object-id="${id}"]`));assert.equal($('connector-properties').hidden,false);$('text-properties').querySelector('summary').click();
 for(const [field,value]of [['line-route','orthogonal'],['line-start-arrow','3'],['line-end-arrow','4'],['line-corner-radius',19],['line-hop','arc']])edit(field,value);
 const output=await save(),{getConnector}=await import('../src/connectors.js'),line=getConnector(output,id);assert.deepEqual([line.route,line.startArrow,line.endArrow,line.cornerRadius,line.lineHop],['orthogonal','diamond','circle',19,'arc']);assert.deepEqual(output.stage.objects.filter(o=>o.id!==id),doc.stage.objects.filter(o=>o.id!==id));assert.deepEqual(output.stage.objects.find(o=>o.id===id).future,{keep:'line metadata'});
 for(let i=0;i<5;i++)command('undo');assert.deepEqual(await save(),doc);
}));

test('DOM simulation: Common palette remains small while all libraries and global search stay available',()=>simulated(async({$,q,event})=>{
 assert.equal($('library-category').value,'common');assert.equal($('shape-library').querySelectorAll('[data-shape]').length,15);assert.equal(q('[data-shape="mindmap-central"]'),null);assert.ok($('library-picker').contains($('manage-custom-libraries')));assert.equal($('library-picker').tagName,'DIV');
 $('shape-search').value='mindmap-central';event($('shape-search'),'input');assert.ok(q('[data-shape="mindmap-central"]'));assert.equal($('library-category').value,'common');$('shape-search').value='';event($('shape-search'),'input');assert.equal($('shape-library').querySelectorAll('[data-shape]').length,15);
 $('library-category').value='all';event($('library-category'),'change');assert.equal($('library-picker').tagName,'DIV');assert.ok(q('[data-shape="mindmap-central"]'));assert.ok(q('[data-shape="door"]'));assert.ok($('shape-library').querySelectorAll('[data-shape]').length>50);
}));

test('DOM simulation: shape library controls stay open through category changes and dialog dismissal',()=>simulated(async({win,$,q,event,key,objects})=>{
 const picker=$('library-picker'),category=$('library-category'),manage=$('manage-custom-libraries');
 const assertAvailable=()=>{assert.equal(picker.hidden,false);assert.equal(picker.closest('details'),null);assert.equal(picker.querySelector('summary'),null);for(const control of [category,manage]){assert.ok(picker.contains(control));assert.equal(control.hidden,false);assert.equal(control.disabled,false);}};
 assertAvailable();category.focus();
 for(const value of ['containers','common','all','containers']){category.value=value;event(category,'change');assert.equal(category.value,value);assert.equal(win.document.activeElement,category);assertAvailable();}
 q('[data-shape="table"]').click();assert.equal(objects().length,1);assertAvailable();
 manage.click();await settle();assert.equal($('custom-libraries-dialog').open,true);$('close-custom-libraries').click();assert.equal($('custom-libraries-dialog').open,false);assertAvailable();
 event($('canvas-viewport'),'pointerdown');key($('canvas-viewport'),'Escape');assertAvailable();
}));

test('DOM simulation: View owns checked drawing options without changing document on open',()=>simulated(async({$,q,event,save,command})=>{
 const before=await save();for(const id of ['grid-toggle','snap-toggle','guides-toggle']){assert.ok($(id).closest('.menubar details'));assert.equal($(id).closest('.inline-toggle'),null);assert.equal($(id).closest('details').querySelector('summary').textContent,'View');}
 const view=$('grid-toggle').closest('details');view.open=true;assert.deepEqual(await save(),before);$('grid-toggle').checked=false;event($('grid-toggle'),'change');assert.equal((await save()).stage.gridOn,false);command('undo');assert.equal($('grid-toggle').checked,true);assert.deepEqual(await save(),before);
}));

test('DOM simulation: Advanced keeps exact controls and specialist tools are contextual',()=>simulated(async({$,q,add,save})=>{
 add();assert.ok($('advanced-properties').contains($('shape-x')));for(const id of ['shape-opacity','shape-shadow','shape-gradient','text-position','text-vertical','line-corner-radius','line-hop'])assert.ok($('advanced-properties').contains($(id)),id);assert.equal($('advanced-properties').open,false);assert.equal($('specialist-properties'),null);
 add('table');assert.equal($('specialist-properties'),null);assert.equal($('edit-table-data'),null);assert.equal($('edit-chart-data'),null);const before=await save();assert.deepEqual(await save(),before);
}));

test('DOM simulation: removed interactive authoring is absent and imported actions remain inert',()=>simulated(async({win,$,q,event,key,open,select,objects,save,edit,command})=>{
 for(const id of ['preview-toggle','reset-preview','interaction-popup','preview-sidebar','layer-actions-editor','shape-link','shape-note','layer-link-dialog','link-selection-layers'])assert.equal($(id),null,id);
 assert.equal(q('[data-command="link-layers"]'),null);
 const fixture=createDocument(),id=addShape(fixture,'rect',{text:'Imported action'}),hidden=addShape(fixture,'rect',{text:'Hidden'});
 fixture.stage.layers.push({guid:'detail',name:'Details',visible:false,locked:false});fixture.stage.objects.find(o=>o.id===hidden).layerId='detail';
 fixture.stage.objects[0].gluffy={note:'<img src=x onerror=bad()>Note',layerActions:[{type:'show',layerId:'detail'},{type:'popup-note'}],future:{keep:true}};fixture.stage.objects[0].linkMap=[{native:{keep:true}}];
 const opened=[];win.open=(...args)=>opened.push(args);await open(fixture);select(objects()[0]);event(objects()[0],'click');key(objects()[0],' ');
 assert.equal(objects().length,1);assert.equal(q('.interaction-popup'),null);assert.equal(q('img[src="x"]'),null);assert.deepEqual(opened,[]);assert.deepEqual(await save(),fixture);
 edit('shape-fill','#aabbcc');const changed=await save();assert.deepEqual(changed.stage.objects[0].gluffy.layerActions,fixture.stage.objects[0].gluffy.layerActions);assert.deepEqual(changed.stage.objects[0].linkMap,fixture.stage.objects[0].linkMap);
 command('undo');assert.deepEqual(await save(),fixture);
}));

for(const kind of ['shape','locked','unsupported','connector'])test(`DOM simulation: explicit Open link safely opens imported ${kind} without changing its document`,()=>simulated(async({win,$,q,event,key,open,objects,save})=>{
 const fixture=createDocument(),a=addShape(fixture,'rect',{text:'Imported link'});let raw=fixture.stage.objects[0];
 if(kind==='locked')raw.lockShape=true;
 if(kind==='unsupported')raw.graphic.Shape.tid='unknown-vendor-stencil';
 if(kind==='connector'){const b=addShape(fixture,'rect',{x:400,text:'Destination'}),id=addConnector(fixture,a,b);raw=fixture.stage.objects.find(o=>o.id===id);}
 const text=raw.children.find(o=>o.graphic?.type==='Text');
 if(text)text.graphic.Text.html='<p><a href="https://example.com/imported?a=1&amp;b=2">Imported link</a></p>';
 else raw.children.push({id:99,x:0,y:0,width:100,height:30,graphic:{type:'Text',Text:{html:'<a href="https://example.com/imported?a=1&amp;b=2">Imported link</a>'}}});
 raw.linkMap={unknown:[{href:'javascript:bad()'}]};const before=structuredClone(fixture),opened=[];win.open=(...args)=>opened.push(args);
 await open(fixture);const node=q(`[data-object-id="${raw.id}"]`);event(node,'click');assert.deepEqual(opened,[]);event(node,'contextmenu');
 const button=[...$('context-menu').children].find(b=>b.textContent==='Open link');assert.ok(button);assert.equal(button.title,'https://example.com/imported?a=1&b=2');
 button.focus();const press=key(button,'Enter');if(!press.defaultPrevented)button.click();assert.deepEqual(opened,[['https://example.com/imported?a=1&b=2','_blank','noopener,noreferrer']]);assert.deepEqual(await save(),before);
}));

test('DOM simulation: unsafe imported links expose no navigation action and remain preserved',()=>simulated(async({win,$,q,event,open,objects,save})=>{
 const opened=[];win.open=(...args)=>opened.push(args);
 for(const link of ['javascript:alert(1)','data:text/html,evil','https://example.com/%0Aevil','mailto:test@example.com','//example.com']){
  const fixture=createDocument();addShape(fixture,'rect',{text:'Unsafe link'});fixture.stage.objects[0].gluffy={link};fixture.stage.objects[0].children[0].graphic.Text.html=`<a href="${link}">Unsafe link</a>`;
  await open(fixture);event(objects()[0],'click');event(objects()[0],'contextmenu');assert.equal([...$('context-menu').children].find(b=>b.textContent==='Open link'),undefined);assert.deepEqual(opened,[]);assert.deepEqual(await save(),fixture);
 }
}));


test('DOM simulation: invalid Text draft blocks explicit batch replacement until corrected',()=>simulated(async({win,$,add,select,event,save})=>{
 const first=add();add('decision');select(first,{shiftKey:true});const before=await save(),summary=$('text-properties').querySelector('summary');summary.click();$('text-size').focus();$('text-size').value='-5';event($('text-size'),'input');$('replace-selected-labels').focus();$('replace-selected-labels').click();
 assert.equal($('replace-labels-dialog').open,false);assert.equal($('text-properties').open,true);assert.equal($('text-size').getAttribute('aria-invalid'),'true');assert.equal(win.document.activeElement.id,'inline-size');
 $('text-size').value=$('text-size').dataset.original;event($('text-size'),'input');$('replace-selected-labels').click();assert.equal($('text-properties').open,false);assert.equal($('replace-labels-dialog').open,true);$('cancel-replace-labels').click();assert.equal(win.document.activeElement,summary);assert.deepEqual(await save(),before);
}));


test('DOM simulation: fill swatch corrects its invalid draft without clearing unrelated drafts',()=>simulated(async({$,add,event,save,downloads,key,command})=>{
 add();$('fill-properties').querySelector('summary').click();$('shape-fill').focus();$('shape-fill').value='not-a-colour';event($('shape-fill'),'input');const swatch=$('shape-fill-picker').querySelector('.colour-preset');swatch.focus();swatch.click();assert.equal($('shape-fill').value,swatch.dataset.colour);assert.equal($('shape-fill').hasAttribute('aria-invalid'),false);assert.equal($('shape-fill').dataset.changed,'false');assert.equal((await save()).stage.objects[0].graphic.Shape.fillColor,swatch.dataset.colour);
 $('stroke-properties').querySelector('summary').click();$('shape-stroke').focus();$('shape-stroke').value='invalid-border';event($('shape-stroke'),'input');$('fill-properties').querySelector('summary').click();assert.equal($('fill-properties').open,false);assert.equal($('shape-stroke').value,'invalid-border');const count=downloads.length;command('save');assert.equal(downloads.length,count);assert.equal($('shape-stroke').getAttribute('aria-invalid'),'true');key($('shape-stroke'),'Escape');
}));

test('DOM simulation: quarter points appear on every target during connection and commit the shown anchor',()=>simulated(async({$,open,objects,select,event,save,command,edit})=>{
 const {doc,a,b}=connectionFixture();await open(doc);select(objects()[0]);const start=portNode($,a,'right-top'),from=portPointer(start);event(start,'pointerdown',from);
 assert.equal($('connection-overlay').querySelectorAll('.connection-on-shape').length,26);assert.equal(portPointer(portNode($,b,'top-left')).clientX,Number(portNode($,b,'top-left').querySelector('.connection-stem').getAttribute('x1')),'active target sits on the exact anchor');
 const to=portPointer(portNode($,b,'left-bottom'));event($('diagram-canvas'),'pointermove',to);assert.ok(portNode($,b,'left-bottom').classList.contains('connection-target'));event($('diagram-canvas'),'pointerup',to);
 let saved=await save();const line=saved.stage.objects.find(o=>o.graphic?.type==='Line'),{getConnector,portPosition}=await import('../src/connectors.js');assert.equal(line.gluffyConnector.startPort,'right-top');assert.equal(line.gluffyConnector.endPort,'left-bottom');assert.deepEqual(getConnector(saved,line.id).points.at(-1),[to.clientX,to.clientY]);
 select(objects().find(n=>n.dataset.objectId===String(b)));edit('shape-width',200);saved=await save();assert.deepEqual(getConnector(saved,line.id).points.at(-1),portPosition(saved,b,'left-bottom'));command('undo');command('undo');assert.deepEqual(await save(),doc);
}));

for(const end of ['start','end'])test(`DOM simulation: dragging an existing ${end} endpoint reveals ports, previews without mutation and reconnects one undoable step`,()=>simulated(async({$,q,open,objects,select,event,save,command})=>{
 const {doc,a,b}=connectionFixture(),{connectShapes,getConnector,portPosition}=await import('../src/connectors.js'),c=addShape(doc,'diamond',{x:600,y:400,width:160,height:120});const line=connectShapes(doc,a,b,{route:'straight',startPort:'right',endPort:'left'});await open(doc);select(objects().find(n=>n.dataset.objectId===String(line)));
 const handles=[...$('selection-overlay').querySelectorAll('[data-line-point]')],handle=end==='start'?handles[0]:handles.at(-1),from={clientX:Number(handle.getAttribute('cx')),clientY:Number(handle.getAttribute('cy'))};event(handle,'pointerdown',from);
 assert.equal($('connection-overlay').querySelectorAll('[data-connect-port]').length,39);const to=portPointer(portNode($,c,'top-right'));event($('diagram-canvas'),'pointermove',to);assert.ok(portNode($,c,'top-right').classList.contains('connection-target'));assert.ok(q('[data-connection-preview]'));assert.deepEqual(await save(),doc,'Endpoint preview cannot leak into save');
 event($('diagram-canvas'),'pointerup',to);const saved=await save(),result=getConnector(saved,line);assert.equal(result[end+'NodeId'],c);assert.equal(result[end+'Port'],'top-right');assert.deepEqual(end==='start'?result.points[0]:result.points.at(-1),portPosition(saved,c,'top-right'));assert.equal(q('[data-connection-preview]'),null);assert.equal($('diagram-canvas').hasPointerCapture(1),false);assert.equal(q('.connection-reconnecting'),null);
 command('undo');assert.deepEqual(await save(),doc);command('redo');assert.deepEqual(await save(),saved);
}));

for(const cancel of ['escape','pointercancel','lostpointercapture','blur','tool'])test(`DOM simulation: ${cancel} cancels endpoint reconnection without altering imported fields`,()=>simulated(async({win,$,q,open,objects,select,event,key,save})=>{
 const {doc,a,b}=connectionFixture(),{connectShapes}=await import('../src/connectors.js');const id=connectShapes(doc,a,b,{route:'orthogonal'});doc.vendorFuture={untouched:['a',17]};doc.stage.objects.find(o=>o.id===id).customExtension={opaque:true};await open(doc);select(objects().find(n=>n.dataset.objectId===String(id)));const handle=$('selection-overlay').querySelector('[data-line-point="0"]');event(handle,'pointerdown',{clientX:Number(handle.getAttribute('cx')),clientY:Number(handle.getAttribute('cy'))});const to=portPointer(portNode($,a,'bottom-right'));event($('diagram-canvas'),'pointermove',to);
 if(cancel==='escape')key($('diagram-canvas'),'Escape');else if(cancel==='blur')win.dispatchEvent(new win.Event('blur'));else if(cancel==='tool')$('select-tool').click();else event($('diagram-canvas'),cancel,to);
 assert.deepEqual(await save(),doc);assert.equal($('undo').disabled,true);assert.equal(q('[data-connection-preview]'),null);assert.equal(q('.connection-reconnecting'),null);assert.equal($('diagram-canvas').hasPointerCapture(1),false);event($('diagram-canvas'),'pointerup',to);assert.deepEqual(await save(),doc);
}));

test('DOM simulation: free endpoint drops and bend drags keep their established behavior',()=>simulated(async({$,q,open,objects,select,event,save,command})=>{
 const {doc,a,b}=connectionFixture(),{connectShapes,getConnector}=await import('../src/connectors.js'),id=connectShapes(doc,a,b,{route:'orthogonal'});await open(doc);select(objects().find(n=>n.dataset.objectId===String(id)));let handles=[...$('selection-overlay').querySelectorAll('[data-line-point]')],end=handles.at(-1);event(end,'pointerdown',{clientX:Number(end.getAttribute('cx')),clientY:Number(end.getAttribute('cy'))});event($('diagram-canvas'),'pointermove',{clientX:850,clientY:600});event($('diagram-canvas'),'pointerup',{clientX:850,clientY:600});let saved=await save();assert.equal(getConnector(saved,id).endNodeId,undefined);assert.equal(getConnector(saved,id).startNodeId,a);command('undo');assert.deepEqual(await save(),doc);
 select(objects().find(n=>n.dataset.objectId===String(id)));handles=[...$('selection-overlay').querySelectorAll('[data-line-point]')];const bend=handles.find(n=>n.tagName.toLowerCase()==='rect');assert.ok(bend);event(bend,'pointerdown',{clientX:300,clientY:150});assert.equal(q('[data-connect-port]'),null,'moving a bend does not show attachment targets');event($('diagram-canvas'),'pointermove',{clientX:320,clientY:170});event($('diagram-canvas'),'pointerup',{clientX:320,clientY:170});saved=await save();assert.equal(getConnector(saved,id).startNodeId,a);assert.equal(getConnector(saved,id).endNodeId,b);
}));

test('DOM simulation: unrelated edits during endpoint preview are not overwritten by cancel or drop',()=>simulated(async({$,q,open,objects,select,event,save,command})=>{
 const {doc,a,b}=connectionFixture(),{connectShapes}=await import('../src/connectors.js'),id=connectShapes(doc,a,b);await open(doc);select(objects().find(n=>n.dataset.objectId===String(id)));const handle=$('selection-overlay').querySelector('[data-line-point="0"]');event(handle,'pointerdown',{clientX:Number(handle.getAttribute('cx')),clientY:Number(handle.getAttribute('cy'))});event($('diagram-canvas'),'pointermove',portPointer(portNode($,a,'top-left')));command('delete');event($('diagram-canvas'),'pointerup',{clientX:100,clientY:100});assert.deepEqual((await save()).stage.objects,doc.stage.objects.filter(o=>o.id!==id));assert.equal(q('[data-connection-preview]'),null);command('undo');assert.deepEqual(await save(),doc);
}));


test('DOM simulation: connection mode hides resize handles and source hit overlap resolves to the nearest anchor',()=>simulated(async({$,open,event,save})=>{
 const {doc,a,b}=connectionFixture();await open(doc);$('connect-tool').click();assert.equal($('selection-overlay').classList.contains('connection-tools-active'),true);
 const cardinal=portPointer(portNode($,a,'right')),overlap=portNode($,a,'right-bottom');event(overlap,'pointerdown',cardinal);const to=portPointer(portNode($,b,'left'));event($('diagram-canvas'),'pointermove',to);event($('diagram-canvas'),'pointerup',to);const line=(await save()).stage.objects.find(o=>o.graphic?.type==='Line');assert.equal(line.gluffyConnector.startPort,'right','SVG paint order must not override the nearest source anchor');assert.equal($('selection-overlay').classList.contains('connection-tools-active'),false);
 $('connect-tool').click();$('select-tool').click();assert.equal($('selection-overlay').classList.contains('connection-tools-active'),false);
}));

const blankBasicIds = ['basic-square', 'basic-rectangle', 'basic-circle', 'basic-ellipse', 'basic-rounded-rectangle', 'basic-diamond', 'basic-triangle'];
test('DOM simulation: Common basic shapes insert blank, keep truthful thumbnails and remain editable', () => simulated(async ({ $, q, add, save, edit, command, objects, open }) => {
 const square = q('[data-shape="basic-square"] rect'), rectangle = q('[data-shape="basic-rectangle"] rect');
 assert.equal(square.getAttribute('width'), square.getAttribute('height'));
 assert.ok(Number(rectangle.getAttribute('width')) > Number(rectangle.getAttribute('height')));
 const circle = q('[data-shape="basic-circle"] ellipse'), ellipse = q('[data-shape="basic-ellipse"] ellipse');
 assert.equal(circle.getAttribute('rx'), circle.getAttribute('ry'));
 assert.ok(Number(ellipse.getAttribute('rx')) > Number(ellipse.getAttribute('ry')));
 for (const id of blankBasicIds) {
  const node = add(id);
  assert.equal($('shape-text').value, '');
  assert.equal(node.querySelectorAll('text').length, 0);
  if (id === 'basic-square' || id === 'basic-rectangle') assert.equal(node.querySelector('rect').getAttribute('rx'), '0');
  else if (id === 'basic-circle' || id === 'basic-ellipse') assert.ok(node.querySelector('ellipse'));
  else if (id === 'basic-diamond') assert.ok(node.querySelector('polygon'));
  else if (id === 'basic-triangle') assert.match(node.querySelector('path').getAttribute('d'), /^M70 0 L140 120 L0 120 Z$/);
  else if (id === 'basic-rounded-rectangle') assert.match(node.querySelector('path').getAttribute('d'), /Q/);
  assert.equal($('library-category').value, 'common');
 }
 const saved = await save();
 assert.deepEqual(saved.stage.objects.map(raw => raw.gluffy.shapeId), blankBasicIds);
 command('undo'); assert.equal(objects().length, 6);
 command('redo'); assert.equal(objects().length, 7);
 await open(saved, 'Blank basics.gluffy');
 assert.equal(objects().length, 7);
 const node = add('basic-square');
 assert.equal(node.querySelectorAll('text').length, 0);
 edit('shape-text', 'A deliberate label');
 assert.match((await save()).stage.objects.at(-1).children[0].graphic.Text.html, /A deliberate label/);
}));

test('DOM simulation: dragging repeated blank basics uses the same blank insertion defaults', () => simulated(async ({ win, $, q, command, objects, save }) => {
 for (const id of ['basic-circle', 'basic-rectangle', 'basic-circle']) {
  const dataTransfer = new win.DataTransfer(), start = new win.Event('dragstart', { bubbles: true });
  Object.defineProperty(start, 'dataTransfer', { value: dataTransfer });
  q(`[data-shape="${id}"]`).dispatchEvent(start);
  assert.equal(dataTransfer.getData('application/x-gluffy-shape'), id);
  const drop = new win.MouseEvent('drop', { bubbles: true, cancelable: true, clientX: 300, clientY: 250 });
  Object.defineProperty(drop, 'dataTransfer', { value: dataTransfer });
  $('canvas-viewport').dispatchEvent(drop);
  assert.equal($('shape-text').value, '');
 }
 assert.equal(objects().length, 3);
 const saved = await save();
 assert.deepEqual(saved.stage.objects.map(raw => raw.gluffy.shapeId), ['basic-circle', 'basic-rectangle', 'basic-circle']);
 for (const raw of saved.stage.objects) assert.doesNotMatch(raw.children[0].graphic.Text.html, /Circle|Rectangle/);
 command('undo'); assert.equal(objects().length, 2);
 command('redo'); assert.equal(objects().length, 3);
}));

test('DOM simulation: palette applies one undo step, keeps presets open and has no redundant hex controls',()=>simulated(async({$,q,add,event,save,select})=>{
 add();$('fill-properties').querySelector('summary').click();const picker=$('shape-fill-picker');assert.equal(picker.hidden,false);assert.equal(picker.querySelector('.colour-wheel'),null);
 const before=$('shape-fill').value;picker.querySelector('[data-colour="#ef4444"]').click();const value=$('shape-fill').value;assert.equal(value,'#ef4444');
 assert.equal((await save()).stage.objects[0].graphic.Shape.fillColor,value);$('undo').click();assert.equal((await save()).stage.objects[0].graphic.Shape.fillColor,before);
 const node=$('diagram-objects').children[0];select(node);$('fill-properties').querySelector('summary').click();assert.equal(picker.querySelectorAll('.colour-preset').length,48);picker.querySelector('[data-colour="#ffffff"]').click();assert.equal($('shape-fill').value,'#ffffff');
 for(const id of ['shape-fill','shape-stroke','text-background','inline-background','page-background-color','export-background'])assert.ok($(`${id}-picker`),id);
 for(const id of ['shape-fill','shape-stroke','text-color','inline-color','text-background','inline-background','page-background-color','export-background'])assert.equal($(id).hidden,true,id);
}));

test('DOM simulation: page palette edits remain pending until Apply and cancel does not alter the page',()=>simulated(async({$,q,command,save})=>{
 const original=(await save()).stage.background;command('page');q('[aria-controls="page-background-color-picker"]').click();$('page-background-color-picker').querySelector('[data-colour="#3b82f6"]').click();assert.notEqual($('page-background-color').value,original);
 q('[data-close-dialog="page-dialog"]').click();assert.equal((await save()).stage.background,original);
 command('page');q('[aria-controls="page-background-color-picker"]').click();$('page-background-color-picker').querySelector('[data-colour="#3b82f6"]').click();const value=$('page-background-color').value;$('apply-page').click();assert.equal((await save()).stage.background,value);
}));

test('DOM simulation: paired palettes preserve selected words and Escape closes picker before text editing',()=>simulated(async({win,$,q,open,event,objects,save,command})=>{
 const fixture=createDocument();addShape(fixture,'rect',{text:'Start middle end'});await open(fixture);event(objects()[0],'dblclick');selectInlineRange(win,$('inline-editor'),6,12);
 const button=q('[aria-controls="inline-background-picker"]');button.focus();button.click();const picker=$('inline-background-picker'),sections=picker.querySelectorAll('section'),swatch=sections[1].querySelector('[data-colour="#ef4444"]');swatch.focus();swatch.click();assert.equal(picker.hidden,false);assert.equal(win.document.activeElement,swatch);const colour=$('inline-color').value;assert.equal(colour,'#ef4444');assert.equal($('inline-editor').hidden,false);
 sections[0].querySelector('[data-colour="#ffffff"]').click();assert.equal($('inline-background').value,'#ffffff');assert.equal(picker.hidden,false);
 event(swatch,'keydown',{key:'Escape'});assert.equal(picker.hidden,true);assert.equal($('inline-editor').hidden,false);completeText($);const saved=await save(),runs=labelRuns(saved.stage.objects[0]);assert.deepEqual(runs.map(r=>[r.text,r.color]),[['Start ','#314d53'],['middle',colour],[' end','#314d53']]);assert.equal(saved.stage.objects[0].children[0].gluffy.style.textBackground,'#ffffff');command('undo');assert.deepEqual(await save(),fixture);
}));

test('DOM simulation: transparent export option leaves native document unchanged',()=>simulated(async({$,q,add,command,save,downloads})=>{
 add();const before=await save();command('export');q('[aria-controls="export-background-picker"]').click();const transparent=[...$('export-background-picker').querySelectorAll('button')].find(b=>b.textContent==='Transparent background');assert.ok(transparent);transparent.click();assert.equal($('export-background').value,'none');$('perform-export').click();const svg=await downloads.at(-1).blob.text();assert.match(svg,/<svg/);assert.deepEqual(await save(),before);
}));

const canvasView=$=>$('diagram-canvas').getAttribute('viewBox').split(' ').map(Number);

test('DOM simulation: Hand button exposes selected state and pans objects without editing them',()=>simulated(async({$,q,event,add,selected,save})=>{
 add();const before=await save(),selectedBefore=selected().map(n=>n.dataset.objectId);$('zoom-reset').click();const view=canvasView($);
 assert.equal($('hand-tool').getAttribute('aria-pressed'),'false');assert.equal($('select-tool').getAttribute('aria-pressed'),'true');assert.ok($('hand-tool').querySelector('svg[aria-hidden="true"]'));
 $('hand-tool').click();assert.equal($('hand-tool').getAttribute('aria-pressed'),'true');assert.equal($('select-tool').getAttribute('aria-pressed'),'false');assert.equal($('select-tool').classList.contains('active'),false);assert.equal($('canvas-viewport').style.cursor,'grab');assert.equal(q('[data-resize]'),null);assert.equal(q('[data-connect-port]'),null);
 const object=$('diagram-objects').firstElementChild;event(object,'pointerdown',{clientX:100,clientY:100});assert.equal($('canvas-viewport').style.cursor,'grabbing');event($('diagram-canvas'),'pointermove',{clientX:180,clientY:140});event($('diagram-canvas'),'pointerup',{clientX:180,clientY:140});
 assert.deepEqual(canvasView($),[view[0]-80,view[1]-40,view[2],view[3]]);assert.deepEqual(await save(),before);assert.deepEqual(selected().map(n=>n.dataset.objectId),selectedBefore);assert.equal($('canvas-viewport').style.cursor,'grab');
 event($('diagram-objects').firstElementChild,'dblclick');assert.equal($('inline-editor').hidden,true);
 $('hand-tool').click();assert.equal($('hand-tool').getAttribute('aria-pressed'),'false');assert.equal($('select-tool').getAttribute('aria-pressed'),'true');assert.equal($('canvas-viewport').style.cursor,'');assert.equal($('selection-overlay').querySelectorAll('[data-resize]').length,8);
}));

test('DOM simulation: Hand mode pans at the current zoom and keeps undo history unchanged',()=>simulated(async({$,event,open,objects,save})=>{
 const fixture=createDocument();addShape(fixture,'rect',{x:100,y:100,text:'Do not move'});await open(fixture);$('zoom-reset').click();$('zoom-out').click();const view=canvasView($),zoom=1000/view[2];$('hand-tool').click();
 event(objects()[0],'pointerdown',{clientX:100,clientY:100});event($('diagram-canvas'),'pointermove',{clientX:140,clientY:120});event($('diagram-canvas'),'pointerup',{clientX:140,clientY:120});
 const after=canvasView($);assert.ok(Math.abs(after[0]-(view[0]-40/zoom))<1e-8);assert.ok(Math.abs(after[1]-(view[1]-20/zoom))<1e-8);assert.equal($('undo').disabled,true);assert.deepEqual(await save(),fixture);
}));

for(const end of ['pointercancel','lostpointercapture','blur'])test(`DOM simulation: ${end} releases Hand dragging and subsequent pointer movement is inert`,()=>simulated(async({win,$,event,add,save})=>{
 add();const before=await save();$('hand-tool').click();event($('page-background'),'pointerdown',{pointerId:7});event($('diagram-canvas'),'pointermove',{pointerId:7,clientX:170,clientY:130});const view=canvasView($);
 event(end==='blur'?win:$('diagram-canvas'),end,{pointerId:7});assert.equal($('canvas-viewport').style.cursor,'grab');assert.equal($('diagram-canvas').hasPointerCapture(7),false);event($('diagram-canvas'),'pointermove',{pointerId:7,clientX:220,clientY:200});event($('diagram-canvas'),'pointerup',{pointerId:7});assert.deepEqual(canvasView($),view);assert.deepEqual(await save(),before);
 event($('page-background'),'pointerdown',{pointerId:8});event($('diagram-canvas'),'pointermove',{pointerId:8,clientX:200,clientY:150});event($('diagram-canvas'),'pointerup',{pointerId:8});assert.notDeepEqual(canvasView($),view);assert.equal($('canvas-viewport').style.cursor,'grab');
}));

test('DOM simulation: middle mouse and Space panning remain temporary in Select mode',()=>simulated(async({$,event,key,add,save,objects})=>{
 add();const before=await save();$('zoom-reset').click();let view=canvasView($);
 event(objects()[0],'pointerdown',{button:1});assert.equal($('canvas-viewport').style.cursor,'grabbing');event($('diagram-canvas'),'pointermove',{button:1,clientX:150,clientY:125});event($('diagram-canvas'),'pointerup',{button:1,clientX:150,clientY:125});assert.deepEqual(canvasView($),[view[0]-50,view[1]-25,view[2],view[3]]);assert.equal($('canvas-viewport').style.cursor,'');assert.equal($('hand-tool').getAttribute('aria-pressed'),'false');
 view=canvasView($);key($('canvas-viewport'),' ');event(objects()[0],'pointerdown');event($('canvas-viewport'),'keyup',{key:' '});assert.equal($('canvas-viewport').style.cursor,'grabbing');event($('diagram-canvas'),'pointermove',{clientX:130,clientY:115});event($('diagram-canvas'),'pointerup',{clientX:130,clientY:115});assert.deepEqual(canvasView($),[view[0]-30,view[1]-15,view[2],view[3]]);assert.equal($('canvas-viewport').style.cursor,'');assert.deepEqual(await save(),before);
}));

test('DOM simulation: Hand, Select and connector modes are mutually exclusive',()=>simulated(async({$,event,key,add,q})=>{
 add();$('connect-tool').click();assert.equal($('connect-tool').getAttribute('aria-pressed'),'true');$('hand-tool').click();assert.equal($('connect-tool').getAttribute('aria-pressed'),'false');assert.equal(q('[data-connect-port]'),null);$('straight-line-tool').click();assert.equal($('hand-tool').getAttribute('aria-pressed'),'false');assert.equal($('straight-line-tool').getAttribute('aria-pressed'),'true');assert.equal($('canvas-viewport').style.cursor,'');
 $('hand-tool').click();$('select-tool').click();assert.equal($('hand-tool').getAttribute('aria-pressed'),'false');assert.equal($('select-tool').getAttribute('aria-pressed'),'true');
 $('hand-tool').click();event($('page-background'),'pointerdown');key($('canvas-viewport'),'Escape');assert.equal($('hand-tool').getAttribute('aria-pressed'),'false');assert.equal($('canvas-viewport').style.cursor,'');assert.equal($('diagram-canvas').hasPointerCapture(1),false);
 key($('canvas-viewport'),'h');assert.equal($('hand-tool').getAttribute('aria-pressed'),'true');key($('canvas-viewport'),'v');assert.equal($('hand-tool').getAttribute('aria-pressed'),'false');
}));

for(const activation of ['Enter',' '])test(`DOM simulation: Hand button supports native ${activation===' '?'Space':activation} activation without canvas shortcuts`,()=>simulated(async({win,$,key})=>{
 const button=$('hand-tool');button.focus();assert.equal(win.document.activeElement,button);const press=key(button,activation);assert.equal(press.defaultPrevented,false);button.click();assert.equal(button.getAttribute('aria-pressed'),'true');assert.equal(win.document.activeElement,button);key(button,'h');assert.equal(button.getAttribute('aria-pressed'),'true');
}));

test('DOM simulation: H and arrow keys pan from canvas focus without changing a selected shape',()=>simulated(async({$,event,key,add,objects,save})=>{
 add();const before=await save();$('zoom-reset').click();const view=canvasView($);objects()[0].focus();key(objects()[0],'h');assert.equal($('hand-tool').getAttribute('aria-pressed'),'true');key(objects()[0],'ArrowRight');key(objects()[0],'ArrowDown',{shiftKey:true});assert.deepEqual(canvasView($),[view[0]+50,view[1]+200,view[2],view[3]]);key(objects()[0],'Enter');key(objects()[0],'F2');assert.equal($('inline-editor').hidden,true);event($('canvas-viewport'),'keyup',{key:' '});assert.equal($('canvas-viewport').style.cursor,'grab');assert.deepEqual(await save(),before);
 key($('canvas-viewport'),'v');key(objects()[0],'ArrowRight');assert.equal((await save()).stage.objects[0].x,before.stage.objects[0].x+1);
}));

test('DOM simulation: Hand shortcut respects text fields and toolbar focus; Select still drags shapes',()=>simulated(async({$,key,add,event,objects,save})=>{
 add();for(const target of [$('shape-search'),$('document-name'),$('zoom-in')]){target.focus();key(target,'h');assert.equal($('hand-tool').getAttribute('aria-pressed'),'false');}
 $('hand-tool').click();$('select-tool').click();const before=(await save()).stage.objects[0];event(objects()[0],'pointerdown',{clientX:100,clientY:100});event($('diagram-canvas'),'pointermove',{clientX:160,clientY:140});event($('diagram-canvas'),'pointerup',{clientX:160,clientY:140});const after=(await save()).stage.objects[0];assert.equal(after.x,before.x+60);assert.equal(after.y,before.y+40);
}));

test('DOM simulation: Hand ignores other pointers and right-click, then Select restores normal editing',()=>simulated(async({$,event,key,add,objects,save})=>{
 add();const before=await save();$('hand-tool').click();const view=canvasView($);event($('page-background'),'pointerdown',{button:2,pointerId:1});event($('diagram-canvas'),'pointermove',{pointerId:1,clientX:200,clientY:200});assert.deepEqual(canvasView($),view);
 event(objects()[0],'pointerdown',{pointerId:3});for(const type of ['pointermove','pointerup','pointercancel'])event($('diagram-canvas'),type,{pointerId:4,clientX:250,clientY:200});assert.deepEqual(canvasView($),view);assert.equal($('canvas-viewport').style.cursor,'grabbing');assert.equal($('diagram-canvas').hasPointerCapture(3),true);
 event($('diagram-canvas'),'pointermove',{pointerId:3,clientX:140,clientY:120});event($('diagram-canvas'),'pointerup',{pointerId:3});assert.notDeepEqual(canvasView($),view);assert.deepEqual(await save(),before);key($('canvas-viewport'),'Escape');assert.equal($('hand-tool').getAttribute('aria-pressed'),'false');assert.equal($('canvas-viewport').style.cursor,'');
}));

test('DOM simulation: middle-button panning preserves the selected connector tool',()=>simulated(async({$,event,add,save})=>{
 add();const before=await save();$('connect-tool').click();event($('page-background'),'pointerdown',{button:1});event($('diagram-canvas'),'pointermove',{button:1,clientX:160,clientY:140});event($('diagram-canvas'),'pointerup',{button:1});assert.equal($('connect-tool').getAttribute('aria-pressed'),'true');assert.equal($('hand-tool').getAttribute('aria-pressed'),'false');assert.ok($('connection-overlay').querySelector('[data-connect-port]'));assert.equal($('canvas-viewport').style.cursor,'');assert.deepEqual(await save(),before);
}));

test('DOM simulation: overshooting bend drag trims the tail, keeps endpoints and supports undo and cancel',()=>simulated(async({$,event,key,command,objects,select,open,save})=>{
 const {connectShapes,getConnector}=await import('../src/connectors.js'),doc=createDocument(),a=addShape(doc,'rect',{x:40,y:50,width:100,height:60}),b=addShape(doc,'rect',{x:400,y:250,width:100,height:60}),id=connectShapes(doc,a,b,{startPort:'right',endPort:'left'});
 await open(doc);select(objects().find(n=>n.dataset.objectId===String(id)));const before=await save();
 const dragTo=(x,y)=>{const h=$('selection-overlay').querySelector('[data-line-point="2"]');assert.ok(h);event(h,'pointerdown',{clientX:270,clientY:80});event($('diagram-canvas'),'pointermove',{clientX:x,clientY:y});};
 dragTo(300,400);event($('diagram-canvas'),'pointermove',{clientX:320,clientY:420});event($('diagram-canvas'),'pointerup',{clientX:320,clientY:420});const saved=await save(),c=getConnector(saved,id);
 assert.equal(c.startNodeId,a);assert.equal(c.endNodeId,b);assert.deepEqual(c.points[0],[140,80]);assert.deepEqual(c.points.at(-1),[400,280]);assert.ok(c.points.every(p=>p[1]<=280),'No 120px tail below the route');
 command('undo');assert.deepEqual(await save(),before);command('redo');assert.deepEqual(await save(),saved);command('undo');
 select(objects().find(n=>n.dataset.objectId===String(id)));dragTo(300,400);key($('canvas-viewport'),'Escape');event($('diagram-canvas'),'pointerup',{clientX:300,clientY:400});assert.deepEqual(await save(),before);
}));

test('DOM simulation: Delete is next to Open, cancel-first and Escape leave the diagram and history intact',()=>simulated(async({win,$,add,command,event,objects,selected})=>{
 add();command('save-local');await settle();command('documents');await settle();
 const row=$('document-list').querySelector('.document-row'),id=row.dataset.documentId,header=row.querySelector('.document-row-header');
 assert.deepEqual([...header.querySelectorAll('button')].map(button=>button.textContent),['Open','Delete']);
 const remove=header.querySelectorAll('button')[1],before=await localWorkspace.exportWorkspace(),selection=selected().map(node=>node.dataset.objectId);
 remove.focus();remove.click();await settle();
 assert.equal($('delete-document-dialog').open,true);assert.equal(win.document.activeElement,$('cancel-document-delete'));
 assert.match($('delete-document-description').textContent,/working copy and all saved revisions/);
 assert.match($('delete-document-dialog').textContent,/cannot be undone/);
 $('cancel-document-delete').click();await settle();
 assert.equal($('delete-document-dialog').open,false);assert.equal(win.document.activeElement===remove,true,'Cancel restores Delete focus');const after=JSON.parse(await localWorkspace.exportWorkspace()),prior=JSON.parse(before);for(const table of ['documents','drafts','revisions'])assert.deepEqual(after[table],prior[table]);
 assert.deepEqual(selected().map(node=>node.dataset.objectId),selection);assert.equal(objects().length,1);
 remove.click();await settle();event($('delete-document-dialog'),'cancel');await settle();
 assert.equal($('delete-document-dialog').open,false);assert.equal(win.document.activeElement===remove,true,'Escape restores Delete focus');assert.equal((await localWorkspace.loadDocument(id)).doc.stage.objects.length,1);
 remove.click();await settle();$('documents-dialog').close();await settle();assert.equal($('delete-document-dialog').open,false);
}));

test('DOM simulation: confirmed active-document deletion clears selection and undo without an autosave resurrection',()=>simulated(async({win,$,add,command,objects,selected})=>{
 add();command('save-local');await settle();add();command('documents');await settle();
 const row=$('document-list').querySelector('.document-row'),id=row.dataset.documentId;
 row.querySelector('[aria-label^="Delete "]').click();await settle();$('confirm-document-delete').click();await settle();
 assert.equal($('delete-document-dialog').open,false);assert.equal(objects().length,0);assert.equal(selected().length,0);
 assert.equal($('undo').disabled,true);assert.equal($('redo').disabled,true);assert.equal($('document-name').value,'Untitled diagram');
 assert.equal($('save-status').textContent,'New diagram');assert.equal($('document-list').querySelector('.document-row'),null);
 await new Promise(resolve=>win.setTimeout(resolve,550));await settle();
 await assert.rejects(localWorkspace.loadDocument(id),/no longer exists/);assert.deepEqual(await localWorkspace.listRevisions(id),[]);assert.deepEqual(await localWorkspace.listDocuments(),[]);
 $('documents-dialog').close();add();await new Promise(resolve=>win.setTimeout(resolve,550));await settle();
 const rows=await localWorkspace.listDocuments();assert.equal(rows.length,1);assert.notEqual(rows[0].id,id);assert.equal(objects().length,1);
}));

test('DOM simulation: deleting another document leaves current canvas, selection, undo and revisions unchanged',()=>simulated(async({$,add,command,selected,objects,save})=>{
 const other=createDocument();addShape(other,'rect');await localWorkspace.saveDocument(other,{id:'delete-other',name:'Other diagram'});
 add();command('save-local');await settle();add();const before=await save(),selection=selected().map(node=>node.dataset.objectId);
 command('documents');await settle();$('document-list').querySelector('[data-document-id="delete-other"] [aria-label^="Delete "]').click();await settle();$('confirm-document-delete').click();await settle();
 assert.equal(objects().length,2);assert.deepEqual(selected().map(node=>node.dataset.objectId),selection);assert.deepEqual(await save(),before);assert.equal($('undo').disabled,false);
 await assert.rejects(localWorkspace.loadDocument('delete-other'),/no longer exists/);
 const rows=await localWorkspace.listDocuments();assert.equal(rows.length,1);assert.equal((await localWorkspace.listRevisions(rows[0].id)).length,1);
}));

test('DOM simulation: deletion failure is visible, cancel-focused, retryable and never clears the canvas',()=>simulated(async({win,$,add,command,objects})=>{
 add();command('documents');await settle();const row=$('document-list').querySelector('.document-row'),id=row.dataset.documentId;
 const original=localWorkspace.deleteDocument;let calls=0;localWorkspace.deleteDocument=async target=>{calls++;if(calls===1)throw new Error('Synthetic storage failure');return original(target);};
 try{row.querySelector('[aria-label^="Delete "]').click();await settle();$('confirm-document-delete').click();await settle();
 assert.equal($('delete-document-dialog').open,true);assert.match($('delete-document-dialog').textContent,/Document not deleted.*Synthetic storage failure/);assert.equal(win.document.activeElement,$('cancel-document-delete'));assert.equal(objects().length,1);assert.ok(await localWorkspace.loadDocument(id));
 $('confirm-document-delete').click();await settle();assert.equal($('delete-document-dialog').open,false);assert.equal(objects().length,0);assert.equal(calls,2);
 }finally{localWorkspace.deleteDocument=original;}
}));

test('DOM simulation: slow delete submits once and closing the list never reopens it',()=>simulated(async({$,add,command,event,objects})=>{
 add();command('documents');await settle();const row=$('document-list').querySelector('.document-row');
 const original=localWorkspace.deleteDocument;let finish,calls=0;localWorkspace.deleteDocument=id=>{calls++;return new Promise((resolve,reject)=>finish=()=>original(id).then(resolve,reject));};
 try{row.querySelector('[aria-label^="Delete "]').click();await settle();$('confirm-document-delete').click();$('confirm-document-delete').click();await settle();assert.equal(calls,1);assert.equal($('cancel-document-delete').disabled,true);
 event($('delete-document-dialog'),'cancel');assert.equal($('delete-document-dialog').open,true);$('documents-dialog').close();finish();await settle();assert.equal($('documents-dialog').open,false);assert.equal($('delete-document-dialog').open,false);assert.equal(objects().length,0);
 }finally{localWorkspace.deleteDocument=original;}
}));

test('DOM simulation: a full quota does not hide existing documents or their Delete buttons',()=>simulated(async({$,add,command,objects})=>{
 const other=createDocument();addShape(other,'rect');await localWorkspace.saveDocument(other,{id:'quota-delete',name:'Free some space'});add();
 const original=localWorkspace.saveWorkingCopy;localWorkspace.saveWorkingCopy=async()=>{throw new Error('Synthetic quota exceeded');};
 try{command('documents');await settle();assert.match($('document-list').textContent,/Current changes are not saved/);const row=$('document-list').querySelector('[data-document-id="quota-delete"]');assert.ok(row);row.querySelector('[aria-label^="Delete "]').click();await settle();$('confirm-document-delete').click();await settle();assert.equal(objects().length,1);await assert.rejects(localWorkspace.loadDocument('quota-delete'),/no longer exists/);
 }finally{localWorkspace.saveWorkingCopy=original;}
}));

test('DOM simulation: delete completion refreshes a newer list generation without losing its search',()=>simulated(async({$,add,command,event})=>{
 const other=createDocument();addShape(other,'rect');await localWorkspace.saveDocument(other,{id:'refresh-delete',name:'Search deletion'});add();command('documents');await settle();
 const original=localWorkspace.deleteDocument;let finish;localWorkspace.deleteDocument=id=>new Promise((resolve,reject)=>finish=()=>original(id).then(resolve,reject));
 try{$('document-list').querySelector('[data-document-id="refresh-delete"] [aria-label^="Delete "]').click();await settle();$('confirm-document-delete').click();await settle();
 $('document-search').value='Search deletion';event($('document-search'),'input');await settle();assert.ok($('document-list').querySelector('[data-document-id="refresh-delete"]'));
 finish();await settle();assert.equal($('document-search').value,'Search deletion');assert.equal($('document-list').querySelector('[data-document-id="refresh-delete"]'),null);assert.equal($('documents-dialog').open,true);
 }finally{localWorkspace.deleteDocument=original;}
}));

test('DOM simulation: new short text fits on commit without moving placement; undo, redo and reopen preserve it',()=>simulated(async({$,event,key,save,objects,open,edit,select})=>{
 $('text-tool').click();event($('diagram-canvas'),'pointerdown',{clientX:240,clientY:180});event($('diagram-canvas'),'pointerup');
 $('inline-editor').textContent='Hi';completeText($);
 const saved=await save(),text=saved.stage.objects[0];
 assert.equal(text.width,40);assert.equal(text.height,38);assert.equal(text.x,240);assert.equal(text.y,180);assert.equal(text.graphic.Text.valign,'middle');
 $('undo').click();assert.equal(objects().length,0);$('redo').click();assert.deepEqual(await save(),saved);
 await open(saved);assert.deepEqual(await save(),saved);
 select(objects()[0]);edit('shape-width',300);assert.equal((await save()).stage.objects[0].width,300);event(objects()[0],'dblclick');$('inline-editor').textContent='Edited';completeText($);
 assert.equal((await save()).stage.objects[0].width,300,'Editing a manually sized box must not shrink it');
}));

test('DOM simulation: new multiline and long text use measured height and bounded wrapping',()=>simulated(async({$,key,save,event,objects,edit})=>{
 $('text-tool').click();key($('canvas-viewport'),'Enter');$('inline-editor').innerHTML='Hi<br>There';completeText($);
 let saved=await save(),text=saved.stage.objects[0];assert.equal(text.width,54);assert.equal(text.height,48);assert.equal(text.graphic.Text.valign,'middle');
 $('text-tool').click();key($('canvas-viewport'),'Enter');$('inline-editor').textContent='A long paragraph that should wrap across multiple lines rather than expanding off the canvas. '.repeat(3);completeText($);
 text=(await save()).stage.objects.at(-1);assert.equal(text.width,180);assert.ok(text.height>50);
 const count=objects().length;$('text-tool').click();key($('canvas-viewport'),'Enter');$('inline-editor').textContent='Cancel me';key($('inline-editor'),'Escape');assert.equal(objects().length,count);
}));
