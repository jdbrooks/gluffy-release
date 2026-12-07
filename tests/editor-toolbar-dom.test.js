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
 try{await import(`../src/editor.js?toolbar-dom-test=${++sequence}`);await settle();await run({win,$,q,event,key,command,objects,selected,select,edit,save,open,add,downloads});assert.deepEqual(errors,[],'No uncaught editor event errors');}
 finally{await win.happyDOM.close();URL.createObjectURL=create;URL.revokeObjectURL=revoke;for(const [name,descriptor]of originals)if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}
}

// Keep toolbar cases in their own test process so fresh editor imports stay within the 512 MB heap cap.
function roundedConnectorFixture(){
 const doc=createDocument(),a=addShape(doc,'rect',{x:100,y:100,text:'Source'}),b=addShape(doc,'rect',{x:500,y:300,text:'Target'}),id=addConnector(doc,a,b),line=doc.stage.objects.find(o=>o.id===id);
 line.graphic.Line.ortho=true;line.graphic.Line.interpolationType='orthogonal';line.graphic.Line.cornerRadius=12;line.graphic.Line.controlPath=[[0,0],[150,0],[150,200],[340,200]];line.vendor={preserved:true};
 return {doc,id};
}

function connectionFixture(){const doc=createDocument(),a=addShape(doc,'rect',{x:100,y:100,width:120,height:80,text:'Source'}),b=addShape(doc,'ellipse',{x:400,y:200,width:120,height:80,text:'Target'});return {doc,a,b};}

async function labelFixture(){const {connectShapes}=await import('../src/connectors.js');const doc=createDocument(),a=addShape(doc,'rect',{x:0,y:100,width:100,height:60,text:'A'}),b=addShape(doc,'rect',{x:500,y:100,width:100,height:60,text:'B'});return {doc,a,b,id:connectShapes(doc,a,b,{route:'straight',startPort:'right',endPort:'left'})};}

const connectorQuickPanels=['line-thickness-properties','line-start-properties','line-end-properties','line-style-properties'];
test('DOM simulation: connector quick controls reuse fields and remain disabled for a locked line',()=>simulated(async({$,q,open,select,objects,command})=>{
 const {doc,id}=await labelFixture();await open(doc);select(q(`[data-object-id="${id}"]`));
 for(const id of connectorQuickPanels)assert.equal($(id).hidden,false,id);
 const controls=[...$('properties-form').children].map(node=>node.id),styleIndex=controls.indexOf('line-style-properties');assert.deepEqual(controls.slice(styleIndex,styleIndex+3),['line-style-properties','route-properties','swap-line-ends']);
 assert.equal($('shape-stroke-width').closest('details').id,'line-thickness-properties');assert.equal($('shape-dash').closest('details').id,'line-style-properties');
 assert.equal($('line-start-arrow').closest('details').id,'line-start-properties');assert.equal($('line-end-arrow').closest('details').id,'line-end-properties');
 assert.equal(q('#connector-properties #line-start-arrow'),null);assert.equal(q('#appearance-properties #shape-stroke-width'),null);
 $('line-start-properties').querySelector('summary').click();command('lock');assert.equal($('properties-form').hidden,false);assert.equal($('text-size').disabled,true);for(const id of connectorQuickPanels){assert.equal($(id).hidden,false);assert.equal($(id).querySelector('summary').getAttribute('aria-disabled'),'true');}
 assert.equal($('line-route').disabled,true);assert.equal($('route-properties').querySelector('summary').getAttribute('aria-disabled'),'true');
 $('selection-lock').click();for(const id of connectorQuickPanels)assert.equal($(id).hidden,false);
 select(objects().find(node=>node.dataset.objectId!==String(id)));for(const id of connectorQuickPanels)assert.equal($(id).hidden,false);assert.equal($('line-start-properties').querySelector('summary').getAttribute('aria-disabled'),'true');
 assert.equal($('shape-stroke-width').closest('details').id,'line-thickness-properties');assert.equal($('shape-dash').closest('details').id,'line-style-properties');
 select(q(`[data-object-id="${id}"]`),{shiftKey:true});for(const id of connectorQuickPanels)assert.equal($(id).hidden,false,'Mixed selection keeps the same toolbar controls');
 assert.equal($('line-route').disabled,false);assert.equal($('line-route').getAttribute('aria-label'),'New line route');
 assert.equal(q('#line-thickness-properties #shape-stroke-width'),$('shape-stroke-width'));
}));
test('DOM simulation: line thickness presets and custom width preserve selection with one undo step',()=>simulated(async({win,$,q,open,select,save,command,edit,selected})=>{
 const {doc,id}=await labelFixture();await open(doc);select(q(`[data-object-id="${id}"]`));const before=await save();
 const panel=$('line-thickness-properties');panel.querySelector('summary').click();q('[data-line-width="6"]').click();
 assert.equal(panel.open,false);assert.equal(win.document.activeElement,panel.querySelector('summary'));assert.equal(selected()[0].dataset.objectId,String(id));
 let changed=await save();assert.equal(changed.stage.objects.find(o=>o.id===id).graphic.Line.strokeWidth,6);assert.equal(q('[data-line-width="6"]').getAttribute('aria-pressed'),'true');assert.equal(panel.querySelector('summary').getAttribute('aria-label'),'Line thickness: 6 pixels');
 command('undo');assert.deepEqual(await save(),before);command('redo');assert.deepEqual(await save(),changed);
 select(q(`[data-object-id="${id}"]`));edit('shape-stroke-width',2.75);assert.equal((await save()).stage.objects.find(o=>o.id===id).graphic.Line.strokeWidth,2.75);assert.equal(panel.querySelector('summary').getAttribute('aria-label'),'Line thickness: 2.75 pixels');
}));
test('DOM simulation: connector arrow ends change independently through every quick-picker option',()=>simulated(async({$,q,open,select,edit,save,command})=>{
 const {doc,id}=await labelFixture();doc.stage.objects.find(o=>o.id===id).vendor={keep:'unknown metadata'};await open(doc);select(q(`[data-object-id="${id}"]`));
 const native=[0,2,1,7,15,14,16];
 for(const end of ['start','end'])for(const [value,expected]of native.entries()){
  select(q(`[data-object-id="${id}"]`));const before=await save(),beforeLine=before.stage.objects.find(o=>o.id===id),summary=$(`line-${end}-properties`).querySelector('summary'),beforeIcon=summary.querySelector('svg').outerHTML;edit(`line-${end}-arrow`,value);const changed=await save(),line=changed.stage.objects.find(o=>o.id===id);
  const icon=summary.querySelector('svg').outerHTML,panel=$(`line-${end}-properties`);summary.click();
  const choiceIcon=panel.querySelector(`[data-connector-value="${value}"] svg`);
  if(value===0){assert.equal(summary.querySelector('text').textContent,end==='start'?'S':'E');assert.equal(summary.querySelectorAll('path').length,1);}
  else assert.equal(icon,choiceIcon.outerHTML,'toolbar must show the selected arrow preview');
  panel.open=false;
  assert.equal(line.graphic.Line[`${end}Arrow`],expected);assert.equal(line.graphic.Line[end==='start'?'endArrow':'startArrow'],beforeLine.graphic.Line[end==='start'?'endArrow':'startArrow']);
  assert.deepEqual(line.graphic.Line.controlPath,beforeLine.graphic.Line.controlPath);assert.deepEqual(line.constraints,beforeLine.constraints);assert.deepEqual(line.vendor,beforeLine.vendor);assert.deepEqual(line.children,beforeLine.children);
  if(!isDeepStrictEqual(changed,before)){command('undo');assert.deepEqual(await save(),before);select(q(`[data-object-id="${id}"]`));assert.equal(summary.querySelector('svg').outerHTML,beforeIcon);command('redo');assert.deepEqual(await save(),changed);select(q(`[data-object-id="${id}"]`));assert.equal(summary.querySelector('svg').outerHTML,icon);}
 }
 select(q(`[data-object-id="${id}"]`));assert.match($('line-end-properties').querySelector('summary').getAttribute('aria-label'),/Bar/);
}));
test('DOM simulation: quick line style updates its preview and rendered stroke',()=>simulated(async({$,q,open,select,edit,save,command})=>{
 const {doc,id}=await labelFixture();await open(doc);select(q(`[data-object-id="${id}"]`));
 for(const [value,label,array]of [['dash','Dashed','6 4'],['dot','Dotted','2 4'],['dashdot','Dash-dot','10 4 2 4'],['solid','Solid',null]]){
  select(q(`[data-object-id="${id}"]`));const before=await save();edit('shape-dash',value);const saved=await save();assert.equal(saved.stage.objects.find(o=>o.id===id).graphic.Line.dashStyle,value);
  assert.equal($('line-style-properties').querySelector('summary').getAttribute('aria-label'),`Line style: ${label}`);assert.equal(q(`[data-object-id="${id}"] [data-connector-visible]`).getAttribute('stroke-dasharray'),array);
  command('undo');assert.deepEqual(await save(),before);command('redo');assert.deepEqual(await save(),saved);
 }
}));
test('DOM simulation: imported arrow variants and dash arrays stay explicit and unchanged until chosen',()=>simulated(async({$,q,open,select,edit,save})=>{
 const {doc,id}=await labelFixture(),line=doc.stage.objects.find(o=>o.id===id);delete line.gluffyConnector;delete line.gluffy?.style;line.graphic.Line.startArrow=3;line.graphic.Line.endArrow=99;line.graphic.Line.dashStyle=[13,2,1,2];line.vendor={opaque:true};await open(doc);select(q(`[data-object-id="${id}"]`));const before=await save();
 for(const id of ['line-start-arrow','line-end-arrow','shape-dash'])assert.equal($(id).value,'__imported__');
 const startIcon=$('line-start-properties').querySelector('summary svg'),endIcon=$('line-end-properties').querySelector('summary svg');
 assert.equal(startIcon.lastChild.getAttribute('fill'),'white','imported hollow triangle stays hollow');
 assert.equal(startIcon.lastChild.getAttribute('transform'),'translate(36 0) scale(-1 1)');
 assert.equal(endIcon.querySelector('text').textContent,'?','unknown imported arrow is not shown as a triangle');
 for(const id of connectorQuickPanels){$(id).querySelector('summary').click();$(id).querySelector('summary').click();}assert.deepEqual(await save(),before);
 edit('shape-stroke-width',4);const styled=(await save()).stage.objects.find(o=>o.id===id);assert.equal(styled.graphic.Line.startArrow,3);assert.equal(styled.graphic.Line.endArrow,99);assert.deepEqual(styled.graphic.Line.dashStyle,[13,2,1,2]);assert.deepEqual(styled.graphic.Line.controlPath,line.graphic.Line.controlPath);
 edit('line-end-arrow','2');const changed=(await save()).stage.objects.find(o=>o.id===id);assert.equal(changed.graphic.Line.startArrow,3);assert.equal(changed.graphic.Line.endArrow,1);assert.deepEqual(changed.vendor,line.vendor);
}));
test('DOM simulation: quick connector keyboard dismissal and invalid pending fields are safe',()=>simulated(async({win,$,q,open,select,event,key,save})=>{
 const {doc,id}=await labelFixture();await open(doc);select(q(`[data-object-id="${id}"]`));const before=await save(),panel=$('line-thickness-properties'),input=$('shape-stroke-width');
 panel.querySelector('summary').click();input.focus();input.value='';event(input,'input');q('[data-line-width="8"]').click();assert.equal(panel.open,true);assert.equal(input.getAttribute('aria-invalid'),'true');assert.equal(win.document.activeElement,input);
 key(input,'Escape');assert.equal(panel.open,false);assert.equal(input.getAttribute('aria-invalid'),null);assert.equal(win.document.activeElement,panel.querySelector('summary'));assert.deepEqual(await save(),before);
 for(const id of ['line-start-arrow','line-end-arrow','shape-dash']){$(id).focus();key($(id),'Delete');key($(id),'ArrowRight');}assert.deepEqual(await save(),before);
}));

