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
 try{await import(`../src/editor.js?text-background-test=${++sequence}`);await settle();await run({win,$,q,event,key,command,objects,selected,select,edit,save,open,add,downloads});assert.deepEqual(errors,[],'No uncaught editor event errors');}
 finally{await win.happyDOM.close();URL.createObjectURL=create;URL.revokeObjectURL=revoke;for(const [name,descriptor]of originals)if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}
}


test('compact background control fills a whole shape label without changing the shape fill; No Fill and undo work',()=>simulated(async({$,q,edit,save,command,select,objects,add})=>{
 add();const before=await save(),raw=before.stage.objects[0],id=raw.id,source=raw.children[0].graphic.Text.html;
 assert.equal($('text-background').closest('.colour-picker').id,'text-background-picker');
 const trigger=q('[aria-controls="text-background-picker"]');assert.equal(trigger.getAttribute('aria-label'),'Text and background colours');
 trigger.click();assert.equal($('text-background-picker').hidden,false);edit('text-background','#ffe680');
 assert.equal(q('[data-text-background]').getAttribute('fill'),'#ffe680');const filled=await save();
 assert.equal(filled.stage.objects[0].graphic.Shape.fillColor,raw.graphic.Shape.fillColor);assert.equal(filled.stage.objects[0].children[0].graphic.Text.html,source);
 command('undo');assert.deepEqual(await save(),before);command('redo');select(objects()[0]);
 q('[aria-controls="text-background-picker"]').click();[...$('text-background-picker').querySelectorAll('button')].find(b=>b.textContent==='No Fill').click();
 assert.equal(q('[data-text-background]'),null);assert.equal($('text-background').value,'none');
 command('undo');assert.equal(q('[data-text-background]').getAttribute('fill'),'#ffe680');
}));

test('standalone background applies with a caret, cancels atomically, persists and appears in SVG export',()=>simulated(async({win,$,q,open,event,edit,objects,key,command,save,downloads})=>{
 const fixture=createDocument();const id=addShape(fixture,'text',{text:'Standalone text'});fixture.stage.objects[0].future={preserve:true};await open(fixture);
 event(objects()[0],'dblclick');const editor=$('inline-editor');win.getSelection().collapse(editor.firstChild,0);event(editor,'keyup');
 assert.equal($('inline-size').disabled,true);assert.equal($('inline-background').disabled,false);
 q('[aria-controls="inline-background-picker"]').click();edit('inline-background','#3b82f680');assert.match(editor.style.backgroundColor,/rgba|#/);
 key($('inline-background'),'Escape');assert.equal(editor.hidden,false);key(editor,'Escape');assert.deepEqual(await save(),fixture);
 event(objects()[0],'dblclick');edit('inline-background','#ffe680');completeText($);assert.equal(q('[data-text-background]').getAttribute('fill'),'#ffe680');
 const changed=await save();assert.equal(changed.stage.objects[0].gluffy.style.textBackground,'#ffe680');assert.deepEqual(changed.stage.objects[0].future,{preserve:true});
 command('export');$('perform-export').click();const svg=await downloads.at(-1).blob.text();assert.match(svg,/<rect[^>]*fill="#ffe680"/);assert.doesNotMatch(svg,/data-text-background/);
 $('export-dialog').close();await open(changed);assert.equal(q('[data-text-background]').getAttribute('fill'),'#ffe680');
}));

test('connector label backgrounds are independent while the selected-line control handles all labels and mixed state',()=>simulated(async({$,q,open,event,edit,command,save,select})=>{
 const {setConnectorLabel}=await import('../src/connector-labels.js');const fixture=createDocument(),a=addShape(fixture,'rect',{text:'A'}),b=addShape(fixture,'rect',{x:400,text:'B'}),id=addConnector(fixture,a,b);
 const first=setConnectorLabel(fixture,id,{position:.2,html:'First'}),second=setConnectorLabel(fixture,id,{position:.8,html:'Second'});const old=fixture.stage.objects.at(-1).children[1];old.graphic.Text.html='<p custom="preserve"><b>Second</b></p>';old.future={opaque:1};await open(fixture);
 assert.equal(q(`[data-connector-label="${first}"] rect`).getAttribute('fill'),'none');
 event(q(`[data-connector-label="${second}"] rect`),'dblclick');edit('inline-background','#eab308');completeText($);
 assert.equal(q(`[data-connector-label="${first}"] rect`).getAttribute('fill'),'none');assert.equal(q(`[data-connector-label="${second}"] rect`).getAttribute('fill'),'#eab308');
 const saved=await save();assert.equal(saved.stage.objects.at(-1).children[1].graphic.Text.html,old.graphic.Text.html);assert.deepEqual(saved.stage.objects.at(-1).children[1].future,old.future);
 select(q(`[data-object-id="${id}"]`));assert.equal($('text-background').dataset.mixed,'true');edit('text-background','#ffffff');
 for(const label of [first,second])assert.equal(q(`[data-connector-label="${label}"] rect`).getAttribute('fill'),'#ffffff');
 command('undo');assert.equal(q(`[data-connector-label="${first}"] rect`).getAttribute('fill'),'none');assert.equal(q(`[data-connector-label="${second}"] rect`).getAttribute('fill'),'#eab308');
}));

test('new text commits its first background with typing in one undo step and later sessions start at No Fill',()=>simulated(async({$,q,command,key,edit,save})=>{
 const before=await save();$('text-tool').click();key($('canvas-viewport'),'Enter');$('inline-editor').textContent='New';edit('inline-background','#22c55e');completeText($);
 const saved=await save();assert.equal(saved.stage.objects.length,1);assert.equal(saved.stage.objects[0].gluffy.style.textBackground,'#22c55e');command('undo');assert.deepEqual(await save(),before);
 $('text-tool').click();key($('canvas-viewport'),'Enter');assert.equal($('inline-background').value,'none');key($('inline-editor'),'Escape');assert.deepEqual(await save(),before);
}));

test('imported label backgrounds stay transparent by default and a background-only edit preserves imported HTML and opaque fields',()=>simulated(async({$,q,open,select,edit,save,command})=>{
 const source=JSON.parse(await readFile(new URL('../fixtures/imports/sample.gliffy',import.meta.url),'utf8'));
 await open(source,'Imported.gliffy');const imported=await save(),candidate=imported.stage.objects.find(raw=>raw.graphic?.type==='Shape'&&raw.children?.some(child=>child.graphic?.type==='Text'));
 assert.ok(candidate);const label=candidate.children.find(child=>child.graphic?.type==='Text');select(q(`[data-object-id="${candidate.id}"]`));
 assert.equal($('text-background').value,'none');edit('text-background','#abcdef');const changed=await save(),next=changed.stage.objects.find(raw=>raw.id===candidate.id).children.find(child=>child.id===label.id);
 assert.equal(next.graphic.Text.html,label.graphic.Text.html);assert.equal(next.gluffy.style.textBackground,'#abcdef');const unchanged=structuredClone(next);delete unchanged.gluffy.style.textBackground;if(!Object.keys(unchanged.gluffy.style).length)delete unchanged.gluffy.style;if(!Object.keys(unchanged.gluffy).length)delete unchanged.gluffy;
 const original=structuredClone(label);if(original.gluffy?.style&&!Object.keys(original.gluffy.style).length)delete original.gluffy.style;if(original.gluffy&&!Object.keys(original.gluffy).length)delete original.gluffy;assert.deepEqual(unchanged,original);
 command('undo');assert.deepEqual(await save(),imported);
}));
