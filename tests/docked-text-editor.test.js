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
import {MemoryStore,workspace as localWorkspace} from '../src/workspace.js';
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
 try{await import(`../src/editor.js?docked-text-test=${++sequence}`);await settle();await run({win,$,q,event,key,command,objects,selected,select,edit,save,open,add,downloads});assert.deepEqual(errors,[],'No uncaught editor event errors');}
 finally{await win.happyDOM.close();URL.createObjectURL=create;URL.revokeObjectURL=revoke;for(const [name,descriptor]of originals)if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}
}


test('docked text editing hides only the edited SVG label and restores it after no-op and cancel',()=>simulated(async({win,$,q,open,event,objects,key,save})=>{
 const fixture=createDocument();addShape(fixture,'rect',{x:120,y:80,width:180,height:90,text:'Rich label'});fixture.stage.objects[0].future={opaque:true};await open(fixture);
 event(objects()[0],'dblclick');
 assert.equal($('inline-formatting').closest('.toolbar-primary'),q('.toolbar-primary'));
 assert.equal(q('.actionbar').classList.contains('text-editing'),true);
 assert.equal($('inline-formatting').style.left,'');assert.equal($('inline-formatting').style.top,'');
 assert.ok([...objects()[0].querySelectorAll('[data-editable-label]')].every(n=>n.style.visibility==='hidden'));
 assert.equal($('selection-overlay').style.display,'none');
 key($('inline-editor'),'F10',{altKey:true});assert.equal(win.document.activeElement,$('inline-font'));assert.equal($('inline-editor').hidden,false);
 completeText($);assert.equal(q('.actionbar').classList.contains('text-editing'),false);assert.equal($('selection-overlay').style.display,'');
 assert.ok([...objects()[0].querySelectorAll('[data-editable-label]')].every(n=>n.style.visibility===''));assert.deepEqual(await save(),fixture);assert.equal($('undo').disabled,true);
 event(objects()[0],'dblclick');$('inline-editor').textContent='Cancelled';key($('inline-editor'),'Escape');assert.deepEqual(await save(),fixture);
}));

test('docked text overlay scales imported font sizes once and follows zoom without changing markup',()=>simulated(async({win,$,open,event,objects,key,save})=>{
 const fixture=createDocument();addShape(fixture,'rect',{x:120,y:80,width:180,height:90,text:'Zoom'});const raw=fixture.stage.objects[0];raw.rotation=30;raw.children[0].graphic.Text.html='<p><span style="font-size:24px">Zoom</span></p>';await open(fixture);
 event(objects()[0],'dblclick');const editor=$('inline-editor'),before=editor.innerHTML,width=editor.style.width,transform=editor.style.transform;
 assert.match(transform,/rotate\(30deg\)/);assert.equal(width,'166px');
 const wheel=new win.WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:-20});Object.assign(wheel,{ctrlKey:true,clientX:250,clientY:180});$('canvas-viewport').dispatchEvent(wheel);
 assert.notEqual(editor.style.transform,transform);assert.equal(editor.style.width,width);assert.equal(editor.innerHTML,before);assert.match(editor.innerHTML,/24px/);
 assert.equal(editor.hidden,false);key(editor,'Escape');assert.deepEqual(await save(),fixture);
}));

test('docked connector editing leaves sibling labels visible and commits with isolated undo',()=>simulated(async({$,q,open,event,command,save})=>{
 const {setConnectorLabel}=await import('../src/connector-labels.js');const fixture=createDocument(),a=addShape(fixture,'rect',{text:'A'}),b=addShape(fixture,'rect',{x:400,text:'B'}),id=addConnector(fixture,a,b);
 const first=setConnectorLabel(fixture,id,{position:.2,html:'First'}),second=setConnectorLabel(fixture,id,{position:.8,html:'Second'});await open(fixture);
 event(q(`[data-connector-label="${second}"] rect`),'dblclick');assert.equal(q(`[data-connector-label="${second}"]`).style.visibility,'hidden');assert.equal(q(`[data-connector-label="${first}"]`).style.visibility,'');
 assert.equal(q(`[data-object-id="${id}"] [data-connector-visible]`).style.visibility,'');
 $('inline-editor').innerHTML='<b>Changed</b>';completeText($);assert.equal(q(`[data-connector-label="${second}"]`).style.visibility,'');
 command('undo');assert.deepEqual(await save(),fixture);
}));