test('DOM simulation: Text tool places standalone text, commits once and cancels cleanly',()=>simulated(async({$,event,key,objects,save,add,select})=>{
 const viewport=$('canvas-viewport'),canvas=$('diagram-canvas'),editor=$('inline-editor');
 $('text-tool').click();assert.equal($('text-tool').getAttribute('aria-pressed'),'true');assert.equal($('select-tool').getAttribute('aria-pressed'),'false');assert.equal(objects().length,0);
 key(viewport,'t',{repeat:true});key(viewport,'t');assert.equal(objects().length,0);assert.equal($('text-tool').getAttribute('aria-pressed'),'true');
 event(canvas,'pointerdown',{clientX:240,clientY:180});event(canvas,'pointerup');assert.equal(objects().length,1);assert.equal(editor.hidden,false);assert.equal($('text-tool').getAttribute('aria-pressed'),'false');
 editor.innerHTML='A standalone note';key(editor,'Enter',{ctrlKey:true});assert.equal(editor.hidden,true);
 let document=await save(),text=document.stage.objects[0];assert.equal(text.graphic.type,'Text');assert.match(text.graphic.Text.html,/A standalone note/);assert.equal(text.x,240);assert.equal(text.y,180);
 $('undo').click();assert.equal(objects().length,0);$('redo').click();assert.equal(objects().length,1);assert.match((await save()).stage.objects[0].graphic.Text.html,/A standalone note/);
 $('undo').click();key(viewport,'t');key(viewport,'Enter');assert.equal(editor.hidden,false);key(editor,'Escape');assert.equal(objects().length,0);assert.equal($('redo').disabled,false);$('redo').click();assert.equal(objects().length,1);
 key(viewport,'t');key(viewport,'Enter');editor.innerHTML='';completeText($);assert.equal(objects().length,1);
 key(viewport,'t');key(viewport,'Escape');assert.equal($('text-tool').getAttribute('aria-pressed'),'false');assert.equal(objects().length,1);
 key(viewport,'t');$('hand-tool').click();assert.equal($('text-tool').getAttribute('aria-pressed'),'false');assert.equal($('hand-tool').getAttribute('aria-pressed'),'true');
 key(viewport,'t');$('connect-tool').click();assert.equal($('text-tool').getAttribute('aria-pressed'),'false');assert.equal($('connect-tool').getAttribute('aria-pressed'),'true');
 key(viewport,'t');$('select-tool').click();assert.equal($('text-tool').getAttribute('aria-pressed'),'false');
 key($('shape-search'),'t');assert.equal($('text-tool').getAttribute('aria-pressed'),'false');
 key(viewport,'t');key(viewport,'Enter');editor.innerHTML='Keep when switching tools';$('hand-tool').click();assert.equal(editor.hidden,true);assert.equal(objects().length,2);assert.match((await save()).stage.objects[1].graphic.Text.html,/Keep when switching tools/);
 $('undo').click();assert.equal(objects().length,1);
}));

test('DOM simulation: keyboard Text creation centres the box and preserves imported unknown data',()=>simulated(async({$,key,objects,open,save})=>{
 const imported=createDocument();imported.stage.customStageData={sentinel:['untouched']};imported.customDocumentData={keep:true};addShape(imported,'rect',{text:'Original'});imported.stage.objects[0].vendorExtension={opaque:'preserve'};
 await open(imported);const before=await save();
 const view=$('diagram-canvas').getAttribute('viewBox').split(/\s+/).map(Number);
 key($('canvas-viewport'),'t');key($('canvas-viewport'),'Enter');assert.equal(objects().length,2);$('inline-editor').innerHTML='Keyboard note';completeText($);
 const after=await save(),text=after.stage.objects.at(-1);assert.deepEqual(after.stage.objects[0],before.stage.objects[0]);assert.deepEqual(after.stage.customStageData,before.stage.customStageData);assert.deepEqual(after.customDocumentData,before.customDocumentData);
 const snap=n=>before.stage.snapToGrid?Math.round(n/20)*20:n;
 assert.equal(text.x,snap(view[0]+view[2]/2-90));assert.equal(text.y,snap(view[1]+view[3]/2-25));assert.equal(text.graphic.type,'Text');
 $('undo').click();assert.deepEqual((await save()).stage.objects,before.stage.objects);
}));

