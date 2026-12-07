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
 try{await import(`../src/editor.js?import-help-test=${++sequence}`);await settle();await run({win,$,q,event,key,command,objects,selected,select,edit,save,open,add,downloads});assert.deepEqual(errors,[],'No uncaught editor event errors');}
 finally{await win.happyDOM.close();URL.createObjectURL=create;URL.revokeObjectURL=revoke;for(const [name,descriptor]of originals)if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}
}


import {supportedFormats} from '../src/formats.js';

test('Help exposes supported diagram imports separately from native files and images', async t => {
 const window = new Window({settings:{disableCSSFileLoading:true,disableJavaScriptFileLoading:true,disableJavaScriptEvaluation:true}});
 t.after(() => window.happyDOM.close());
 window.document.write(source);
 const document = window.document, dialog = document.getElementById('compatibility-dialog');
 assert.match(document.querySelector('[data-command="help"]').textContent, /import formats/);
 assert.equal(document.getElementById(dialog.getAttribute('aria-labelledby')).textContent, 'Shortcuts & import formats');
 const section = document.getElementById('help-import-formats'), formats = section.querySelector('dl').textContent;
 const extensions = supportedFormats.filter(format => format.id !== 'gluffy').flatMap(format => format.extensions);
 assert.deepEqual(document.getElementById('import-input').accept.split(','), ['.gliffy','.gon','.gxml','.json','.drawio','.xml','.vdx','.vsdx']);
 for (const extension of extensions) assert.ok(formats.includes(`.${extension}`), `Help documents .${extension}`);
 for (const text of ['not legacy .vsd','Not legacy XML-only GXML','read-only','Download edits as .gluffy','Insert → Image…','PNG, JPG/JPEG, GIF, WebP or simple SVG','not editable diagram shapes or connectors','PDF is an export option, not an import format']) assert.ok(section.textContent.includes(text), text);
 assert.match(dialog.textContent, /File → Open .gluffy/);
 assert.match(dialog.textContent, /Keyboard shortcuts/);
});


test('Help opens and closes repeatedly without changing the document', () => simulated(async ({$,q,command,save,add}) => {
 add();
 const before = await save();
 for (let i=0; i<3; i++) {
  const trigger=q('[data-command="help"]');
  trigger.closest('details').open=true;
  command('help');
  assert.equal($('compatibility-dialog').open,true);
  assert.equal(trigger.closest('details').open,false);
  $('close-help').click();
  assert.equal($('compatibility-dialog').open,false);
 }
 assert.deepEqual(await save(),before);
}));