test('overflow navigation keeps the inline session and selected range for mouse and keyboard',()=>simulated(async({win,$,open,event,objects,key,save})=>{
 const fixture=createDocument();addShape(fixture,'rect',{text:'Keep selection'});await open(fixture);event(objects()[0],'dblclick');
 const next=$('toolbar-overflow-toggle'),row=$('toolbar-primary');
 Object.defineProperty(row,'clientWidth',{get:()=>500-(next.hidden?0:27)});
 for(const node of [...row.querySelectorAll('*')])node.getBoundingClientRect=()=>({left:0,top:60,right:30,bottom:90,width:30,height:30});
 $('inline-formatting').getBoundingClientRect=()=>({left:0,top:60,right:600,bottom:90,width:600,height:30});
 next.getBoundingClientRect=()=>({left:475,top:60,right:500,bottom:90,width:25,height:30});
 key($('inline-editor'),'F10',{altKey:true});assert.ok($('inline-formatting').closest('.toolbar-overflow-host'));assert.equal(next.getAttribute('aria-expanded'),'true');next.click();assert.equal(next.getAttribute('aria-expanded'),'false');$('inline-editor').focus();
 assert.equal(event(next,'pointerdown').defaultPrevented,true);next.click();assert.equal($('inline-editor').hidden,false);
 key($('inline-editor'),'F10',{altKey:true});next.focus();assert.equal($('inline-editor').hidden,false);
 key(next,'F10',{altKey:true});assert.equal(win.document.activeElement,$('inline-font'));assert.equal(win.getSelection().toString(),'Keep selection');
 next.focus();key(next,'Escape');assert.equal($('inline-editor').hidden,false);assert.equal(next.getAttribute('aria-expanded'),'false');key(next,'Escape');assert.equal($('inline-editor').hidden,true);assert.deepEqual(await save(),fixture);
}));

test('persistent text controls format objects and ranges without replacing the toolbar',()=>simulated(async({win,$,q,open,event,objects,select,edit,key,save,command})=>{
 const fixture=createDocument();addShape(fixture,'rect',{text:'Two words'});await open(fixture);
 const bar=$('inline-formatting'),controls=[...bar.children],font=$('inline-font');
 assert.equal(bar.hidden,false);assert.equal(font.disabled,true);assert.equal($('inline-done'),null);
 assert.equal(font.closest('label').querySelector('.visually-hidden').textContent,'Font');
 select(objects()[0]);assert.equal(font.disabled,false);assert.equal($('inline-done'),null);
 edit('inline-font','Georgia');edit('inline-size',24);q('[data-inline-format="underline"]').click();q('[data-inline-format="strike"]').click();
 let doc=await save();assert.match(doc.stage.objects[0].children[0].graphic.Text.html,/Georgia/);assert.match(doc.stage.objects[0].children[0].graphic.Text.html,/24px/);assert.match(doc.stage.objects[0].children[0].graphic.Text.html,/underline line-through/);
 const before=doc;event(objects()[0],'dblclick');assert.equal($('inline-editor').hidden,false);assert.equal($('inline-done'),null);assert.deepEqual([...bar.children],controls);
 assert.equal($('fill-properties').hidden,false);assert.equal($('fill-properties').querySelector('summary').getAttribute('aria-disabled'),'true');
 const editor=$('inline-editor'),range=win.document.createRange();range.selectNodeContents(editor);win.getSelection().removeAllRanges();win.getSelection().addRange(range);event(editor,'keyup');
 q('[data-inline-format="bold"]').click();assert.equal(editor.hidden,false);assert.equal(win.getSelection().toString(),'Two words');
 completeText($);assert.equal(bar.hidden,false);assert.equal($('inline-done'),null);assert.deepEqual([...bar.children],controls);command('undo');assert.deepEqual(await save(),before);
 select(objects()[0]);event(objects()[0],'dblclick');editor.textContent='discard';key(editor,'Escape');assert.deepEqual(await save(),before);
}));

test('persistent object controls keep their slots for shapes, lines, text, idle and locked states',()=>simulated(async({$ ,q,open,objects,select,event,command,save})=>{
 const fixture=createDocument(),a=addShape(fixture,'rect',{text:'A'}),b=addShape(fixture,'rect',{x:400,text:'B'});addConnector(fixture,a,b);addShape(fixture,'text',{text:'C'});await open(fixture);
 const ids=['fill-properties','stroke-properties','line-thickness-properties','line-start-properties','line-end-properties','line-style-properties','route-properties','swap-line-ends','text-properties','advanced-properties'];
 const nodes=ids.map(id=>$(id)),check=()=>{for(const id of ids)assert.equal($(id).hidden,false,id);assert.deepEqual(ids.map(id=>$(id)),nodes);assert.equal($('inline-formatting').hidden,false);};
 check();for(const node of objects()){select(node);check();}select(objects()[0]);command('lock');check();assert.equal($('inline-font').disabled,true);command('undo');event($('page-background'),'pointerdown',{clientX:850,clientY:600});event($('diagram-canvas'),'pointerup');check();assert.equal($('inline-font').disabled,true);assert.equal($('canvas-instruction').textContent,'');assert.deepEqual(await save(),fixture);
}));