test('DOM simulation: Text tool ignores typing fields, pans temporarily and rejects hidden or locked layers',()=>simulated(async({$,key,event,objects,open,save})=>{
 const viewport=$('canvas-viewport'),canvas=$('diagram-canvas');
 for(const input of [$('shape-search'),$('document-name'),$('text-value')].filter(Boolean)){key(input,'t');assert.equal($('text-tool').getAttribute('aria-pressed'),'false');}
 key(viewport,'t');key(viewport,' ');event(canvas,'pointerdown');event(canvas,'pointermove',{clientX:160,clientY:150});event(canvas,'pointerup');event(viewport,'keyup',{key:' '});assert.equal(objects().length,0);assert.equal($('text-tool').getAttribute('aria-pressed'),'true');
 key(viewport,'Enter');$('inline-editor').innerHTML='Undo while editing';$('undo').click();assert.equal($('inline-editor').hidden,true);assert.equal(objects().length,0);$('redo').click();assert.match((await save()).stage.objects[0].graphic.Text.html,/Undo while editing/);
 for(const props of [{locked:true},{visible:false}]){
  const doc=createDocument();doc.stage.layers=[{guid:'test-layer',name:'Test layer',active:true,visible:true,locked:false,...props}];await open(doc);key(viewport,'t');key(viewport,'Enter');assert.equal(objects().length,0);assert.equal($('inline-editor').hidden,true);assert.match($('toast').textContent,/visible, unlocked layer/);
 }
}));

test('DOM simulation: contextual Arrange explains thresholds and executes align distribute group and order',()=>simulated(async({$,q,add,select,edit,save,objects})=>{
 const arrange=name=>q(`#arrange-properties [data-command="${name}"]`),first=add();
 assert.equal(arrange('align-left').disabled,true);assert.equal(arrange('distribute-horizontal').disabled,true);assert.match($('arrange-hint').textContent,/two objects/);
 edit('shape-x',40);const second=add();edit('shape-x',300);select(first,{shiftKey:true});assert.equal(arrange('align-left').disabled,false);assert.equal(arrange('distribute-horizontal').disabled,true);
 arrange('align-left').click();let doc=await save();assert.equal(doc.stage.objects[0].x,doc.stage.objects[1].x);
 const third=add();edit('shape-x',600);select(first,{shiftKey:true});select(second,{shiftKey:true});assert.equal(arrange('distribute-horizontal').disabled,false);arrange('distribute-horizontal').click();
 arrange('group').click();assert.equal((await save()).stage.objects.length,1);assert.equal(arrange('ungroup').disabled,false);arrange('ungroup').click();assert.equal(objects().length,3);
}));

test('DOM simulation: quick style controls preserve mixed values and undo through the original fields',()=>simulated(async({$,q,add,select,edit,save,command})=>{
 const first=add();edit('shape-fill','#abc123');edit('text-size',24);edit('shape-text','First');const second=add();select(first,{shiftKey:true});assert.equal($('shape-fill').dataset.mixed,'true');assert.equal($('text-size').dataset.mixed,'true');
 const before=await save();for(const name of ['fill-properties','stroke-properties','text-properties']){$(name).querySelector('summary').click();$(name).querySelector('summary').click();}assert.deepEqual(await save(),before);
 $('text-bold').checked=true;$('text-bold').dispatchEvent(new window.Event('change',{bubbles:true}));let after=await save();assert.ok(after.stage.objects.every(o=>o.gluffy.style.fontWeight==='bold'));command('undo');assert.deepEqual(await save(),before);
 select(first);q('#style-commands [data-command="copy-style"]').click();select(second);assert.equal(q('#style-commands [data-command="paste-style"]').disabled,false);q('#style-commands [data-command="paste-style"]').click();after=await save();assert.equal(after.stage.objects.find(o=>String(o.id)===second.dataset.objectId).graphic.Shape.fillColor,'#abc123');
}));

test('DOM simulation: selected line colour route and swap ends are independent undoable controls',()=>simulated(async({$,q,open,select,edit,save,command})=>{
 const {doc,id}=roundedConnectorFixture();await open(doc);select(q(`[data-object-id="${id}"]`));
 assert.equal($('stroke-properties').querySelector('.quick-control-name').textContent,'Line colour');assert.equal($('fill-properties').hidden,false);assert.equal($('fill-properties').querySelector('summary').getAttribute('aria-disabled'),'true');assert.equal($('route-properties').hidden,false);
 assert.deepEqual([...$('line-route').options].map(o=>o.value),[...$('connector-route').options].map(o=>o.value));assert.equal($('line-route').value,'rounded');
 const before=await save();edit('shape-stroke','#123abc');assert.equal((await save()).stage.objects.find(o=>o.id===id).graphic.Line.strokeColor,'#123abc');command('undo');assert.deepEqual(await save(),before);select(q(`[data-object-id="${id}"]`));
 edit('line-start-arrow','3');edit('line-end-arrow','4');const arrows=await save();$('swap-line-ends').click();const after=await save(),a=arrows.stage.objects.find(o=>o.id===id),b=after.stage.objects.find(o=>o.id===id);assert.deepEqual(b.graphic.Line.startArrow,a.graphic.Line.endArrow);assert.deepEqual(b.graphic.Line.endArrow,a.graphic.Line.startArrow);assert.deepEqual(b.constraints,a.constraints);assert.deepEqual(b.children,a.children);command('undo');assert.deepEqual(await save(),arrows);
}));

test('DOM simulation: match and fit commands use one undo step and reject locked selections',()=>simulated(async({$,q,add,select,edit,save,command})=>{
 const first=add();edit('shape-width',220);edit('shape-height',150);edit('shape-text','A labelled object');const second=add();edit('shape-width',100);select(first);select(second,{shiftKey:true});
 const before=await save();q('#arrange-properties [data-command="match-size"]').click();const after=await save();assert.ok(Math.abs(after.stage.objects[1].width-220)<1e-8);assert.ok(Math.abs(after.stage.objects[1].height-150)<1e-8);command('undo');assert.deepEqual(await save(),before);
 select(first);assert.equal(q('#arrange-properties [data-command="fit-text"]').disabled,false);q('#arrange-properties [data-command="fit-text"]').click();assert.notEqual((await save()).stage.objects[0].height,150);command('undo');assert.deepEqual(await save(),before);
 select(first);$('selection-lock').click();assert.equal(q('#arrange-properties [data-command="fit-text"]').disabled,true);assert.equal(q('.selection-actions-quick [data-command="delete"]').disabled,true);assert.equal($('selection-lock').getAttribute('aria-label'),'Unlock selected objects');$('selection-lock').click();assert.equal(q('#arrange-properties [data-command="fit-text"]').disabled,false);
}));

for(const name of ['table','swimlane-horizontal','swimlane-vertical','chart-bar','chart-pie'])test(`DOM simulation: Insert creates ${name} and exposes its existing data editor`,()=>simulated(async({$,q,objects,save,command})=>{
 $('insert-tools').querySelector('summary').click();q(`#insert-tools [data-command="insert-${name}"]`).click();assert.equal($('insert-tools').open,false);assert.equal(objects().length,1);assert.equal($('specialist-properties'),null);const doc=await save();assert.equal(doc.stage.objects[0].gluffy.shapeId,name);command('undo');assert.equal(objects().length,0);command('redo');assert.equal(objects().length,1);
}));


