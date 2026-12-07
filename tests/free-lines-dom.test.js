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

function portNode($,id,name){return [...$('connection-overlay').querySelectorAll('[data-connect-port]')].find(n=>n.dataset.connectId===String(id)&&n.dataset.connectPort===name);}
function portPointer(node){const hit=node.querySelector('.connection-hit');return {clientX:Number(hit.getAttribute('cx')),clientY:Number(hit.getAttribute('cy'))};}
function connectionFixture(){const doc=createDocument(),a=addShape(doc,'rect',{x:100,y:100,width:120,height:80,text:'Source'}),b=addShape(doc,'ellipse',{x:400,y:200,width:120,height:80,text:'Target'});return {doc,a,b};}

const gesture=($,event,from,to,node=$('page-background'))=>{event(node,'pointerdown',from);event($('diagram-canvas'),'pointermove',to);event($('diagram-canvas'),'pointerup',to);};
test('free line: blank canvas draws one styled line, undo/redo and native reopen preserve it',()=>simulated(async({$,event,edit,save,command,open})=>{
 $('straight-line-tool').click();assert.equal($('straight-line-tool').getAttribute('aria-pressed'),'true');assert.match($('canvas-instruction').textContent,/Drag anywhere/);
 edit('shape-stroke','#ff0000');gesture($,event,{clientX:100,clientY:100},{clientX:300,clientY:200});
 const doc=await save(),line=doc.stage.objects[0];assert.equal(doc.stage.objects.length,1);assert.equal(line.graphic.type,'Line');assert.equal(line.graphic.Line.strokeColor,'#ff0000');assert.equal(line.constraints.startConstraint,undefined);assert.equal(line.constraints.endConstraint,undefined);
 command('undo');assert.equal((await save()).stage.objects.length,0);command('redo');assert.deepEqual(await save(),doc);await open(doc);assert.deepEqual(await save(),doc);
}));
for(const mode of ['free-to-shape','shape-to-free','shape-to-shape','body-to-free'])test(`free line: ${mode} attaches only intended endpoints`,()=>simulated(async({$,event,open,save,q})=>{
 const {doc,a,b}=connectionFixture();await open(doc);$('straight-line-tool').click();
 const from=mode==='free-to-shape'?{clientX:40,clientY:40}:mode==='body-to-free'?{clientX:180,clientY:140}:portPointer(portNode($,a,'right'));
 const node=mode==='free-to-shape'?$('page-background'):mode==='body-to-free'?q(`[data-object-id="${a}"]`):portNode($,a,'right');
 event(node,'pointerdown',from);const to=mode.endsWith('to-shape')?portPointer(portNode($,b,'left')):{clientX:650,clientY:450};event($('diagram-canvas'),'pointermove',to);assert.ok($('connection-overlay').querySelector('[data-connection-preview]'));event($('diagram-canvas'),'pointerup',to);
 const result=await save(),line=result.stage.objects.find(o=>o.graphic?.type==='Line');assert.ok(line,$('toast').textContent);assert.equal(line.constraints.startConstraint?.StartPositionConstraint.nodeId,mode==='free-to-shape'?undefined:a);assert.equal(line.constraints.endConstraint?.EndPositionConstraint.nodeId,mode.endsWith('to-shape')?b:undefined);
}));
for(const cancel of ['Escape','pointercancel','lostpointercapture','switch','blur'])test(`free line: ${cancel} cancels without edits`,()=>simulated(async({$,win,event,key,save})=>{
 const before=await save();$('straight-line-tool').click();event($('page-background'),'pointerdown',{clientX:100,clientY:100});event($('diagram-canvas'),'pointermove',{clientX:300,clientY:300});
 if(cancel==='Escape')key($('canvas-viewport'),'Escape');else if(cancel==='switch')$('hand-tool').click();else if(cancel==='blur')event(win,'blur');else event($('diagram-canvas'),cancel);
 event($('diagram-canvas'),'pointerup',{clientX:300,clientY:300});assert.deepEqual(await save(),before);assert.equal($('diagram-canvas').hasPointerCapture(1),false);
}));
test('free line: clicks and other pointer IDs never create stray lines',()=>simulated(async({$,event,save})=>{
 $('straight-line-tool').click();gesture($,event,{clientX:100,clientY:100},{clientX:100,clientY:100});assert.equal((await save()).stage.objects.length,0);
 event($('page-background'),'pointerdown',{clientX:100,clientY:100});event($('diagram-canvas'),'pointermove',{clientX:300,clientY:200,pointerId:2});event($('diagram-canvas'),'pointerup',{clientX:300,clientY:200,pointerId:2});assert.equal((await save()).stage.objects.length,0);event($('diagram-canvas'),'pointercancel');
}));
test('free line: opening another document interrupts drawing without reverting the new document',()=>simulated(async({$,event,open,save})=>{
 const {doc}=connectionFixture();await open(doc);$('straight-line-tool').click();event($('page-background'),'pointerdown',{clientX:600,clientY:500});event($('diagram-canvas'),'pointermove',{clientX:800,clientY:500});const next=createDocument();addShape(next,'ellipse',{x:50,y:60});await open(next);event($('diagram-canvas'),'pointerup',{clientX:800,clientY:500});assert.deepEqual(await save(),next);
}));
test('free line: keyboard shortcut keeps accessible state and existing keyboard connection workflow',()=>simulated(async({$,key,open,save})=>{
 const {doc,a,b}=connectionFixture();await open(doc);key($('canvas-viewport'),'6',{ctrlKey:true});assert.equal($('straight-line-tool').getAttribute('aria-pressed'),'true');
 for(const [id,name] of [[a,'right'],[b,'left']]){const port=portNode($,id,name);assert.equal(port.getAttribute('role'),'button');port.focus();key(port,'Enter');}
 const result=await save();assert.equal(result.stage.objects.length,3);assert.equal($('select-tool').getAttribute('aria-pressed'),'true');
}));

test('free line: dropping on a shape body highlights and attaches its nearest port',()=>simulated(async({win,$,q,event,open,save})=>{
 const {doc,b}=connectionFixture();await open(doc);$('straight-line-tool').click();event($('page-background'),'pointerdown',{clientX:40,clientY:40});win.document.elementsFromPoint=()=>[q(`[data-object-id="${b}"]`)];const to={clientX:440,clientY:240};event($('diagram-canvas'),'pointermove',to);assert.ok($('connection-overlay').querySelector('.connection-target'));event($('diagram-canvas'),'pointerup',to);const line=(await save()).stage.objects.find(o=>o.graphic?.type==='Line');assert.equal(line.constraints.endConstraint.EndPositionConstraint.nodeId,b);
}));