test('shared size Escape cancels its draft and later blur cannot restore it',()=>simulated(async({win,$,add,key,event,save})=>{
 add();const before=await save(),input=$('inline-size'),original=input.value;
 input.focus();input.value='33';event(input,'input');key(input,'Escape');
 assert.equal(input.value,original);input.blur();assert.deepEqual(await save(),before);
 input.focus();input.value='';event(input,'input');event(input,'change');
 assert.equal(input.getAttribute('aria-invalid'),'true');key(input,'Escape');assert.equal(input.hasAttribute('aria-invalid'),false);
 input.blur();assert.deepEqual(await save(),before);
}));

test('persistent border controls retain mixed dash and width until an explicit choice',()=>simulated(async({$,q,add,select,edit,save,command})=>{
 const first=add();edit('shape-dash','dash');edit('shape-stroke-width',3);add();edit('shape-dash','dot');edit('shape-stroke-width',6);select(first,{shiftKey:true});
 const before=await save();assert.equal($('shape-dash').dataset.mixed,'true');assert.equal($('shape-dash').value,'__mixed__');
 assert.equal($('shape-stroke-width').dataset.mixed,'true');assert.match($('line-style-properties').querySelector('summary').title,/Mixed/);assert.match($('line-thickness-properties').querySelector('summary').title,/Mixed/);
 assert.ok([...q('.line-width-presets').querySelectorAll('button')].every(button=>button.getAttribute('aria-pressed')==='false'));
 edit('shape-dash','dash');const changed=await save();assert.ok(changed.stage.objects.every(object=>object.gluffy.style.dash==='dash'));
 command('undo');assert.deepEqual(await save(),before);
}));

test('tabbing through mixed shared font and size makes no draft or document changes',()=>simulated(async({$,add,select,edit,save})=>{
 const first=add();edit('inline-font','Georgia');edit('inline-size',24);add();edit('inline-font','Verdana');edit('inline-size',18);select(first,{shiftKey:true});
 const before=await save();assert.equal($('inline-font').value,'__mixed__');assert.equal($('inline-size').value,'');
 for(const id of ['inline-font','inline-size']){$(id).focus();$(id).blur();assert.equal($(id).hasAttribute('aria-invalid'),false);}
 assert.deepEqual(await save(),before);
}));

test('persistent whole-label colour and paired decoration controls preserve text and undo',()=>simulated(async({$,q,open,objects,select,edit,save,command})=>{
 const fixture=createDocument();addShape(fixture,'rect',{text:'Whole label'});await open(fixture);select(objects()[0]);
 edit('inline-font','Georgia');edit('inline-size',27);edit('inline-color','#ef4444');edit('inline-background','#ffffff');
 q('[data-inline-format="underline"]').click();q('[data-inline-format="strike"]').click();
 const both=await save(),raw=both.stage.objects[0],runs=parseRichText(raw.children[0].graphic.Text.html).filter(run=>!run.break);
 assert.ok(runs.every(run=>run.fontFamily==='Georgia'&&run.fontSize===27&&run.color==='#ef4444'&&run.underline&&run.strike));assert.equal(raw.children[0].gluffy.style.textBackground,'#ffffff');
 q('[data-inline-format="underline"]').click();const strike=await save();assert.ok(parseRichText(strike.stage.objects[0].children[0].graphic.Text.html).filter(run=>!run.break).every(run=>!run.underline&&run.strike));
 command('undo');assert.deepEqual(await save(),both);
}));

test('alignment font-menu changes selected labels, supports undo, and disables safely during inline edits',()=>simulated(async({$,q,open,select,event,objects,save,command,key})=>{
 const fixture=createDocument();addShape(fixture,'rect',{x:120,y:80,width:180,height:90,text:'Alignment'});await open(fixture);select(objects()[0]);
 const before=await save(),details=$('text-alignment-properties'),summary=details.querySelector('summary');
 summary.click();q('#text-alignment-properties [data-connector-value="right"]').click();
 assert.equal($('text-align').value,'right');assert.equal(details.open,false);assert.match(summary.title,/Right/);
 const changed=await save();assert.notDeepEqual(changed,before);command('undo');assert.deepEqual(await save(),before);
 event(objects()[0],'dblclick');assert.equal(summary.getAttribute('aria-disabled'),'true');summary.click();assert.equal(details.open,false);
 key($('inline-editor'),'Escape');assert.equal(summary.getAttribute('aria-disabled'),'false');assert.deepEqual(await save(),before);
}));