test('DOM simulation: Text creates only free text with no visible shape or box',()=>simulated(async({$,q,event,save,objects})=>{
 assert.equal($('text-tool').textContent,'Text');$('text-tool').click();event($('page-background'),'pointerdown',{clientX:250,clientY:180});$('inline-editor').textContent='Free text';completeText($);const node=objects()[0],hit=node.querySelector('rect');assert.equal(hit.getAttribute('fill'),'transparent');assert.equal(hit.getAttribute('stroke'),'none');assert.equal(node.querySelector('path,polygon,ellipse'),null);assert.ok(node.querySelector('text'));assert.equal($('fill-properties').hidden,false);assert.equal($('fill-properties').querySelector('summary').getAttribute('aria-disabled'),'true');assert.equal($('stroke-properties').hidden,false);assert.equal($('shape-stroke').disabled,true);assert.equal($('appearance-properties').hidden,true);const raw=(await save()).stage.objects[0];assert.equal(raw.graphic.type,'Text');assert.equal(raw.graphic.Shape,undefined);assert.equal(raw.gluffy.style.textAlign,'left');event($('page-background'),'pointerdown',{clientX:800,clientY:600});event($('diagram-canvas'),'pointerup',{clientX:800,clientY:600});assert.equal($('selection-overlay').children.length,0);assert.equal($('inline-editor').hidden,true);
}));


test('DOM simulation: undo to saved content replaces an older automatic working copy',()=>simulated(async({win,$,add,event,command,objects})=>{
 add();const name='Undo recovery '+sequence;$('document-name').value=name;event($('document-name'),'change');command('save-local');await settle();
 add();await new Promise(resolve=>win.setTimeout(resolve,600));command('undo');assert.equal(objects().length,1);
 command('documents');await settle();const row=[...$('document-list').querySelectorAll('.document-row')].find(row=>row.textContent.includes(name));
 [...row.querySelectorAll('button')].find(button=>button.textContent==='Open').click();await settle();assert.equal(objects().length,1);assert.match($('save-status').textContent,/Revision saved in this browser|Session only/);
}));

test('DOM simulation: undo to a blank canvas does not reopen an outdated working copy',()=>simulated(async({win,$,add,command,objects})=>{
 add();await new Promise(resolve=>win.setTimeout(resolve,600));command('undo');assert.equal(objects().length,0);
 command('documents');await settle();
 const row=$('document-list').querySelector('.document-row');assert.ok(row);[...row.querySelectorAll('button')].find(button=>button.textContent==='Open').click();await settle();assert.equal(objects().length,0);
}));


test('DOM simulation: latest row Open wins when document reads finish out of order',()=>simulated(async({$,command,objects})=>{
 const first=createDocument(),second=createDocument();addShape(first,'rect');addShape(second,'rect');addShape(second,'ellipse');
 await localWorkspace.saveDocument(first,{id:'row-open-a',name:'Open race A'});await localWorkspace.saveDocument(second,{id:'row-open-b',name:'Open race B'});
 command('documents');await settle();const original=localWorkspace.loadDocument,pending=new Map();
 localWorkspace.loadDocument=id=>new Promise(resolve=>pending.set(id,resolve));
 const click=id=>[...$('document-list').querySelector(`[data-document-id="${id}"]`).querySelectorAll('button')].find(button=>button.textContent==='Open').click();
 try{click('row-open-a');await settle();click('row-open-b');await settle();
 pending.get('row-open-a')(await original('row-open-a'));await settle();assert.equal($('documents-dialog').open,true);
 pending.get('row-open-b')(await original('row-open-b'));await settle();assert.equal(objects().length,2);assert.equal($('documents-dialog').open,false);
 }finally{localWorkspace.loadDocument=original;}
}));


test('DOM simulation: restoring another row changes its document, not the active canvas',()=>simulated(async({$,add,command,event,objects})=>{
 const other=createDocument();addShape(other,'rect');await localWorkspace.saveDocument(other,{id:'other-restore',name:'Other restore'});addShape(other,'rect');await localWorkspace.saveDocument(other,{id:'other-restore',name:'Other restore'});
 add();add();add();$('document-name').value='Active restore guard '+sequence;event($('document-name'),'change');command('save-local');await settle();command('documents');await settle();
 const row=$('document-list').querySelector('[data-document-id="other-restore"]'),details=row.querySelector('details');details.open=true;event(details,'toggle');await settle();
 [...row.querySelectorAll('button')].find(button=>button.textContent==='Restore').click();await settle();
 assert.equal(objects().length,3);assert.equal((await localWorkspace.loadDocument('other-restore')).doc.stage.objects.length,1);assert.equal((await localWorkspace.listRevisions('other-restore')).length,3);
}));

test('DOM simulation: a pending restore disables competing revisions and closing never reopens Documents',()=>simulated(async({$,add,command,event,objects})=>{
 const name='Restore busy '+sequence;add();$('document-name').value=name;event($('document-name'),'change');command('save-local');await settle();add();command('save-local');await settle();add();command('save-local');await settle();
 command('documents');await settle();const row=[...$('document-list').querySelectorAll('.document-row')].find(row=>row.textContent.includes(name)),details=row.querySelector('details');details.open=true;event(details,'toggle');await settle();
 const buttons=[...row.querySelectorAll('.document-revision button')],original=localWorkspace.restoreRevision;let release,calls=0;
 localWorkspace.restoreRevision=(id,revision)=>{calls++;return new Promise((resolve,reject)=>release=()=>original(id,revision).then(resolve,reject));};
 try{buttons[0].click();await settle();assert.equal(calls,1);assert.ok(buttons.every(button=>button.disabled));buttons[1].click();await settle();assert.equal(calls,1);
 $('documents-dialog').close();release();await settle();assert.equal($('documents-dialog').open,false);assert.equal(objects().length,2);
 }finally{localWorkspace.restoreRevision=original;}
}));

test('DOM simulation: failed revision restore preserves canvas and enables retry',()=>simulated(async({$,add,command,event,objects})=>{
 const name='Restore failure '+sequence;add();$('document-name').value=name;event($('document-name'),'change');command('save-local');await settle();add();command('save-local');await settle();command('documents');await settle();
 const row=[...$('document-list').querySelectorAll('.document-row')].find(row=>row.textContent.includes(name)),details=row.querySelector('details');details.open=true;event(details,'toggle');await settle();
 const button=row.querySelector('.document-revision button'),original=localWorkspace.restoreRevision;localWorkspace.restoreRevision=async()=>{throw new Error('Synthetic restore quota failure');};
 try{button.click();await settle();assert.equal(objects().length,2);assert.equal(button.disabled,false);assert.match($('toast').textContent,/Synthetic restore quota failure/);}finally{localWorkspace.restoreRevision=original;}
}));


test('DOM simulation: pending row Open survives an earlier restore finishing',()=>simulated(async({$,add,command,event,objects})=>{
 const other=createDocument();addShape(other,'rect');addShape(other,'rect');addShape(other,'rect');await localWorkspace.saveDocument(other,{id:'open-after-restore',name:'Open after restore'});
 const name='Restore before open '+sequence;add();$('document-name').value=name;event($('document-name'),'change');command('save-local');await settle();add();command('save-local');await settle();command('documents');await settle();
 const row=[...$('document-list').querySelectorAll('.document-row')].find(row=>row.textContent.includes(name)),details=row.querySelector('details');details.open=true;event(details,'toggle');await settle();
 const restore=localWorkspace.restoreRevision,load=localWorkspace.loadDocument;let finishRestore,finishOpen;
 localWorkspace.restoreRevision=(id,revision)=>new Promise((resolve,reject)=>finishRestore=()=>restore(id,revision).then(resolve,reject));
 localWorkspace.loadDocument=id=>new Promise((resolve,reject)=>finishOpen=()=>load(id).then(resolve,reject));
 try{row.querySelector('.document-revision button').click();await settle();[...$('document-list').querySelector('[data-document-id="open-after-restore"]').querySelectorAll('button')].find(button=>button.textContent==='Open').click();await settle();
 finishRestore();await settle();finishOpen();await settle();assert.equal(objects().length,3);assert.equal($('documents-dialog').open,false);
 }finally{localWorkspace.restoreRevision=restore;localWorkspace.loadDocument=load;}
}));


test('DOM simulation: edits retained during restore use the restored saved-state baseline',()=>simulated(async({$,add,command,event,objects})=>{
 const name='Restore edited baseline '+sequence;add();$('document-name').value=name;event($('document-name'),'change');command('save-local');await settle();add();command('save-local');await settle();command('documents');await settle();
 const row=[...$('document-list').querySelectorAll('.document-row')].find(row=>row.textContent.includes(name)),details=row.querySelector('details');details.open=true;event(details,'toggle');await settle();
 const original=localWorkspace.restoreRevision;let finish;localWorkspace.restoreRevision=(id,revision)=>new Promise((resolve,reject)=>finish=()=>original(id,revision).then(resolve,reject));
 try{row.querySelector('.document-revision button').click();await settle();$('documents-dialog').close();add();finish();await settle();assert.equal(objects().length,3);command('undo');assert.equal(objects().length,2);assert.doesNotMatch($('save-status').textContent,/Revision saved in this browser|Session only/);
 }finally{localWorkspace.restoreRevision=original;}
}));


test('DOM simulation: browser-storage wording distinguishes new, pending, session and revision states',()=>simulated(async({win,$,q,add,command,downloads})=>{
 assert.equal($('save-status').textContent,'New diagram');
 for(const selector of ['.private-badge','.canvas-status > span:last-child'])assert.equal(q(selector).textContent,'Browser storage · No cloud sync');
 assert.match(q('[data-command="save"]').textContent,/Download \.gluffy/);
 assert.match(q('[data-command="save-local"]').textContent,/Save revision/);
 assert.match($('document-storage-note').textContent,/Changes are saved automatically in this browser profile/);
 assert.match($('document-storage-note').textContent,/Clearing site data can remove them/);
 add();assert.equal($('save-status').textContent,'Saving changes…');
 await new Promise(resolve=>win.setTimeout(resolve,600));
 assert.equal($('save-status').textContent,'Session only. Download to keep.');assert.equal(downloads.length,0);
 command('save-local');assert.equal($('save-status').textContent,'Saving revision…');await settle();
 assert.equal($('save-status').textContent,'Session only. Download to keep.');assert.match($('toast').textContent,/Revision kept for this session only/);
 command('documents');await settle();assert.match($('document-storage-note').textContent,/Browser storage is unavailable/);
 assert.match($('document-storage-note').textContent,/only for this session/);
 assert.match($('document-list').textContent,/Revision kept for this session/);
}));

test('DOM simulation: failed working-copy write stays unsaved until retry succeeds',()=>simulated(async({win,$,add,edit,command,downloads})=>{
 const original=localWorkspace.saveWorkingCopy;let fail=true;
 localWorkspace.saveWorkingCopy=(...args)=>fail?Promise.reject(new Error('Synthetic storage failure')):original(...args);
 try{
  add();assert.equal($('save-status').textContent,'Saving changes…');
  await new Promise(resolve=>win.setTimeout(resolve,600));
  assert.equal($('save-status').textContent,'Changes not saved. Download a copy.');assert.equal(downloads.length,0);
  fail=false;edit('shape-text','Retry write');assert.equal($('save-status').textContent,'Saving changes…');
  await new Promise(resolve=>win.setTimeout(resolve,600));
  assert.equal($('save-status').textContent,'Session only. Download to keep.');
  command('save');assert.equal($('save-status').textContent,'Download requested');assert.equal(downloads.length,1);
  assert.match($('toast').textContent,/Check your browser downloads/);
 }finally{localWorkspace.saveWorkingCopy=original;}
}));

test('DOM simulation: failed revision write does not claim a saved revision',()=>simulated(async({$ ,add,command})=>{
 add();const original=localWorkspace.saveDocument;localWorkspace.saveDocument=()=>Promise.reject(new Error('Synthetic revision failure'));
 try{command('save-local');assert.equal($('save-status').textContent,'Saving revision…');await settle();
  assert.equal($('save-status').textContent,'Revision not saved. Download a copy.');assert.match($('toast').textContent,/Synthetic revision failure/);
 }finally{localWorkspace.saveDocument=original;}
 command('save-local');await settle();assert.equal($('save-status').textContent,'Session only. Download to keep.');
}));

test('DOM simulation: formatting stays visible and disabled without an editable selection',()=>simulated(async({$,q,add,event,select,objects,command,save})=>{
 assert.equal($('selection-empty'),null);assert.equal($('selection-tools').hidden,false);assert.equal($('properties-form').hidden,false);
 for(const id of ['text-size','text-bold','shape-stroke','shape-fill'])assert.equal($(id).disabled,true,id);
 const initial=await save(),route=$('route-properties');assert.equal($('connector-types'),null);route.querySelector('summary').click();route.querySelector('[data-connector-value="rounded"]').click();assert.equal($('connector-route').value,'rounded');assert.equal($('line-route').getAttribute('aria-label'),'New line route');assert.equal($('undo').disabled,true);assert.deepEqual(await save(),initial);
 const appearance=$('appearance-properties');appearance.querySelector('summary').click();assert.equal(appearance.open,false);
 const shape=add();assert.equal($('text-size').disabled,false);const before=await save();
 event($('page-background'),'pointerdown');event($('diagram-canvas'),'pointerup');assert.equal($('properties-form').hidden,false);assert.equal($('text-size').disabled,true);assert.deepEqual(await save(),before);
 select(objects()[0]);command('lock');assert.equal($('properties-form').hidden,false);assert.equal($('text-size').disabled,true);assert.equal($('selection-lock').disabled,false);
}));

test('DOM simulation: line tools expose creation defaults without editing selected shapes or undo history',()=>simulated(async({win,$,q,open,objects,select,edit,save,command,key})=>{
 const {doc}=connectionFixture();await open(doc);select(objects()[0]);const before=await save();
 for(const tool of ['connect-tool','straight-line-tool']){
  $(tool).click();assert.equal($('properties-form').getAttribute('aria-label'),'New line formatting');assert.equal($('fill-properties').hidden,false);assert.equal($('fill-properties').querySelector('summary').getAttribute('aria-disabled'),'true');assert.equal($('text-properties').hidden,false);assert.equal($('text-size').disabled,true);
  for(const id of [...connectorQuickPanels,'stroke-properties','route-properties']){assert.equal($(id).hidden,false,id);assert.equal($(id).querySelector('summary').getAttribute('aria-disabled'),'false');}
 }
 $('line-thickness-properties').querySelector('summary').click();q('[data-line-width="6"]').click();
 edit('shape-stroke','#ef4444');edit('shape-dash','dashdot');edit('line-start-arrow','4');edit('line-end-arrow','0');edit('line-route','rounded');
 assert.equal($('connector-route').value,'rounded');assert.equal($('line-route').getAttribute('aria-label'),'New line route');assert.equal($('undo').disabled,true);assert.deepEqual(await save(),before);
 // Choosing a source must keep line controls, not switch to source-shape fields.
 select(objects()[0]);assert.equal($('line-thickness-properties').hidden,false);assert.equal($('shape-stroke-width').value,'6');select(objects()[1]);
 const result=await save(),line=result.stage.objects.find(o=>o.graphic?.type==='Line');assert.ok(line);assert.equal(line.graphic.Line.strokeWidth,6);assert.equal(line.graphic.Line.strokeColor,'#ef4444');assert.equal(line.graphic.Line.dashStyle,'dashdot');assert.equal(line.graphic.Line.startArrow,15);assert.equal(line.graphic.Line.endArrow,0);assert.equal(line.graphic.Line.cornerRadius,16);
 assert.equal($('properties-form').getAttribute('aria-label'),'Selected object formatting');command('undo');assert.deepEqual(await save(),before);assert.equal($('undo').disabled,true);command('redo');assert.deepEqual(await save(),result);
 select(q(`[data-object-id="${line.id}"]`));edit('shape-stroke-width',3);$('straight-line-tool').click();assert.equal($('shape-stroke-width').value,'6','Selection edits do not change creation defaults');assert.equal($('line-route').value,'straight');key($('canvas-viewport'),'Escape');assert.equal($('shape-stroke-width').value,'3');
}));

test('DOM simulation: Text tool keeps usable defaults through creation, cancel and undo',()=>simulated(async({win,$,q,event,key,edit,save,add,objects,command})=>{
 add();const before=await save();$('text-tool').click();assert.equal($('properties-form').getAttribute('aria-label'),'New text formatting');assert.equal($('text-properties').hidden,false);assert.equal($('fill-properties').hidden,false);assert.equal($('fill-properties').querySelector('summary').getAttribute('aria-disabled'),'true');assert.equal($('stroke-properties').hidden,false);assert.equal($('shape-stroke').disabled,true);assert.equal($('shape-text').hidden,true);
 edit('text-size',28);edit('text-font','Georgia');edit('text-align','right');edit('text-color','#3b82f6');edit('text-background','#ffffff');$('text-bold').click();
 assert.deepEqual(await save(),before,'Defaults never change the selected object');
 event($('diagram-canvas'),'pointerdown',{clientX:220,clientY:180});event($('diagram-canvas'),'pointerup');assert.equal($('inline-editor').hidden,false);assert.equal($('inline-size').value,'28');
 key($('inline-editor'),'Escape');assert.equal(objects().length,1);assert.deepEqual(await save(),before);
 $('text-tool').click();assert.equal($('text-size').value,'28');key($('canvas-viewport'),'Enter');key($('inline-editor'),'Enter',{ctrlKey:true});
 const result=await save(),text=result.stage.objects.find(o=>o.graphic?.type==='Text');assert.ok(text);assert.match(text.graphic.Text.html,/Georgia/);assert.match(text.graphic.Text.html,/28px/);assert.match(text.graphic.Text.html,/bold/);assert.match(text.graphic.Text.html,/#3b82f6/);assert.equal(text.gluffy.style.textBackground,'#ffffff');
 command('undo');assert.deepEqual(await save(),before);command('redo');assert.deepEqual(await save(),result);
}));

test('DOM simulation: creation-default popovers validate, cancel and do not leak drafts between tools',()=>simulated(async({win,$,q,event,key,save})=>{
 const before=await save();$('connect-tool').click();const panel=$('line-thickness-properties'),input=$('shape-stroke-width');panel.querySelector('summary').click();input.focus();input.value='';event(input,'input');$('text-tool').click();assert.equal($('connect-tool').getAttribute('aria-pressed'),'true');assert.equal(input.getAttribute('aria-invalid'),'true');
 key(input,'Escape');assert.equal(panel.open,false);assert.equal(win.document.activeElement,panel.querySelector('summary'));assert.equal(input.value,'2');$('text-tool').click();assert.equal($('text-tool').getAttribute('aria-pressed'),'true');assert.equal($('text-size').value,'16');$('text-size').focus();$('text-size').value='';event($('text-size'),'input');$('connect-tool').click();assert.equal($('text-tool').getAttribute('aria-pressed'),'true');key($('text-size'),'Escape');assert.equal($('text-size').value,'16');assert.equal($('text-size').getAttribute('aria-invalid'),null);key($('canvas-viewport'),'Escape');assert.equal($('text-size').disabled,true);assert.deepEqual(await save(),before);assert.equal($('undo').disabled,true);
}));

test('DOM simulation: lock icons and action labels follow selection, mixed state and undo',()=>simulated(async({$,q,add,select,save,command,objects})=>{
 const lock=$('selection-lock'),duplicate=q('.selection-actions-quick [data-command="duplicate"]'),remove=q('.selection-actions-quick [data-command="delete"]');
 const shackle=()=>lock.querySelector('[data-lock-shackle]').getAttribute('d');
 assert.equal(lock.disabled,true);assert.equal(lock.textContent,'');assert.equal(lock.querySelector('svg').getAttribute('aria-hidden'),'true');
 const first=add(),openShackle=shackle();
 assert.equal(lock.dataset.lockState,'unlocked');assert.equal(lock.getAttribute('aria-pressed'),'false');assert.equal(lock.title,'Lock selected objects');
 for(let repeat=0;repeat<2;repeat++){
  lock.click();assert.equal(lock.dataset.lockState,'locked');assert.equal(lock.getAttribute('aria-pressed'),'true');assert.equal(lock.getAttribute('aria-label'),'Unlock selected objects');assert.notEqual(shackle(),openShackle);
  lock.click();assert.equal(lock.dataset.lockState,'unlocked');assert.equal(shackle(),openShackle);assert.equal(lock.getAttribute('aria-label'),'Lock selected objects');
  assert.equal(duplicate.title,'Duplicate (Ctrl/⌘ D)');assert.equal(remove.title,'Delete selection');
 }
 const second=add();select(first);lock.click();select(second,{shiftKey:true});
 assert.equal(lock.dataset.lockState,'mixed');assert.equal(lock.getAttribute('aria-pressed'),'mixed');assert.equal(lock.title,'Unlock selected objects (mixed lock states)');assert.equal(lock.getAttribute('aria-label'),lock.title);assert.equal(lock.disabled,false);
 lock.click();assert.equal(lock.dataset.lockState,'unlocked');assert.ok((await save()).stage.objects.every(object=>!object.lockShape));
 command('undo');assert.equal(lock.disabled,true);select(first);select(second,{shiftKey:true});assert.equal(lock.dataset.lockState,'mixed');command('redo');select(first);select(second,{shiftKey:true});assert.equal(lock.dataset.lockState,'unlocked');
 duplicate.click();assert.equal(objects().length,4);assert.equal(duplicate.title,'Duplicate (Ctrl/⌘ D)');assert.equal(remove.title,'Delete selection');
 remove.click();assert.equal(objects().length,2);command('undo');assert.equal(objects().length,4);select(objects()[0]);assert.equal(remove.title,'Delete selection');
}));


test('DOM simulation: connector and text contexts retain the same toolbar control positions',()=>simulated(async({$,q,open,select,objects,add,event})=>{
 const {doc,id}=await labelFixture();await open(doc);select(q(`[data-object-id="${id}"]`));
 const visibleControls=()=>[...$('properties-form').children].filter(node=>!node.hidden).map(node=>node.id||node.className);
 const lineControls=visibleControls();
 $('text-tool').click();assert.deepEqual(visibleControls(),lineControls);assert.equal($('shape-width').disabled,true);assert.equal($('shape-height').disabled,true);for(const id of [...connectorQuickPanels,'stroke-properties'])assert.equal($(id).querySelector('summary').getAttribute('aria-disabled'),'true',id);assert.equal($('text-size').disabled,false);assert.equal($('swap-line-ends').disabled,true);
 $('straight-line-tool').click();assert.deepEqual(visibleControls(),lineControls);assert.equal($('text-size').disabled,true);assert.equal($('shape-stroke').disabled,false);assert.equal($('route-properties').querySelector('summary').getAttribute('aria-disabled'),'false');assert.equal($('connector-properties').hidden,true);
 $('text-tool').click();event($('diagram-canvas'),'pointerdown',{clientX:300,clientY:250});event($('diagram-canvas'),'pointerup');completeText($);assert.deepEqual(visibleControls(),lineControls);assert.equal($('text-size').disabled,false);assert.equal($('shape-stroke').disabled,true);assert.equal($('line-route').disabled,false);
 select(q(`[data-object-id="${id}"]`));assert.deepEqual(visibleControls(),lineControls);assert.equal($('shape-stroke').disabled,false);assert.equal($('line-route').disabled,false);assert.equal($('swap-line-ends').disabled,false);
}));

test('DOM simulation: overflow cannot hide an invalid text-default draft or apply an outside tool action',()=>simulated(async({win,$,q,event,key,save})=>{
 const before=await save(),row=$('toolbar-primary'),toggle=$('toolbar-overflow-toggle');
 Object.defineProperty(row,'clientWidth',{get:()=>420-(toggle.hidden?0:27)});
 for(const node of q('.actionbar').querySelectorAll('.tool,.format-popover,.quick-text-controls,.connector-tools,.selection-actions-quick'))node.getBoundingClientRect=()=>({left:0,top:60,right:node.classList.contains('quick-text-controls')?200:40,bottom:90,width:node.classList.contains('quick-text-controls')?200:40,height:30});
 for(const node of q('.actionbar').querySelectorAll('.divider,.visually-hidden'))node.getBoundingClientRect=()=>({left:0,top:60,right:node.classList.contains('divider')?8:0,bottom:90,width:node.classList.contains('divider')?8:0,height:30});
 toggle.getBoundingClientRect=()=>({left:395,top:60,right:420,bottom:90,width:25,height:30});
 $('text-tool').click();event(win,'resize');await new Promise(resolve=>win.requestAnimationFrame(()=>win.requestAnimationFrame(resolve)));
 assert.equal(toggle.hidden,false);toggle.click();assert.equal(toggle.getAttribute('aria-expanded'),'true');assert.ok($('text-size').closest('.toolbar-overflow-host'));
 const size=$('text-size');size.focus();size.value='';event(size,'input');toggle.click();assert.equal(toggle.getAttribute('aria-expanded'),'true');assert.equal(size.getAttribute('aria-invalid'),'true');
 $('select-tool').click();assert.equal($('text-tool').getAttribute('aria-pressed'),'true');assert.equal(toggle.getAttribute('aria-expanded'),'true');
 key(size,'Escape');assert.equal(size.value,'16');assert.equal(size.getAttribute('aria-invalid'),null);assert.equal(toggle.getAttribute('aria-expanded'),'false');assert.equal(win.document.activeElement,toggle);assert.deepEqual(await save(),before);assert.equal($('undo').disabled,true);
}));


test('DOM simulation: replacing new Text placeholder keeps inherited defaults in rendered and saved text',()=>simulated(async({$,event,key,edit,save,objects,command})=>{
 const before=await save();$('text-tool').click();edit('text-size',32);edit('text-font','Georgia');edit('text-align','center');edit('text-color','#3b82f6');$('text-bold').click();$('text-italic').click();$('text-underline').click();
 key($('canvas-viewport'),'Enter');const editor=$('inline-editor');assert.equal(editor.style.fontWeight,'bold');
 editor.textContent='Toolbar QA';event(editor,'input');completeText($);
 const result=await save(),raw=result.stage.objects.find(o=>o.graphic?.type==='Text'),runs=parseRichText(raw.graphic.Text.html).filter(run=>!run.break);
 assert.equal(runs.map(run=>run.text).join(''),'Toolbar QA');for(const run of runs){assert.equal(run.fontSize,32);assert.equal(run.fontFamily,'Georgia');assert.equal(run.bold,true);assert.equal(run.italic,true);assert.equal(run.underline,true);assert.equal(run.color,'#3b82f6');assert.equal(run.align,'center');}
 for(const node of objects()[0].querySelectorAll('text')){assert.equal(node.getAttribute('font-size'),'32');assert.equal(node.getAttribute('font-family'),'Georgia');assert.equal(node.getAttribute('font-weight'),'bold');}
 command('undo');assert.deepEqual(await save(),before);command('redo');assert.deepEqual(await save(),result);
}));

test('DOM simulation: new Text defaults preserve explicit inline overrides and cancellation',()=>simulated(async({$,event,key,edit,save,command})=>{
 const before=await save();$('text-tool').click();edit('text-size',32);edit('text-font','Georgia');$('text-bold').click();key($('canvas-viewport'),'Enter');
 const editor=$('inline-editor');editor.innerHTML='Default <span style="font-size:20px;font-family:Arial;font-weight:normal">Override</span>';event(editor,'input');completeText($);
 const result=await save(),runs=parseRichText(result.stage.objects[0].graphic.Text.html).filter(run=>!run.break);assert.equal(runs[0].fontSize,32);assert.equal(runs[0].fontFamily,'Georgia');assert.equal(runs[0].bold,true);assert.equal(runs[1].fontSize,20);assert.equal(runs[1].fontFamily,'Arial');assert.equal(runs[1].bold,false);
 command('undo');assert.deepEqual(await save(),before);$('text-tool').click();key($('canvas-viewport'),'Enter');editor.textContent='Cancelled';event(editor,'input');key(editor,'Escape');assert.deepEqual(await save(),before);
}));


test('DOM simulation: formatting replacement words in a new Text draft retains inherited defaults',()=>simulated(async({win,$,event,key,edit,save})=>{
 $('text-tool').click();edit('text-size',32);edit('text-font','Georgia');$('text-bold').click();key($('canvas-viewport'),'Enter');
 const editor=$('inline-editor');editor.textContent='Keep defaults';event(editor,'input');const range=win.document.createRange();range.setStart(editor.firstChild,0);range.setEnd(editor.firstChild,4);win.getSelection().removeAllRanges();win.getSelection().addRange(range);event(editor,'pointerup');
 assert.equal($('inline-size').value,'32');assert.equal($('inline-font').value,'Georgia');key(editor,'i',{ctrlKey:true});completeText($);
 const saved=await save(),runs=parseRichText(saved.stage.objects[0].graphic.Text.html).filter(run=>!run.break);assert.equal(runs.map(run=>run.text).join(''),'Keep defaults');for(const run of runs){assert.equal(run.fontSize,32);assert.equal(run.fontFamily,'Georgia');assert.equal(run.bold,true);}assert.equal(runs[0].italic,true);assert.equal(runs[1].italic,false);
}));


test('DOM simulation: context-menu keyboard navigation skips an invalid mindmap sibling',()=>simulated(async({win,$,q,add,event,key,objects,save})=>{
 const root=add('mindmap-central'),before=await save();event(root,'contextmenu');
 const child=q('#context-menu [data-command="mindmap-child"]'),sibling=q('#context-menu [data-command="mindmap-sibling"]');
 assert.equal(child.disabled,false);assert.equal(sibling.disabled,true);assert.match(sibling.title,/root has no sibling/);
 key(win.document.activeElement,'End');assert.equal(win.document.activeElement,child);
 key(child,'ArrowDown');assert.equal(win.document.activeElement,$('context-menu').querySelector('button'));
 key(win.document.activeElement,'ArrowUp');assert.equal(win.document.activeElement,child);
 key(child,'Escape');assert.equal($('context-menu').hidden,true);assert.deepEqual(await save(),before);assert.equal(objects().length,1);
}));

for(const [shape,command,label] of [['table','table-edit','Edit table cells'],['chart-bar','chart-edit','Edit chart data'],['swimlane-horizontal','swimlane-edit','Edit swimlane titles']])test(`DOM simulation: ${shape} data remains available in the context menu`,()=>simulated(async({win,$,q,add,event,key,objects,select,save})=>{
 const target=add(shape),before=await save();target.focus();key(target,'F10',{shiftKey:true});
 const action=q('#context-menu [data-command="'+command+'"]');assert.ok(action);assert.equal(action.disabled,false);const prompts=[];globalThis.prompt=text=>{prompts.push(text);return null;};action.click();
 if(shape==='table'){const dialog=q('dialog[open]');assert.ok(dialog);assert.match(dialog.textContent,new RegExp(label));dialog.close();}else{assert.equal(prompts.length,1);assert.match(prompts[0],shape==='chart-bar'?/label and nonnegative value/:/swimlane title/);}assert.deepEqual(await save(),before);
 const second=add();select(objects().find(node=>node.dataset.objectId===target.dataset.objectId),{shiftKey:true});event(second,'contextmenu');assert.equal(q('#context-menu [data-command="'+command+'"]'),null);key(win.document.activeElement,'Escape');
}));

test('DOM simulation: Alt F10 without a text range safely focuses the shared toolbar',()=>simulated(async({win,$,add,event,objects,key,save})=>{
 add();const before=await save();event(objects()[0],'dblclick');const editor=$('inline-editor'),range=win.document.createRange();range.selectNodeContents(editor);range.collapse(true);win.getSelection().removeAllRanges();win.getSelection().addRange(range);event(editor,'keyup');
 key(editor,'F10',{altKey:true});assert.equal(win.document.activeElement,$('inline-formatting'));assert.equal(editor.hidden,false);
 key($('inline-formatting'),'Escape');assert.deepEqual(await save(),before);
}));

test('DOM simulation: composing Enter and Escape never finish or discard inline text',()=>simulated(async({$,add,event,objects,key,save})=>{
 add();const before=await save();event(objects()[0],'dblclick');const editor=$('inline-editor');editor.textContent='Composing';
 for(const keyName of ['Enter','Escape']){const pressed=key(editor,keyName,{ctrlKey:true,isComposing:true});assert.equal(pressed.defaultPrevented,false);assert.equal(editor.hidden,false);}
 key(editor,'Enter',{ctrlKey:true,keyCode:229});assert.equal(editor.hidden,false);key(editor,'Escape');assert.deepEqual(await save(),before);
}));

test('DOM simulation: invalid inline size keeps editing and refocuses the visible field',()=>simulated(async({win,$,add,event,objects,key,save})=>{
 add();const before=await save();event(objects()[0],'dblclick');key($('inline-editor'),'F10',{altKey:true});const size=$('inline-size');size.focus();size.value='600';event(size,'input');key(size,'Enter',{ctrlKey:true});
 assert.equal($('inline-editor').hidden,false);assert.equal(size.getAttribute('aria-invalid'),'true');assert.equal(win.document.activeElement,size);
 event($('page-background'),'pointerdown');assert.equal(win.document.activeElement,size);assert.equal($('inline-editor').hidden,false);$('document-name').focus();assert.equal(win.document.activeElement,size);assert.equal(event($('inline-editor'),'pointerdown').defaultPrevented,true);assert.equal(size.disabled,false);assert.equal(win.document.activeElement,size);
 key(size,'Escape');assert.deepEqual(await save(),before);
}));

test('DOM simulation: direct connector icon choices apply once, preserve attachments and undo',()=>simulated(async({win,$,q,open,select,save,command,key})=>{
 const {doc,id}=roundedConnectorFixture();await open(doc);select(q(`[data-object-id="${id}"]`));const before=await save();
 const start=$('line-start-properties'),summary=start.querySelector('summary');summary.click();assert.equal(start.open,true);assert.equal($('line-start-arrow').closest('label').hidden,true);
 const diamond=start.querySelector('[data-connector-value="3"]');assert.equal(diamond.getAttribute('aria-label'),'Diamond');diamond.click();assert.equal(start.open,false);assert.equal(win.document.activeElement,summary);
 let after=await save(),line=after.stage.objects.find(o=>o.id===id),previous=before.stage.objects.find(o=>o.id===id);assert.deepEqual(line.constraints,previous.constraints);assert.deepEqual(line.children,previous.children);assert.notDeepEqual(line.graphic.Line.startArrow,previous.graphic.Line.startArrow);command('undo');assert.deepEqual(await save(),before);
 select(q(`[data-object-id="${id}"]`));const style=$('line-style-properties');style.querySelector('summary').click();style.querySelector('[data-connector-value="dash"]').click();after=await save();assert.notDeepEqual(after,before);command('undo');assert.deepEqual(await save(),before);
 select(q(`[data-object-id="${id}"]`));const route=$('route-properties');key(route.querySelector('summary'),'ArrowDown');assert.equal(route.open,true);key(win.document.activeElement,'End');assert.equal(win.document.activeElement.getAttribute('aria-label'),'Curved');win.document.activeElement.click();assert.equal($('line-route').value,'curved');command('undo');assert.deepEqual(await save(),before);
 // Select a shape: the same route control now edits creation defaults without changing tools or history.
 key($('canvas-viewport'),'Escape');select(q('[data-object-id]'));
 const creation=$('route-properties');creation.querySelector('summary').click();creation.querySelector('[data-connector-value="curved"]').click();
 assert.equal($('line-route').getAttribute('aria-label'),'New line route');assert.equal($('connector-route').value,'curved');assert.equal($('connect-tool').getAttribute('aria-pressed'),'false');assert.deepEqual(await save(),before);
 $('connect-tool').click();assert.equal($('line-route').value,'curved');assert.equal($('connect-tool').getAttribute('aria-pressed'),'true');key($('canvas-viewport'),'Escape');
 select(q(`[data-object-id="${id}"]`));assert.equal($('line-route').value,'rounded');
 creation.querySelector('summary').click();creation.querySelector('[data-connector-value="straight"]').click();assert.equal($('connector-route').value,'curved','Editing a selected line preserves creation default');command('undo');assert.deepEqual(await save(),before);
}));

test('DOM simulation: one Text menu retains multi-label editing, adding, alignment and selection safety',()=>simulated(async({$,q,open,select,event,key,edit,save,command})=>{
 const {setConnectorLabel}=await import('../src/connector-labels.js');
 const {doc,id,a}=await labelFixture();setConnectorLabel(doc,id,{html:'First',position:.2});setConnectorLabel(doc,id,{html:'Second',position:.8});
 await open(doc);select(q(`[data-object-id="${id}"]`));
 const panel=$('text-properties'),section=$('connector-properties'),summary=panel.querySelector('summary');
 assert.equal(section.closest('details'),panel);assert.equal(section.querySelector('summary'),null);assert.equal(section.hidden,false);
 assert.equal($('properties-form').querySelectorAll('summary[aria-label="Text"]').length,1);
 assert.equal($('properties-form').querySelector('summary[aria-label="Line labels"]'),null);
 summary.click();assert.equal(panel.open,true);assert.equal(section.querySelectorAll('[data-edit-connector-label]').length,2);
 const before=await save();summary.click();summary.click();assert.deepEqual(await save(),before);
 const second=section.querySelectorAll('[data-edit-connector-label]')[1];second.click();assert.equal($('inline-editor').textContent,'Second');$('inline-editor').textContent='Updated second';completeText($);
 let after=await save();assert.equal(JSON.stringify(after).includes('Updated second'),true);assert.equal(JSON.stringify(after).includes('First'),true);command('undo');assert.deepEqual(await save(),before);
 select(q(`[data-object-id="${id}"]`));summary.click();section.querySelector('[data-command="add-line-label"]').click();$('inline-editor').textContent='Third';completeText($);assert.equal(section.querySelectorAll('[data-edit-connector-label]').length,3);command('undo');assert.deepEqual(await save(),before);
 select(q(`[data-object-id="${id}"]`));edit('text-align','right');assert.equal($('text-align').value,'right');command('undo');assert.deepEqual(await save(),before);
 select(q(`[data-object-id="${a}"]`));assert.equal(section.hidden,true);assert.equal($('shape-text').value,'A');
 $('text-tool').click();assert.equal(section.hidden,true);assert.equal($('shape-text').hidden,true);
}));
