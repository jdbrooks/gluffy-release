import { createDocument, parseDocument, serializeDocument, listObjects, addShape, updateObject, objectKind, isObjectLocked } from './document.js';
import { serializeGluffy, nativeFileWarnings, GLUFFY_MIME_TYPE } from './native-file.js';
import * as operations from './operations.js';
import * as connectors from './connectors.js';
import { connectorLabels, connectorLabelPoint, connectorLabelPosition, connectorLabelLocation, moveConnectorLabel, setConnectorLabel } from './connector-labels.js';
import { lineHopPaths } from './line-hops.js';
import * as formats from './formats.js';
import * as library from './libraries.js';
import * as workspace from './workspace.js';
import { createDocumentDeletionDialog } from './document-deletion.js';
import * as richtext from './richtext.js';
import { createInlineFormatting } from './inline-formatting.js';
import { createToolbarOverflow } from './toolbar-overflow.js';
import { objectWebLink } from './web-links.js';
import * as mindmap from './mindmap.js';
import { framePoint, resizeFrame, resizeCursor } from './resize.js';
import { createCustomLibraryUI } from './custom-library-ui.js';
import { readPrintSettings, setPrintSettings, printLayout, appendPageBreaks } from './printing.js';
import { createPrintUI } from './print-ui.js';
import { createExportUI } from './export-ui.js';
import { createMenubar } from './menubar.js';
import { createTextAlignment } from './text-alignment.js';
import { createFormattingToolbar } from './formatting-toolbar.js';
import { createConnectorToolbar } from './connector-toolbar.js';
import { createDrawingDefaults } from './drawing-defaults.js';
import { connectorRouteValue, connectorRouteOptions, populateConnectorRoutes } from './connector-routes.js';
import { syncSelectionCommands } from './selection-toolbar.js';
import { swapConnectorEnds, matchObjectSizes, fitObjectsToText, canFitObjectToText } from './arrangement.js';
import { textLabels, textBackground, checkedTextBackground, textBackgroundBounds } from './text-background.js';
import { createColourPicker, createTextColourPicker, syncColourPicker, closeColourPicker } from './colour-picker.js';
import { paletteLibraries } from './palette.js';
let exportUI;
let printUI;
let customLibraryUI;

const $ = id => document.getElementById(id), SVG = 'http://www.w3.org/2000/svg';
const menubar = createMenubar(document.querySelector('.menubar'));
const MAX_HISTORY = 100;
let doc = createDocument(), filename = 'Untitled diagram', documentId = crypto.randomUUID();
let savedState = '', downloadedState = '', localSavedState = '', selectedIds = new Set(), objects = [], undoStack = [], redoStack = [];
let clipboard = null, styleClipboard = null, workingCopyTimer, toastTimer, drag = null, spaceHeld = false, handMode = false, connectMode = false, connectSource = null;
let connectSourcePort = 'auto', hoveredConnectionId = null;
let view = {x:0,y:0,width:1200,height:800}, zoom = 1, editingGroup = null, context = null, inlineId = null;
let inlineLabel=null,inlineRevision='',inlineBackground='none';
let textMode=false, newTextDraft=null;
let openRequest=0;
const drawingDefaults=createDrawingDefaults();
let lastFormattingKind='shape';
const drawingTool=()=>connectMode?'line':textMode?'text':null;
let toolbarSelection='', layersOpener=null, textPropertySelection='', labelReplacement=null;
let lastPointer = {x:100,y:100}, importingPages = [];
let documentListRequest=0, emptyDocumentState='', restoringLibraryRevision=false;
const expandedDocuments=new Set(),workingDocumentIds=new Set();
const documentDeletion=createDocumentDeletionDialog({remove:deleteLocalDocument,fallbackFocus:()=>$('documents-dialog').open?$('document-search'):viewport});
const canvas = $('diagram-canvas'), viewport = $('canvas-viewport'), textMeasure=document.createElement('canvas').getContext('2d');
for(const id of ['connector-route','line-route'])populateConnectorRoutes($(id));
const connectorToolbar=createConnectorToolbar($('properties-form'),{field,apply:applyField,flush:flushFormattingFields});
const textAlignment=createTextAlignment($('text-align'),$('text-alignment-properties'),{flush:flushFormattingFields});
const formattingToolbar=createFormattingToolbar(document.querySelector('.actionbar'),{flush:flushFormattingFields,cancel:cancelFormattingFields,beforeOpen:()=>inlineId==null,fallbackFocus:()=>viewport});
const toolbarOverflow=createToolbarOverflow(document.querySelector('.actionbar'),{retainOnFocus:target=>inlineId!=null&&$('inline-editor').contains(target),beforeClose:()=>inlineId==null?flushFormattingFields():inlineFormatting.flush()&&flushInlineBackground(),cancel:()=>{if(inlineId==null)cancelFormattingFields();}});
const selectionKey=()=>JSON.stringify([documentId,drawingTool(),...(drawingTool()?[]:ids().sort())]);
function escapedText(text){return String(text||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function safeLabelHTML(o){try{return richtext.sanitizeRichText(labelHTML(o.raw)||escapedText(o.text));}catch{return richtext.sanitizeRichText(escapedText(String(o.text||'').slice(0,10000)));}}
function objectLink(o){return objectWebLink(o?.raw);}
function labelHTML(raw){return raw?.graphic?.type==='Text'?raw.graphic.Text?.html:raw?.children?.find(c=>c.graphic?.type==='Text')?.graphic.Text?.html;}
const finite = (n,f=0,min=-1e6,max=1e6) => Number.isFinite(Number(n)) ? Math.max(min,Math.min(max,Number(n))) : f;
const safeColor = (v,f='none') => typeof v === 'string' && /^(?:#[\da-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%]+\)|[a-z]{1,24})$/i.test(v) ? v : f;
const safeFont = v => typeof v === 'string' && /^[\w ,\-]{1,100}$/.test(v) ? v : 'Arial';
const byId = id => objects.find(o => String(o.id) === String(id));
const selected = () => [...selectedIds].map(byId).filter(Boolean);
const ids = () => [...selectedIds];
const raw = id => operations.findObject ? operations.findObject(doc,id) : byId(id)?.raw;
const readOnly = o => !o || o.id == null || o.locked || o.readOnly || o.raw?.lockShape || o.kind === 'unsupported' || (o.parentId != null && o.groupId == null);
const editable = () => selected().filter(o => !readOnly(o));
const snapshot = () => JSON.stringify({doc,filename,documentId});
const dirty = () => snapshot() !== savedState;
function svg(tag, attrs={}) { const e=document.createElementNS(SVG,tag); for(const [k,v] of Object.entries(attrs)) if(v!=null) e.setAttribute(k,String(v)); return e; }
function html(tag,attrs={},text) {const e=document.createElement(tag);for(const[k,v]of Object.entries(attrs)) {if(k==='class')e.className=v;else e.setAttribute(k,v);}if(text!=null)e.textContent=text;return e;}
function tell(message) {const dialog=[...document.querySelectorAll('dialog[open]')].at(-1);if(dialog){let note=dialog.querySelector('.dialog-message');if(!note){note=html('p',{class:'dialog-message',role:'status'});dialog.append(note);}note.textContent=message;}$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,5500);}
function error(e){tell(e?.message||'The action could not be completed. Your previous document is retained.');}
function captureDoc(candidate){return serializeDocument(candidate);}
function changed(){
 const current=snapshot(),state=drag?.type==='label'&&current===drag.revision?drag.base:current;$('save-status').textContent=state===localSavedState?(workspace.workspacePersistent===false?'Session only. Download to keep.':'Revision saved in this browser'):state===downloadedState?'Download requested':'Saving changes…';
 document.title=`${state!==savedState?'• ':''}${filename} — Gluffy`; $('undo').disabled=!undoStack.length;$('redo').disabled=!redoStack.length;
 clearTimeout(workingCopyTimer);if(state===emptyDocumentState&&!localSavedState&&!workingDocumentIds.has(documentId)){$('save-status').textContent='New diagram';return;}const committed=JSON.parse(state),draftDoc=JSON.parse(captureDoc(committed.doc)),name=committed.filename,id=committed.documentId;
 workingCopyTimer=setTimeout(async()=>{try{workingDocumentIds.add(id);await workspace.saveWorkingCopy(draftDoc,{id,name});if(snapshot()===state&&state!==localSavedState&&state!==downloadedState)$('save-status').textContent=workspace.workspacePersistent===false?'Session only. Download to keep.':'Changes saved in this browser';}catch(e){if(snapshot()===state)$('save-status').textContent='Changes not saved. Download a copy.';}},500);
}
function restore(state){const val=JSON.parse(state);captureDoc(val.doc);doc=val.doc;filename=val.filename;documentId=val.documentId||documentId;selectedIds.clear();editingGroup=null;render();changed();}
function commit(action,{sync=false}={}){if(['connect','reconnect','label'].includes(drag?.type))cancelDrag();
 let before;
 try{before=snapshot();const geometry=connectors.obstacleGeometryKey(doc);const result=action();if(sync)connectors.updateAttachedConnectors(doc,ids());else if(geometry!==connectors.obstacleGeometryKey(doc))connectors.refreshAutomaticConnectors(doc);captureDoc(doc);if(result instanceof Array)selectedIds=new Set(result.map(String));if(snapshot()!==before){undoStack.push(before);if(undoStack.length>MAX_HISTORY)undoStack.shift();redoStack=[];changed();}render();return result;}
 catch(e){if(before){const val=JSON.parse(before);doc=val.doc;filename=val.filename;documentId=val.documentId;}render();error(e);}
}
function history(which){if(inlineId!=null&&finishText()===false)return;if(drag)cancelDrag();const from=which==='undo'?undoStack:redoStack,to=which==='undo'?redoStack:undoStack;if(!from.length)return;to.push(snapshot());restore(from.pop());}
function project(){
 const list=operations.editableObjects?operations.editableObjects(doc):listObjects(doc);
 const layerOrder=new Map(operations.listLayers(doc).map((l,i)=>[l.guid,i])),lookup=new Map(list.map(o=>[String(o.id),o])),originalOrder=new Map(list.map((o,i)=>[o,i]));
 const chain=o=>{const values=[o];let parent=o.parentId;while(parent!=null&&lookup.has(String(parent))&&values.length<100){const p=lookup.get(String(parent));values.unshift(p);parent=p.parentId;}return values;};
 list.sort((a,b)=>{const ac=chain(a),bc=chain(b),layer=(layerOrder.get(ac[0].raw?.layerId)||0)-(layerOrder.get(bc[0].raw?.layerId)||0);if(layer)return layer;for(let i=0;i<Math.min(ac.length,bc.length);i++){if(ac[i]===bc[i])continue;const order=(Number(ac[i].raw?.order)||0)-(Number(bc[i].raw?.order)||0);if(order)return order;return originalOrder.get(ac[i])-originalOrder.get(bc[i]);}return ac.length-bc.length;});
 return list.map(o=>{const c=o.raw?.graphic?.type==='Line'?connectors.getConnector(doc,o.id):null;let kind=c?'line':o.kind;const image=library.getImageSource?.(o,doc);if(image&&!o.raw?.gluffy?.shapeId)kind='image';return {...o,preservedUnsupported:o.kind==='unsupported',kind,connector:c,image,_key:String(o.id),style:o.style||operations.getObjectStyle?.(doc,o.id)||{},x:finite(o.x),y:finite(o.y),width:finite(o.width,120,1),height:finite(o.height,70,1),rotation:finite(o.rotation)};});
}
function objectBounds(o){
 if(o.kind==='line'){const pts=o.connector?.points||o.points||[];if(pts.length){const xs=pts.map(p=>finite(p[0])),ys=pts.map(p=>finite(p[1]));return{x:Math.min(...xs),y:Math.min(...ys),width:Math.max(...xs)-Math.min(...xs),height:Math.max(...ys)-Math.min(...ys)};}}
 const angle=finite(o.rotation)*Math.PI/180,cx=o.x+o.width/2,cy=o.y+o.height/2;
 const points=[[-o.width/2,-o.height/2],[o.width/2,-o.height/2],[o.width/2,o.height/2],[-o.width/2,o.height/2]].map(([x,y])=>({x:cx+x*Math.cos(angle)-y*Math.sin(angle),y:cy+x*Math.sin(angle)+y*Math.cos(angle)}));
 return{x:Math.min(...points.map(p=>p.x)),y:Math.min(...points.map(p=>p.y)),width:Math.max(...points.map(p=>p.x))-Math.min(...points.map(p=>p.x)),height:Math.max(...points.map(p=>p.y))-Math.min(...points.map(p=>p.y))};
}
function boundsOf(list){let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;for(const o of list){const b=objectBounds(o);left=Math.min(left,b.x);top=Math.min(top,b.y);right=Math.max(right,b.x+b.width);bottom=Math.max(bottom,b.y+b.height);}return Number.isFinite(left)?{x:left,y:top,width:Math.max(1,right-left),height:Math.max(1,bottom-top)}:{x:0,y:0,width:800,height:600};}
function selectionBounds(){return boundsOf(selected());}
function marker(defs,id,type,color,descriptor){
 if(!type||type==='none'||type==='0')return null;
 const arrow=descriptor?.shape&&descriptor.shape!=='unknown'?descriptor.shape:String(type),m=svg('marker',{id,viewBox:'0 0 12 12',refX:10,refY:6,markerWidth:descriptor?.size?Math.min(14,descriptor.size+2):8,markerHeight:descriptor?.size?Math.min(14,descriptor.size+2):8,orient:'auto-start-reverse',markerUnits:'strokeWidth'});
 let shape;if(['diamond','3'].includes(arrow))shape=svg('path',{d:'M1 6 6 1 11 6 6 11Z',fill:color});else if(['circle','4'].includes(arrow))shape=svg('circle',{cx:6,cy:6,r:4,fill:color});else if(['open','2'].includes(arrow))shape=svg('path',{d:'M1 1 10 6 1 11',fill:'none',stroke:color,'stroke-width':1.5});else if(arrow==='bar')shape=svg('path',{d:'M9 0V12',stroke:color,'stroke-width':1.5});else if(arrow==='crow')shape=svg('path',{d:'M1 1 10 6 1 11M10 6H1',fill:'none',stroke:color,'stroke-width':1.3});else shape=svg('path',{d:'M1 1 11 6 1 11Z',fill:color});if(descriptor?.filled===false&&['triangle','diamond','circle','classic'].includes(arrow)){shape.setAttribute('fill','#fff');shape.setAttribute('stroke',color);shape.setAttribute('stroke-width','1.2');}m.append(shape);defs.append(m);return`url(#${id})`;
}
function textLines(text,width,size){const max=Math.max(1,Math.floor(width/Math.max(4,size*.54))),out=[];for(const paragraph of String(text||'').slice(0,20000).split('\n')){let line='';for(const word of paragraph.split(/\s+/)){if(line&&line.length+word.length+1>max){out.push(line);line='';}if(word.length>max){if(line)out.push(line);for(let i=0;i<word.length;i+=max)out.push(word.slice(i,i+max));line='';}else line=line?line+' '+word:word;}out.push(line);}return out.slice(0,500);}
function drawText(group,o){
 if(o.kind==='line'){drawConnectorLabels(group,o);return;}
 if(!o.text)return;const s=o.style||{},size=finite(s.fontSize||o.fontSize,16,6,200),lineHeight=size*1.25;
 let box={x:o.x,y:o.y,width:o.width,height:o.height};const position=s.textPosition||'inside';if(position==='above')box.y-=o.height;if(position==='below')box.y+=o.height;if(position==='left')box.x-=o.width;if(position==='right')box.x+=o.width;

 const inset=o.kind==='diamond'?o.width*.2:7,source=labelHTML(o.raw);
 if(source){try{const runs=richtext.parseRichText(source),layout=richtext.layoutRichText(runs,{width:Math.max(1,box.width-inset*2),height:Math.max(1,box.height-8),fontSize:size,align:s.textAlign||'center',verticalAlign:s.verticalAlign||'middle',measureText:(text,style)=>{textMeasure.font=`${style.italic?'italic ':''}${style.bold?'bold ':''}${style.fontSize}px ${safeFont(style.fontFamily)}`;return textMeasure.measureText(text).width;}});const background=textBackground(o.raw),bounds=textBackgroundBounds(layout,box.x+inset,box.y+4);if(background!=='none'&&bounds)group.append(svg('rect',{...bounds,rx:3,fill:background,'pointer-events':'none','data-editable-label':'','data-text-background':'true'}));for(const line of layout.lines)for(const run of line.runs){const t=svg('text',{x:box.x+inset+run.x,y:box.y+4+run.y,fill:safeColor(run.color,'#29454d'),'font-family':safeFont(run.fontFamily),'font-size':run.fontSize,'font-weight':run.bold?'bold':'normal','font-style':run.italic?'italic':'normal','text-decoration':[run.underline?'underline':'',run.strike?'line-through':''].filter(Boolean).join(' ')||'none','pointer-events':'none','data-editable-label':o.raw?'':null});t.textContent=run.text;group.append(t);}return;}catch{}}
 const lines=textLines(o.text,Math.max(20,box.width-inset*2),size),align=s.textAlign||'center',vertical=s.verticalAlign||'middle',x=align==='left'?box.x+inset:align==='right'?box.x+box.width-inset:box.x+box.width/2,y=vertical==='top'?box.y+size+5:vertical==='bottom'?box.y+box.height-lines.length*lineHeight+size-5:box.y+box.height/2-(lines.length-1)*lineHeight/2+size*.34;
 const label=svg('text',{x,y,'text-anchor':align==='left'?'start':align==='right'?'end':'middle',fill:safeColor(s.textColor||o.textColor,'#29454d'),'font-family':safeFont(s.fontFamily||o.fontFamily),'font-size':size,'font-weight':s.fontWeight||'normal','font-style':s.fontStyle||'normal','text-decoration':s.textDecoration||'none','pointer-events':'none','data-editable-label':o.raw?'':null});lines.forEach((line,i)=>{const t=svg('tspan',{x,dy:i?lineHeight:0});t.textContent=line;label.append(t);});group.append(label);
}
function visibleConnectorLabels(o){return connectorLabels(o.connector).filter(label=>!label.raw.hidden&&!doc.stage.layers?.some(layer=>layer.guid===label.raw.layerId&&layer.visible===false));}
function connectorLabelLayout(o,label={position:.5,html:''}){
 const fontSize=finite(o.style?.fontSize,16,6,200),width=180,layout=richtext.layoutRichText(richtext.parseRichText(label.html||''),{width:width-14,height:40,fontSize,align:o.style?.textAlign||'center',verticalAlign:'top',measureText:(text,style)=>{textMeasure.font=`${style.italic?'italic ':''}${style.bold?'bold ':''}${style.fontSize}px ${safeFont(style.fontFamily)}`;return textMeasure.measureText(text).width;}}),height=Math.max(38,layout.height+8),[x,y]=connectorLabelLocation(o.connector,label),box={x:x-width/2,y:y-height/2,width,height};
 const position=o.style?.textPosition;if(position==='above')box.y-=height/2+8;else if(position==='below')box.y+=height/2+8;else if(position==='left')box.x-=width/2+8;else if(position==='right')box.x+=width/2+8;
 return {box,layout};
}
function drawConnectorLabels(group,o){
 for(const label of visibleConnectorLabels(o)){
  if(!label.text.trim())continue;
  try{const {box,layout}=connectorLabelLayout(o,label),labelGroup=svg('g',{'data-connector-label':label.id??'',class:'connector-label',role:'button',tabindex:label.id==null?-1:0,'aria-label':`Label: ${label.text.slice(0,100)}. Drag or use arrow keys to move; Enter edits.`,opacity:finite(o.style?.opacity,1,0,1)}),runs=layout.lines.flatMap(line=>line.runs),left=Math.min(...runs.map(r=>r.x),box.width/2),right=Math.max(...runs.map(r=>r.x+r.width),box.width/2);
   labelGroup.append(svg('rect',{x:box.x+7+left-4,y:box.y+2,width:Math.max(8,right-left+8),height:box.height-4,rx:3,fill:textBackground(label.raw),'pointer-events':'all','data-label-background':'true'}));
   for(const run of runs){const t=svg('text',{x:box.x+7+run.x,y:box.y+4+run.y,fill:safeColor(run.color,'#29454d'),'font-family':safeFont(run.fontFamily),'font-size':run.fontSize,'font-weight':run.bold?'bold':'normal','font-style':run.italic?'italic':'normal','text-decoration':[run.underline?'underline':'',run.strike?'line-through':''].filter(Boolean).join(' ')||'none','pointer-events':'none'});t.textContent=run.text;labelGroup.append(t);}
   group.append(labelGroup);
  }catch{ /* Invalid imported labels remain preserved without executing markup. */ }
 }
}
function projectedLineHops(list=objects){return lineHopPaths(list.filter(o=>o.kind==='line'&&o.connector&&finite(o.style?.opacity,1,0,1)>0).map(o=>({...o.connector,stroke:safeColor(o.style?.stroke??o.stroke,'#49626a'),strokeWidth:finite(o.style?.strokeWidth??o.strokeWidth,2,0,100)})));}
function render(){
 const focusId=document.activeElement?.closest?.('[data-object-id]')?.getAttribute('data-object-id'),focusLabelId=document.activeElement?.closest?.('[data-connector-label]')?.dataset.connectorLabel;objects=project();selectedIds=new Set(ids().filter(id=>byId(id)));
 $('document-name').value=filename;const defs=$('canvas-defs');for(const n of [...defs.children])if(n.id!=='canvas-dots')n.remove();
 const pageW=finite(doc.stage.width,1600,100,20000),pageH=finite(doc.stage.height,1000,100,20000);for(const id of ['page-background','canvas-grid']){const e=$(id);for(const[k,v]of Object.entries({x:0,y:0,width:pageW,height:pageH}))e.setAttribute(k,v);} $('page-background').setAttribute('fill',safeColor(doc.stage.background,'#fff'));$('canvas-grid').style.display=doc.stage.gridOn===false?'none':'';
 const grid=finite(doc.stage.gluffy?.gridSize||doc.stage.gridSize,20,5,100);$('canvas-dots').setAttribute('width',grid);$('canvas-dots').setAttribute('height',grid);
 const layer=$('diagram-objects');layer.replaceChildren();const hops=projectedLineHops();
 for(const [index,o]of objects.entries()){
 const displayText=o.kind==='line'?visibleConnectorLabels(o).map(label=>label.text).filter(Boolean).join('; '):o.text;
 const group=svg('g',{'data-object-id':o._key,'data-readonly':readOnly(o),'data-group-id':o.groupId??'','data-group-child':o.parentId!=null,role:'button',tabindex:0,'aria-label':`${o.kind}: ${String(displayText||o.raw?.gluffy?.shapeId||'').slice(0,120)}${readOnly(o)?' (read-only)':''}`});
 const title=svg('title');title.textContent=displayText||o.kind;group.append(title);const s=o.style||{},fill=safeColor(s.fill??o.fill,'#fff'),stroke=safeColor(s.stroke??o.stroke,'#49626a');
 const common={fill:library.getShapeOutline?.(o,o.width,o.height)?.fillNone?'none':fill,stroke,'stroke-width':finite(s.strokeWidth??o.strokeWidth,2,0,100),'stroke-linejoin':'round',opacity:finite(s.opacity,1,0,1)};
 const dash=({dash:'6 4',dashed:'6 4',dot:'2 4',dotted:'2 4',dashdot:'10 4 2 4'})[s.dash]??o.connector?.dashArray??s.dash;if(dash&&/^[\d\s.,]+$/.test(String(dash)))common['stroke-dasharray']=dash;
 if(s.gradient&&common.fill!=='none'){const grad=svg('linearGradient',{id:`fill-${index}`,x1:0,y1:0,x2:0,y2:1});grad.append(svg('stop',{offset:0,'stop-color':'#fff'}),svg('stop',{offset:1,'stop-color':fill}));defs.append(grad);common.fill=`url(#fill-${index})`;}
 if(s.dropShadow){const filter=svg('filter',{id:`shadow-${index}`,x:'-50%',y:'-50%',width:'200%',height:'200%'});filter.append(svg('feDropShadow',{dx:2,dy:3,stdDeviation:3,'flood-opacity':.18}));defs.append(filter);group.setAttribute('filter',`url(#shadow-${index})`);}
 if(o.kind==='line'){
 const c=o.connector||{points:o.points,startArrow:o.startArrow,endArrow:o.endArrow,route:'straight'},points=c.points||[];
 const d=connectors.connectorPath(c);const hit=svg('path',{d,fill:'none',stroke:'transparent','stroke-width':Math.max(12,10/zoom)});group.append(hit);if(hops.has(o._key))group.append(svg('path',{d:hops.get(o._key),fill:'none',stroke:'transparent','stroke-width':Math.max(12,10/zoom,common['stroke-width']),'data-connector-hop-hit':''}));const line=svg('path',{...common,d:hops.get(o._key)||d,fill:'none','pointer-events':'none','data-connector-visible':''});const start=marker(defs,`start-${index}`,c.startArrow,stroke,c.startArrowStyle),end=marker(defs,`end-${index}`,c.endArrow,stroke,c.endArrowStyle);if(start)line.setAttribute('marker-start',start);if(end)line.setAttribute('marker-end',end);group.append(line);drawText(group,o);
 }else if(o.kind==='group'){
 group.append(svg('rect',{x:o.x,y:o.y,width:o.width,height:o.height,fill:'transparent',stroke:'none'}));
 }else{
 if(o.rotation)group.setAttribute('transform',`rotate(${o.rotation} ${o.x+o.width/2} ${o.y+o.height/2})`);
 let shape;if(o.kind==='image')shape=svg('image',{x:o.x,y:o.y,width:o.width,height:o.height,href:o.image,opacity:common.opacity,preserveAspectRatio:'xMidYMid meet'});
 else if(o.kind==='unsupported')shape=svg('rect',{x:o.x,y:o.y,width:o.width,height:o.height,fill:'#fcf2de',stroke:'#baaa82','stroke-dasharray':'5 4',rx:3});
 else if(o.kind==='text')shape=svg('rect',{x:o.x,y:o.y,width:o.width,height:o.height,fill:'transparent',stroke:'none'});
 else{const path=library.shapePath?.(o,o.width,o.height);if(path){shape=svg('path',{...common,d:path,transform:`translate(${o.x} ${o.y})`});}else if(o.kind==='ellipse')shape=svg('ellipse',{...common,cx:o.x+o.width/2,cy:o.y+o.height/2,rx:o.width/2,ry:o.height/2});else if(o.kind==='diamond')shape=svg('polygon',{...common,points:`${o.x+o.width/2},${o.y} ${o.x+o.width},${o.y+o.height/2} ${o.x+o.width/2},${o.y+o.height} ${o.x},${o.y+o.height/2}`});else shape=svg('rect',{...common,x:o.x,y:o.y,width:o.width,height:o.height,rx:finite(s.cornerRadius,3,0,1000)});}
 group.append(shape);drawContainerText(group,o);drawText(group,o.kind==='unsupported'?{...o,text:o.text||'Preserved object'}:o);
 }
 layer.append(group);
 }
 const count=objects.filter(o=>o.kind==='unsupported'||o.preservedUnsupported).length;$('compatibility-banner').hidden=!count;$('compatibility-banner').textContent=`${count} unsupported object${count===1?' is':'s are'} preserved as placeholders. Check compatibility before relying on a saved copy.`;
 $('object-count').textContent=`${objects.filter(o=>o.parentId==null).length} objects`;$('grid-toggle').checked=doc.stage.gridOn!==false;$('snap-toggle').checked=!!doc.stage.snapToGrid;$('guides-toggle').checked=doc.stage.drawingGuidesOn!==false;
 renderSelection();renderLayers();renderPage();renderPrintBreaks();syncInlineText();
 if(focusId){const focused=[...layer.children].find(e=>e.dataset.objectId===focusId);const label=focusLabelId!=null?[...focused?.querySelectorAll('[data-connector-label]')||[]].find(n=>n.dataset.connectorLabel===focusLabelId):null;(label||focused||viewport).focus({preventScroll:true});}
}
function field(id,value){const e=$(id);if(!e||(document.activeElement===e||e.dataset.changed==='true')&&e.dataset.selection===selectionKey())return;if(e.type==='checkbox'){e.indeterminate=false;e.checked=!!value;e.dataset.original=String(e.checked);}else{e.value=value??'';e.dataset.original=e.value;}e.dataset.changed='false';delete e.dataset.mixed;e.dataset.selection=selectionKey();e.removeAttribute('aria-invalid');e.removeAttribute('placeholder');syncColourPicker(e);}
function textSelectionKey(list=selected()){return JSON.stringify([documentId,...list.map(o=>String(o.id)).sort()]);}
function canReplaceLabels(list){return list.length>1&&list.every(o=>!readOnly(o)&&o.kind!=='group');}
function renderTextProperty(list){
 const e=$('shape-text'),key=textSelectionKey(list),single=list.length===1,group=list.some(o=>o.kind==='group'),first=list[0];
 const mixed=!single&&list.some(o=>(o.text||'')!==(first?.text||'')),value=group||mixed?'':first?.text||'';
 // A focused field must never keep a draft from a different selection/document.
 if(key!==textPropertySelection){textPropertySelection=key;e.value=value;e.dataset.original=value;e.dataset.changed='false';e.dataset.selection=selectionKey();}
 else field('shape-text',value);
 e.readOnly=!single||group||readOnly(first);e.placeholder=group?'Select a label inside the group':mixed?'Mixed labels':'Add a label…';
 document.querySelector('label[for="shape-text"]').textContent=single&&first?.kind==='line'?'First line label':single?'Text':'Selected labels';
 const hint=$('shape-text-hint');hint.hidden=!!drawingTool()||single&&!group;hint.textContent=group?'Select an individual object inside the group to edit its label.':mixed?'Labels differ. Select one object to edit its text, or explicitly replace the selected labels.':'Shared text. Select one object to edit it, or explicitly replace the selected labels.';
 $('replace-selected-labels').hidden=!canReplaceLabels(list);
}
function closeLabelReplacement(){const dialog=$('replace-labels-dialog');labelReplacement=null;$('replacement-label').value='';if(dialog.open)dialog.close();}
$('replace-selected-labels').onclick=()=>{
 const list=selected();if(!canReplaceLabels(list))return;
 const dialog=$('replace-labels-dialog');if(dialog.open)return;
 if(formattingToolbar.closeAll({restoreFocus:true})===false)return;dialog.querySelectorAll('.dialog-message').forEach(note=>note.remove());
 labelReplacement={selection:textSelectionKey(list),revision:snapshot(),ids:ids()};
 $('replace-labels-description').textContent=`Replace the text and mixed formatting of ${list.length} selected objects with one label. Only the first label on each line changes. Leave blank to clear these labels. You can undo this change.`;
 $('apply-replacement-label').textContent=`Replace ${list.length} labels`;$('replacement-label').value='';dialog.showModal();$('replacement-label').focus();
};
$('apply-replacement-label').onclick=()=>{
 const pending=labelReplacement;if(!pending)return;
 if(pending.selection!==textSelectionKey()||pending.revision!==snapshot()||!canReplaceLabels(selected())){closeLabelReplacement();tell('The selection or diagram changed. Choose Replace selected labels again.');return;}
 const value=$('replacement-label').value;
 const applied=commit(()=>{operations.replaceObjectLabels(doc,pending.ids,value);return true;});
 if(applied){closeLabelReplacement();$('text-properties').querySelector('summary').focus({preventScroll:true});}
};
for(const id of ['close-replace-labels','cancel-replace-labels'])$(id).onclick=closeLabelReplacement;
$('replace-labels-dialog').addEventListener('cancel',event=>{event.preventDefault();closeLabelReplacement();});
$('replace-labels-dialog').addEventListener('close',()=>{labelReplacement=null;$('replacement-label').value='';if(!$('replace-selected-labels').hidden)$('text-properties').querySelector('summary').focus({preventScroll:true});});
function propertyControls(selector){return [...$('properties-form').querySelectorAll(selector)].filter(element=>!element.closest('#inline-formatting'));}
// Drawing tools retain their own defaults even when a previous selection remains.
function selectedRouteLine(){const list=selected();return !drawingTool()&&list.length===1&&list[0].kind==='line'?list[0]:null;}
function renderSelection(){
 const list=selected(),tool=drawingTool(),editableList=editable(),overlay=$('selection-overlay');syncSelectionToolbar(list);renderTextProperty(tool?[]:list);
 const context=tool||(!list.length?lastFormattingKind:null),o=context?drawingDefaults.object(context):list[0],formatList=context?[o]:list,enabled=inlineId==null&&(!!tool||list.length>0&&editableList.length===list.length);
 $('properties-form').hidden=false;
 for(const input of propertyControls('input,select,textarea,button'))input.disabled=!enabled;
 for(const panel of propertyControls('.format-popover')){const summary=panel.querySelector('summary');summary.setAttribute('aria-disabled',String(!enabled));summary.tabIndex=enabled?0:-1;}
 const singleLine=formatList.length===1&&o.kind==='line',onlyText=formatList.every(item=>item.kind==='text'),sharedLineText=singleLine||onlyText;
 connectorToolbar.setVisible(true);
 const lineFields=['shape-stroke','shape-stroke-width','shape-dash','line-start-arrow','line-end-arrow','line-route','line-corner-radius','line-hop'];
 const toolFields=tool==='line'?lineFields.slice(0,6):['text-size','text-bold','text-italic','text-underline','text-strike','text-font','text-align','text-color','text-background'];
 for(const input of propertyControls('input,select,textarea')){if(tool)input.disabled=!enabled||!toolFields.includes(input.id);else if(lineFields.includes(input.id))input.disabled=!enabled||onlyText||(!singleLine&&input.id.startsWith('line-'));}
 $('line-route').disabled=inlineId!=null||!!selectedRouteLine()&&readOnly(selectedRouteLine());
 for(const button of propertyControls('[data-line-width]'))button.disabled=!enabled||onlyText;
 const panelEnabled={'stroke-properties':enabled&&!onlyText,'text-properties':enabled&&tool!=='line','advanced-properties':enabled&&!tool,'route-properties':inlineId==null&&(!selectedRouteLine()||!readOnly(selectedRouteLine()))};
 for(const name of ['thickness','start','end','style'])panelEnabled[`line-${name}-properties`]=enabled&&(name==='thickness'||name==='style'?!onlyText:singleLine);
 panelEnabled['fill-properties']=enabled&&tool!=='line'&&formatList.some(item=>!['line','text','image'].includes(item.kind));
 for(const [id,active]of Object.entries(panelEnabled)){const summary=$(id).querySelector('summary');summary.setAttribute('aria-disabled',String(!active));summary.tabIndex=active?0:-1;}
 $('swap-line-ends').disabled=!enabled||!singleLine||!!tool;
 $('connector-properties').querySelector('[data-command="add-line-label"]').disabled=!enabled||!singleLine||!!context;
 overlay.replaceChildren();overlay.style.display=inlineId!=null?'none':'';renderConnectionPorts();
 for(const n of $('diagram-objects').children)n.setAttribute('aria-pressed',String(selectedIds.has(n.dataset.objectId)));
 $('selection-status').textContent=!list.length?'Nothing selected':`${list.length===1?list[0].kind[0].toUpperCase()+list[0].kind.slice(1):list.length+' objects'} selected${!editableList.length?' · read-only':''}`;
 for(const item of list){const local=list.length===1&&item.kind!=='line',b=local?item:objectBounds(item);overlay.append(svg('rect',{x:b.x-3/zoom,y:b.y-3/zoom,width:b.width+6/zoom,height:b.height+6/zoom,class:'selection-box',transform:local?`rotate(${item.rotation} ${item.x+item.width/2} ${item.y+item.height/2})`:null,'stroke-dasharray':readOnly(item)?'4 3':null}));}
 if(!handMode&&!textMode&&!connectMode&&editableList.length&&list.every(v=>!readOnly(v))){
 if(list.length===1&&o.kind==='line')renderLineHandles(overlay,o);else{
 const b=list.length===1?o:{...selectionBounds(),rotation:0};
 for(const[handle,x,y]of [['nw',0,0],['n',.5,0],['ne',1,0],['e',1,.5],['se',1,1],['s',.5,1],['sw',0,1],['w',0,.5]]){const p=framePoint(b,x*b.width,y*b.height);overlay.append(svg('rect',{x:p.x-3.5/zoom,y:p.y-3.5/zoom,width:7/zoom,height:7/zoom,class:'handle','data-resize':handle,style:`cursor:${resizeCursor(handle,b.rotation)}`}));}
 const top=framePoint(b,b.width/2,0),knob=framePoint(b,b.width/2,-36/zoom);overlay.append(svg('line',{x1:top.x,y1:top.y,x2:knob.x,y2:knob.y,class:'rotate-line'}),svg('circle',{cx:knob.x,cy:knob.y,r:5/zoom,class:'handle','data-rotate':'true',style:'cursor:grab'}));}
 }
 const s=o.style||{},b=formatList.length===1?o:selectionBounds();$('selection-type').textContent=tool?`New ${tool} formatting`:list.length===1?`${o.kind[0].toUpperCase()+o.kind.slice(1)}`:list.length?`${list.length} selected objects`:'Nothing selected';
 for(const k of ['x','y','width','height'])field('shape-'+k,b[k]);field('shape-rotation',o.rotation||0);field('shape-aspect',o.raw?.lockAspectRatio);
 for(const[id,key,fall]of [['shape-fill','fill',o.fill],['shape-stroke','stroke',o.stroke],['shape-stroke-width','strokeWidth',o.strokeWidth],['shape-opacity','opacity',1],['shape-dash','dash',''],['shape-corner','cornerRadius',3],['shape-shadow','dropShadow',false],['shape-gradient','gradient',false],['text-font','fontFamily','Arial'],['text-size','fontSize',16],['text-color','textColor','#29454d'],['text-background','textBackground','none'],['text-align','textAlign','center'],['text-vertical','verticalAlign','middle'],['text-position','textPosition','inside']])field(id,s[key]??fall);
 field('text-bold',s.fontWeight==='bold'||Number(s.fontWeight)>=600);field('text-italic',s.fontStyle==='italic');field('text-underline',s.textDecoration?.includes('underline'));field('text-strike',s.textDecoration?.includes('line-through'));
 if(!context)renderMixedFields(list);const backgrounds=formatList.flatMap(item=>textLabels(item.raw).map(textBackground));if(backgrounds.some(value=>value!==backgrounds[0])){const input=$('text-background');if(input.dataset.changed!=='true'&&document.activeElement!==input){input.value='';input.placeholder='Mixed';input.dataset.original='';input.dataset.mixed='true';}}for(const id of ['shape-fill','shape-stroke','text-color','text-background'])syncColourPicker($(id));
 for(const [id,panel]of [['shape-fill','fill-properties'],['shape-stroke','stroke-properties']]){const input=$(id),summary=$(panel).querySelector('summary'),preview=summary.querySelector('.quick-colour-preview');preview.style.backgroundColor=input.value==='none'?'transparent':safeColor(input.value,'transparent');preview.dataset.mixed=String(input.dataset.mixed==='true');summary.title=(panel==='fill-properties'?'Fill':o.kind==='line'?'Line colour':'Border')+': '+(input.dataset.mixed==='true'?'Mixed':input.value);}
 $('connector-properties').hidden=!!context||!singleLine;$('line-advanced-properties').hidden=tool==='text'||o.kind!=='line';
 $('shape-width').disabled=!enabled||!!tool||o.kind==='line';$('shape-height').disabled=!enabled||!!tool||o.kind==='line';
 $('shape-corner').closest('label').hidden=list.length===1&&o.kind==='line';
 const labelList=$('connector-label-list');labelList.replaceChildren();if(!context&&o.connector){for(const [index,label]of visibleConnectorLabels(o).entries()){const button=html('button',{type:'button',class:'button compact','data-edit-connector-label':label.id??'','aria-label':`Edit line label ${index+1}: ${label.text.slice(0,80)||'Empty label'}`},label.text.slice(0,36)||'Empty label');button.disabled=!enabled||label.id==null||isObjectLocked(doc,label.raw);button.onclick=()=>beginText(o.id,{labelId:label.id});labelList.append(button);}}
 {const line=singleLine?o:{...drawingDefaults.object('line'),kind:o.kind,style:{...drawingDefaults.object('line').style,...o.style}};field('line-route',connectorRouteValue((selectedRouteLine()||drawingDefaults.object('line')).connector));field('line-corner-radius',line.connector.cornerRadius);field('line-hop',line.connector.lineHop);$('line-hop').disabled=!enabled||!singleLine||!!tool||line.connector.route==='curved';$('line-corner-radius').disabled=!enabled||!singleLine||!!tool||line.connector.route!=='orthogonal';connectorToolbar.sync(line);}
 syncTextToolbar();
 if(inlineId!=null){for(const button of document.querySelectorAll('.selection-actions-quick button'))button.disabled=true;setPanelEnabled('arrange-properties',false);}else setPanelEnabled('arrange-properties',!!list.length&&!tool);
}
function setPanelEnabled(id,enabled){const panel=$(id),summary=panel.querySelector('summary');panel.hidden=false;summary.setAttribute('aria-disabled',String(!enabled));summary.tabIndex=enabled?0:-1;if(!enabled)panel.open=false;}

function renderMixedFields(list){
 if(list.length<2)return;
 const values={...styleFields,'text-bold':'fontWeight','text-italic':'fontStyle','text-underline':'textDecoration','text-strike':'textDecoration'};
 for(const [id,key] of Object.entries(values)){
  const e=$(id);if(id==='shape-text'||!e||document.activeElement===e||e.dataset.changed==='true')continue;
  const read=o=>id==='text-underline'?!!o.style?.textDecoration?.includes('underline'):id==='text-strike'?!!o.style?.textDecoration?.includes('line-through'):key==='text'?o.text||'':key==='lockAspectRatio'?!!o.raw?.lockAspectRatio:o.style?.[key];
  const first=read(list[0]);if(list.every(o=>read(o)===first))continue;e.dataset.mixed='true';
  if(e.type==='checkbox'){e.indeterminate=true;e.dataset.original=String(e.checked);}
  else if(e.tagName==='SELECT'){let option=e.querySelector('option[value="__mixed__"]');if(!option){option=html('option',{value:'__mixed__',disabled:''},'Mixed');e.prepend(option);}e.value='__mixed__';e.dataset.original=e.value;}
  else{e.value='';e.placeholder='Mixed';e.dataset.original='';}
 }
}
function renderLineHandles(overlay,o){const ps=o.connector?.points||[];ps.forEach(([x,y],i)=>{const endpoint=i===0||i===ps.length-1;overlay.append(svg(endpoint?'circle':'rect',endpoint?{cx:x,cy:y,r:5/zoom,class:'handle','data-line-point':i,'data-line-id':o.id,style:'cursor:crosshair'}:{x:x-3.5/zoom,y:y-3.5/zoom,width:7/zoom,height:7/zoom,class:'handle','data-line-point':i,'data-line-id':o.id,style:'cursor:move'}));});}
function setSelection(values,{add=false,toggle=false}={}){if(!add&&!toggle)selectedIds.clear();for(const value of values){const key=String(value);if(toggle&&selectedIds.has(key))selectedIds.delete(key);else selectedIds.add(key);}renderSelection();}
function focusMindmapNode(id){setSelection([id]);const node=[...$('diagram-objects').children].find(n=>n.dataset.objectId===String(id));node?.focus({preventScroll:true});const o=byId(id);if(o){const b=objectBounds(o),pad=40/zoom;if(b.x<view.x+pad||b.x+b.width>view.x+view.width-pad||b.y<view.y+pad||b.y+b.height>view.y+view.height-pad){view.x=b.x+b.width/2-view.width/2;view.y=b.y+b.height/2-view.height/2;updateView();}}}
function extendMindmap(relation,direction){if(selectedIds.size!==1)return;const result=commit(()=>[mindmap.addMindmapNode(doc,selected()[0].id,{relation,...(direction?{direction}:{})})]);if(result?.length){focusMindmapNode(result[0]);tell('Mindmap '+relation+' added. Press Enter to edit its label.');}}
function renderPage(){if($('page-dialog').open)return;field('page-width',doc.stage.width||1600);field('page-height',doc.stage.height||1000);field('page-background-color',doc.stage.background||'#fff');field('page-grid-size',doc.stage.gluffy?.gridSize||doc.stage.gridSize||20);}
function syncSelectionToolbar(list=selected()){
 const key=selectionKey(),changed=key!==toolbarSelection;
 if(changed){toolbarSelection=key;cancelFormattingFields();formattingToolbar.closeAll({discard:true,restoreFocus:true});}
 const tool=drawingTool();
 if(!tool&&list.length)lastFormattingKind=list.length===1&&['line','text'].includes(list[0].kind)?list[0].kind:'shape';
 const kind=tool||(!list.length?lastFormattingKind:null);
 $('selection-tools').hidden=false;
 $('properties-form').setAttribute('aria-label',tool=== 'line'?'New line formatting':tool==='text'?'New text formatting':'Selected object formatting');
 const singleLine=kind==='line'||!kind&&list.length===1&&list[0].kind==='line';
 const onlyText=kind==='text'||!kind&&list.length>0&&list.every(o=>o.kind==='text');
 document.querySelector('.quick-text-controls').hidden=true;
 $('text-properties').hidden=false;$('advanced-properties').hidden=false;
 $('shape-text').hidden=!!tool;document.querySelector('label[for="shape-text"]').hidden=!!tool;
 $('text-format-hint').textContent=tool==='text'?'Formatting applies to the next text you place.':'Formatting applies to the selected objects. Double-click a label to edit and format selected words. Alt+F10 focuses its text toolbar.';
 $('line-route').setAttribute('aria-label',selectedRouteLine()?'Selected line route':'New line route');
 $('line-route-label').textContent=selectedRouteLine()?'Selected line route':'New line route';
 $('line-route-hint').textContent=selectedRouteLine()?'Applies only to this selected line. Rounded uses a right-angle path with soft corners.':'Applies to new lines. Existing lines stay unchanged.';
 const routeLabel=$('line-route').getAttribute('aria-label');$('route-properties').querySelector('summary').setAttribute('aria-label',routeLabel);$('route-properties').querySelector('summary').title=routeLabel;
 $('route-properties').hidden=false;$('swap-line-ends').hidden=false;$('appearance-properties').hidden=true;$('stroke-properties').hidden=false;
 $('shape-stroke').setAttribute('aria-label',singleLine||onlyText?'Line colour':'Border colour');
 $('fill-properties').hidden=false;
 $('stroke-properties').querySelector('.quick-control-name').textContent=singleLine||onlyText?'Line colour':'Border';
 syncSelectionCommands(document.querySelector('.app'),tool?[]:list,{readOnly,hasStyle:!!styleClipboard,canFit:canFitObjectToText});
 $('selection-type').textContent=list.length===1?list[0].kind:list.length?`${list.length} selected objects`:'';
 const editableCount=list.filter(o=>!readOnly(o)).length,ownLocked=list.some(o=>o.raw?.lockShape);
 const readonly=$('selection-readonly');readonly.hidden=!list.length||editableCount===list.length;
 readonly.textContent=editableCount&&editableCount!==list.length?'Selection includes read-only objects':'Preserved read-only object';
 readonly.title='Locked or unsupported objects stay unchanged. Unlock the selection or choose editable objects to format.';
 const lock=$('selection-lock'),lockedCount=list.filter(o=>o.locked||o.raw?.lockShape).length;
 const lockState=lockedCount===0?'unlocked':lockedCount===list.length?'locked':'mixed';
 lock.dataset.lockState=lockState;lock.title=(ownLocked?'Unlock selected objects':'Lock selected objects')+(lockState==='mixed'?' (mixed lock states)':'');
 lock.setAttribute('aria-label',lock.title);lock.setAttribute('aria-pressed',lockState==='mixed'?'mixed':String(lockedCount>0));
 lock.querySelector('[data-lock-shackle]').setAttribute('d',lockedCount?'M7 11V7a5 5 0 0 1 10 0v4':'M7 11V7a5 5 0 0 1 9.9-1');
 lock.disabled=!!tool||!list.length||list.some(o=>o.readOnly||o.kind==='unsupported'||o.id==null||(o.locked&&!o.raw?.lockShape));
 document.querySelector('[data-command="layers"]')?.setAttribute('aria-expanded',String($('layers-dialog').open));
}
function showPanel(panel){
 if(panel==='page'){if($('page-dialog').open)return;$('page-dialog').querySelectorAll('.dialog-message').forEach(note=>note.remove());renderPage();field('page-preset','custom');$('page-dialog').showModal();return;}
 if(panel==='layers'){
  if($('layers-dialog').open)return;layersOpener=document.activeElement;renderLayers();$('layers-dialog').showModal();syncSelectionToolbar();$('add-layer').focus({preventScroll:true});
 }
}
$('selection-lock').onclick=()=>commands(selected().some(o=>o.raw?.lockShape)?'unlock':'lock');
$('close-layers').onclick=()=>$('layers-dialog').close();
$('layers-dialog').addEventListener('cancel',event=>{event.preventDefault();$('layers-dialog').close();});
$('layers-dialog').addEventListener('close',()=>{if($('layers-dialog').open)return;syncSelectionToolbar();(layersOpener?.isConnected&&!layersOpener.disabled?layersOpener:viewport).focus({preventScroll:true});});
$('page-dialog').addEventListener('cancel',event=>{event.preventDefault();$('page-dialog').close();});
$('page-dialog').addEventListener('close',()=>{if(!$('page-dialog').open)viewport.focus({preventScroll:true});});
function renderLayers(){const host=$('layer-list');host.replaceChildren();for(const layer of operations.listLayers(doc)){const row=html('div',{class:'layer-row'+(layer.active?' active':'')});const select=html('button',{title:'Activate layer','aria-label':`Activate ${layer.name}`},layer.active?'●':'○');select.onclick=()=>commit(()=>operations.setLayerProperties(doc,layer.guid||layer.id,{active:true}));const name=html('input',{type:'text',value:layer.name,'aria-label':`Layer name ${layer.name}`});name.onchange=()=>commit(()=>operations.renameLayer(doc,layer.guid||layer.id,name.value));const visible=html('button',{title:layer.visible===false?'Show layer':'Hide layer','aria-label':`Toggle visibility ${layer.name}`},layer.visible===false?'◌':'◉');visible.onclick=()=>commit(()=>operations.setLayerProperties(doc,layer.guid||layer.id,{visible:layer.visible===false}));const lock=html('button',{title:layer.locked?'Unlock layer':'Lock layer','aria-label':`Toggle lock ${layer.name}`},layer.locked?'▣':'□');lock.onclick=()=>commit(()=>operations.setLayerProperties(doc,layer.guid||layer.id,{locked:!layer.locked}));const up=html('button',{title:'Move layer up','aria-label':`Move ${layer.name} up`},'↑');up.onclick=()=>commit(()=>operations.reorderLayer(doc,layer.guid??layer.id,Math.min(operations.listLayers(doc).length-1,operations.listLayers(doc).findIndex(l=>l.guid===layer.guid)+1)));const down=html('button',{title:'Move layer down','aria-label':`Move ${layer.name} down`},'↓');down.onclick=()=>commit(()=>operations.reorderLayer(doc,layer.guid??layer.id,Math.max(0,operations.listLayers(doc).findIndex(l=>l.guid===layer.guid)-1)));const remove=html('button',{title:'Delete layer','aria-label':`Delete layer ${layer.name}`},'×');remove.onclick=()=>{if(confirm(`Delete layer “${layer.name}”? Objects will move to another layer where supported.`))commit(()=>operations.deleteLayer(doc,layer.guid||layer.id));};const duplicate=html('button',{title:'Duplicate layer','aria-label':`Duplicate ${layer.name}`},'⧉');duplicate.onclick=()=>commit(()=>operations.duplicateLayer(doc,layer.guid??layer.id,layer.name+' copy'));row.append(select,name,visible,lock,up,down,duplicate,remove);host.append(row);}}
function updateView(){const r=viewport.getBoundingClientRect();view.width=Math.max(1,r.width)/zoom;view.height=Math.max(1,r.height)/zoom;canvas.setAttribute('viewBox',`${view.x} ${view.y} ${view.width} ${view.height}`);$('zoom-reset').textContent=`${Math.round(zoom*100)}%`;if(selectedIds.size)renderSelection();else renderConnectionPorts();positionInlineEditor();}
function setZoom(value,centre){const before={...view},cx=centre?.x??view.x+view.width/2,cy=centre?.y??view.y+view.height/2;zoom=Math.max(.05,Math.min(5,value));updateView();view.x=cx-view.width*(cx-before.x)/before.width;view.y=cy-view.height*(cy-before.y)/before.height;updateView();}
function fitBounds(list){
 const bounds=boundsOf(list);
 for(const o of list){if(o.kind!=='line')continue;for(const label of visibleConnectorLabels(o)){if(!label.text.trim())continue;try{const {box}=connectorLabelLayout(o,label),right=Math.max(bounds.x+bounds.width,box.x+box.width),bottom=Math.max(bounds.y+bounds.height,box.y+box.height);bounds.x=Math.min(bounds.x,box.x);bounds.y=Math.min(bounds.y,box.y);bounds.width=right-bounds.x;bounds.height=bottom-bounds.y;}catch{ /* Preserve invalid imported labels without expanding the viewport. */ }}}
 return bounds;
}
function fit(list=objects){const b=fitBounds(list.length?list:[{x:0,y:0,width:doc.stage.width||1600,height:doc.stage.height||1000}]),r=viewport.getBoundingClientRect();zoom=Math.max(.05,Math.min(1.5,(r.width-100)/Math.max(b.width,100),(r.height-100)/Math.max(b.height,100)));updateView();view.x=b.x+(b.width-view.width)/2;view.y=b.y+(b.height-view.height)/2;updateView();}
function point(event){const matrix=canvas.getScreenCTM();return matrix?new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse()):{x:0,y:0};}
function snapped(value){const grid=finite(doc.stage.gluffy?.gridSize||doc.stage.gridSize,20,5,100);return doc.stage.snapToGrid?Math.round(value/grid)*grid:value;}
const selectionInstruction='';
function syncPanCursor(){const panning=drag?.type==='pan',ready=handMode||spaceHeld;viewport.style.cursor=panning?'grabbing':ready?'grab':textMode?'text':'';viewport.classList.toggle('text-ready',textMode&&!ready);viewport.classList.toggle('pan-ready',ready);viewport.classList.toggle('panning',panning);}
function syncConnectionTools(){const route=$('connector-route').value;$('hand-tool').setAttribute('aria-pressed',String(handMode));$('select-tool').setAttribute('aria-pressed',String(!connectMode&&!handMode&&!textMode));syncPanCursor();$('connect-tool').setAttribute('aria-pressed',String(connectMode&&route!=='straight'));$('straight-line-tool').setAttribute('aria-pressed',String(connectMode&&route==='straight'));$('select-tool').classList.toggle('active',!connectMode&&!handMode&&!textMode);$('text-tool').setAttribute('aria-pressed',String(textMode));$('text-tool').classList.toggle('active',textMode);}
function connectTool(value,route){if(!flushFormattingFields())return false;if(inlineId!=null&&finishText()===false)return false; textMode=false;if(['pan','connect','reconnect','label'].includes(drag?.type))cancelDrag();handMode=false;if(route)$('connector-route').value=route;drawingDefaults.line(connectorRouteOptions($('connector-route').value));connectMode=value;connectSource=null;connectSourcePort='auto';syncConnectionTools();$('canvas-instruction').textContent=value?($('connector-route').value==='straight'?'Drag anywhere to draw a line. Drop an end on a highlighted connection point to attach it. Escape cancels.':'Drag between connection points, or choose a source shape then a destination.'):selectionInstruction;renderSelection();}
function textTool(){
 if(inlineId!=null&&finishText()===false)return;
 if(drag)cancelDrag();if(connectTool(false)===false)return;textMode=true;syncConnectionTools();renderSelection();
 $('canvas-instruction').textContent='Click to place text, or press Enter to add it at the centre. Escape cancels.';
 viewport.focus({preventScroll:true});
}
function createStandaloneText(position){
 const layer=doc.stage.layers?.find(layer=>layer.active)??doc.stage.layers?.[0];
 if(layer&&(layer.locked||layer.visible===false)){tell('Choose a visible, unlocked layer before adding text.');return;}
 const draft={base:snapshot(),selection:ids(),undo:[...undoStack],redo:[...redoStack]};
 if(connectTool(false)===false)return;
 const result=commit(()=>{const id=addShape(doc,'text',{x:snapped(position.x),y:snapped(position.y),text:'Text',width:180,height:50});drawingDefaults.apply(doc,id,'text');return[id];});
 if(!result)return;
 beginText(result[0],{creationDefaults:true});if(inlineId!=null)newTextDraft=draft;
}
function handTool(value){if(inlineId!=null&&finishText()===false)return;if(drag)cancelDrag();if(connectTool(false)===false)return;handMode=value;syncConnectionTools();$('canvas-instruction').textContent=value?'Drag to pan. Arrow keys pan the view. V or Escape returns to Select.':selectionInstruction;renderSelection();}
function newConnection(source,target,startPort,endPort){const options=connectorRouteOptions($('connector-route').value),id=connectors.connectShapes(doc,source,target,{...options,startPort,endPort});drawingDefaults.apply(doc,id,'line');connectors.setConnectorOptions(doc,id,options);return id;}
function newDrawnLine(gesture,target,p){
 const options=connectorRouteOptions($('connector-route').value),start=gesture.sourceId!=null?{nodeId:gesture.sourceId,port:gesture.startPort}:{point:[snapped(gesture.start.x),snapped(gesture.start.y)]},end=target?{nodeId:target.id,port:target.port}:{point:[snapped(p.x),snapped(p.y)]};
 const id=connectors.createConnector(doc,start,end,options);drawingDefaults.apply(doc,id,'line');connectors.setConnectorOptions(doc,id,options);return id;
}
function activateConnector(o,port='auto'){
 if(!canConnect(o)){tell('Choose an editable shape, image or group.');return;}
 if(connectSource==null){connectMode=true;connectSource=o.id;connectSourcePort=port;setSelection([o.id]);syncConnectionTools();$('canvas-instruction').textContent='Choose a destination shape or connection point. Escape cancels.';return;}
 if(String(connectSource)===String(o.id))return;
 commit(()=>[newConnection(connectSource,o.id,connectSourcePort,port)]);connectTool(false);
}
function canConnect(o){return !!o&&!readOnly(o)&&!['line','text'].includes(o.kind)&&!(o.kind==='group'&&objects.some(child=>String(child.groupId)===String(o.id)&&readOnly(child)));}
function connectionGesture(){return drag?.type==='connect'||drag?.type==='reconnect';}
function connectionPorts(o,includeCenter=connectMode||connectionGesture(),onShape=connectMode||connectionGesture()){
 const ports=connectors.getPorts(doc,o.id),center=ports.find(p=>p.name==='center');
 // Keep connection handles separate from the existing edge resize handles.
 // The short stem marks the exact attachment; the larger hit target stays usable at every zoom.
 return ports.filter(p=>p.name!=='center'||includeCenter).map(p=>{const dx=p.x-center.x,dy=p.y-center.y,length=Math.hypot(dx,dy)||1;return {...p,hx:p.x+(onShape?0:dx/length*14/zoom),hy:p.y+(onShape?0:dy/length*14/zoom)};});
}
function nearConnectionHandle(id,p){
 const o=byId(id);if(!canConnect(o))return false;
 return connectionPorts(o).some(port=>{const dx=port.hx-port.x,dy=port.hy-port.y,t=Math.max(0,Math.min(1,((p.x-port.x)*dx+(p.y-port.y)*dy)/(dx*dx+dy*dy||1)));return Math.hypot(p.x-port.x-t*dx,p.y-port.y-t*dy)<=8/zoom;});
}
function connectionCandidates(){return objects.filter(o=>canConnect(o)&&(o.groupId==null||selectedIds.has(String(o.id))||String(o.id)===hoveredConnectionId));}
function renderConnectionPorts(){
 const host=$('connection-overlay'),focused=document.activeElement?.closest?.('[data-connect-port]'),focus=focused&&{id:focused.dataset.connectId,port:focused.dataset.connectPort};host.replaceChildren();
 for(const node of $('diagram-objects').children)node.classList.toggle('connection-reconnecting',drag?.type==='reconnect'&&String(drag.lineId)===node.dataset.objectId);
 $('selection-overlay').classList.toggle('connection-reconnecting',drag?.type==='reconnect');
 $('selection-overlay').classList.toggle('connection-tools-active',connectMode||connectionGesture());
 if(handMode||textMode||spaceHeld||inlineId!=null||drag&&!connectionGesture())return;
 const connecting=connectMode||connectionGesture();
 for(const o of connectionCandidates()){
  if(!connecting&&!selectedIds.has(String(o.id))&&String(o.id)!==hoveredConnectionId)continue;
  if(drag?.target?.id===String(o.id))host.append(svg('rect',{x:o.x-3/zoom,y:o.y-3/zoom,width:o.width+6/zoom,height:o.height+6/zoom,transform:`rotate(${o.rotation} ${o.x+o.width/2} ${o.y+o.height/2})`,class:'connection-target-outline'}));
  for(const p of connectionPorts(o)){
   const source=drag?.type==='connect'?String(drag.sourceId)===String(o.id)&&drag.startPort===p.name:String(connectSource)===String(o.id)&&connectSourcePort===p.name;
   const target=drag?.target?.id===String(o.id)&&drag.target.port===p.name;
   const g=svg('g',{'data-connect-id':o.id,'data-connect-port':p.name,class:'connection-port'+(connecting?' connection-on-shape':'')+(source?' connection-source':'')+(target?' connection-target':''),role:'button',tabindex:0,'aria-label':`${p.name.replaceAll('-',' ')} connection point: ${String(o.text||o.kind).slice(0,100)}`});
   const title=svg('title');title.textContent=`Drag from the ${p.name} connection point, or press Enter to connect`;
   g.append(title,svg('path',{d:`M${p.hx-4/zoom} ${p.hy}h${8/zoom}M${p.hx} ${p.hy-4/zoom}v${8/zoom}`,class:'connection-plus'}),svg('line',{x1:p.x,y1:p.y,x2:p.hx,y2:p.hy,class:'connection-stem'}),svg('circle',{cx:p.hx,cy:p.hy,r:8/zoom,class:'connection-hit'}),svg('circle',{cx:p.hx,cy:p.hy,r:4/zoom,class:'connection-dot'}));host.append(g);
  }
 }
 if(drag?.type==='connect'){
  const a=drag.sourceId!=null?connectors.portPosition(doc,drag.sourceId,drag.startPort):[snapped(drag.start.x),snapped(drag.start.y)],target=drag.target,b=target?[target.x,target.y]:[snapped(drag.current.x),snapped(drag.current.y)];
  const type=$('connector-route').value,route=type==='rounded'?'orthogonal':type,mid=(a[0]+b[0])/2,points=route==='orthogonal'?[a,[mid,a[1]],[mid,b[1]],b]:[a,b];
  host.prepend(svg('path',{d:connectors.connectorPath({points,route,cornerRadius:type==='rounded'?16:0}),class:'connection-preview','data-connection-preview':'','aria-hidden':'true'}));
 }
 if(drag?.type==='reconnect'&&drag.moved){
  try{const preview=JSON.parse(drag.base).doc;applyReconnection(preview,drag);const c=connectors.getConnector(preview,drag.lineId);host.prepend(svg('path',{d:connectors.connectorPath(c),class:'connection-preview','data-connection-preview':'','aria-hidden':'true'}));}catch{ /* Invalid targets do not change the saved connector. */ }
 }
 if(focus){const next=[...host.children].find(n=>n.dataset.connectId===focus.id&&n.dataset.connectPort===focus.port);next?.focus({preventScroll:true});}
}
function connectionTarget(p,sourceId,event){
 let best=null,distance=12/zoom;
 // Reverse paint order resolves coincident points to the frontmost object.
 for(const o of connectionCandidates().reverse()){
  if(String(o.id)===String(sourceId))continue;
  for(const port of connectionPorts(o,true,true)){const d=Math.min(Math.hypot(p.x-port.hx,p.y-port.hy),Math.hypot(p.x-port.x,p.y-port.y));if(d<distance){distance=d;best={id:String(o.id),port:port.name,x:port.x,y:port.y};}}
 }
 // Keep the existing endpoint-drop-on-body workflow, with the same nearest
 // point highlighted during the preview. New connectors require an explicit point.
 if(!best&&event&&typeof document.elementsFromPoint==='function'){
  const nodes=document.elementsFromPoint(event.clientX,event.clientY);
  for(const node of nodes){const o=byId(effectiveId(node.closest('[data-object-id]'),event));if(!canConnect(o)||String(o.id)===String(sourceId))continue;const port=connectors.getPorts(doc,o.id).reduce((a,b)=>Math.hypot(a.x-p.x,a.y-p.y)<=Math.hypot(b.x-p.x,b.y-p.y)?a:b);best={id:String(o.id),port:port.name,x:port.x,y:port.y};break;}
 }
 return best;
}
function applyReconnection(document,gesture){
 const {lineId,end,target,current,pointIndex}=gesture;
 if(target)connectors.reconnectConnector(document,lineId,end,target.id,target.port);
 else{connectors.detachConnectorEndpoint(document,lineId,end);connectors.moveConnectorPoint(document,lineId,pointIndex,snapped(current.x),snapped(current.y));}
}
function releasePointer(id){if(id!=null&&canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);}
function cancelDrag(event){
 if(!drag||event?.pointerId!=null&&drag.pointerId!=null&&event.pointerId!==drag.pointerId)return;
 const active=drag;drag=null;if(active.base&&!['connect','reconnect'].includes(active.type)&&(active.type!=='label'||snapshot()===active.revision))doc=JSON.parse(active.base).doc;
 releasePointer(active.pointerId);syncPanCursor();$('drawing-guides').replaceChildren();render();
}
function addLibraryShape(shapeId,where){const position=where||{x:view.x+view.width/2-75,y:view.y+view.height/2-40};commit(()=>[library.insertLibraryShape(doc,shapeId,{x:snapped(position.x),y:snapped(position.y)})]);}
function addCustomAsset(asset,where){const position=where||{x:view.x+view.width/2-asset.width/2,y:view.y+view.height/2-asset.height/2};commit(()=>[library.insertImageAsset(doc,asset,{x:snapped(position.x),y:snapped(position.y)})]);}
function renderLibrary(){const host=$('shape-library'),search=$('shape-search').value.toLowerCase(),cat=$('library-category').value;host.replaceChildren();let optionalCount=0;for(const lib of paletteLibraries(library.libraries||[],{category:cat,search})){const shapes=lib.shapes;if(!shapes.length)continue;const section=html('section',{class:'library-section'});section.append(html('h3',{},lib.name));const grid=html('div',{class:'shape-grid'});for(const shape of shapes){if(lib.optional&&optionalCount++>=60)continue;const button=html('button',{class:'shape-button',draggable:'true',title:`Add ${shape.name}`,'aria-label':shape.name,'data-shape':shape.id});const icon=svg('svg',{viewBox:'0 0 60 44','aria-hidden':'true'});
      if(shape.preserveAspectRatio){
        const scale=Math.min(48/shape.width,32/shape.height),w=shape.width*scale,h=shape.height*scale,x=(60-w)/2,y=(44-h)/2,d=library.shapePath?.(shape.id,w,h);
        if(d)icon.append(svg('path',{d,transform:`translate(${x} ${y})`}));
        else if(shape.kind==='ellipse')icon.append(svg('ellipse',{cx:30,cy:22,rx:w/2,ry:h/2}));
        else if(shape.kind==='diamond')icon.append(svg('path',{d:`M30 ${y} L${x+w} 22 L30 ${y+h} L${x} 22 Z`}));
        else icon.append(svg('rect',{x,y,width:w,height:h}));
      }else{
        const d=library.shapePath?.(shape.id,50,34);
        if(d)icon.append(svg('path',{d,transform:'translate(5 5)',fill:shape.fillNone?'none':null}));else if(shape.kind==='ellipse')icon.append(svg('ellipse',{cx:30,cy:22,rx:24,ry:16}));else if(shape.kind==='diamond')icon.append(svg('path',{d:'M30 3 57 22 30 41 3 22Z'}));else icon.append(svg('rect',{x:6,y:6,width:48,height:32,rx:3}));
      }button.append(icon,html('span',{},shape.name));button.onclick=()=>addLibraryShape(shape.id);button.ondragstart=e=>e.dataTransfer.setData('application/x-gluffy-shape',shape.id);grid.append(button);}if(grid.children.length){section.append(grid);host.append(section);}}customLibraryUI?.renderPalette(host,{search,category:search?'all':cat});if(optionalCount>60)host.append(html('p',{class:'field-hint'},'Showing 60 icon matches. Narrow your search or choose an icon category.'));}
function initialiseLibrary(){const select=$('library-category');for(const lib of library.libraries||[])select.append(html('option',{value:lib.id},lib.name));renderLibrary();const host=$('template-list');for(const [i,t]of(library.templates||[]).entries()){const button=html('button',{class:'template-card'});button.append(html('div',{class:'template-symbol'},['▦','⤴','▤','◇','⌘','▥'][i%6]),html('strong',{},t.name),html('small',{},t.description));button.onclick=()=>{try{const candidate=library.createTemplate(t.id);replaceDocument(candidate,t.name);$('templates-dialog').close();}catch(e){error(e);}};host.append(button);}}

function setText(id,text){operations.setObjectStyles(doc,[id],{text});}
function effectiveId(node,event={}){const o=byId(node?.dataset.objectId);if(!o)return null;return !event.altKey&&o.groupId!=null?String(o.groupId):String(o.id);}
function beginText(id,options={}){
 if(inlineId!=null&&finishText()===false)return;
 const o=byId(id);if(!o||readOnly(o)||o.kind==='group')return;
 let label=null,source=safeLabelHTML(o);inlineLabel=null;
 if(o.kind==='line'){
  const labels=visibleConnectorLabels(o);label=options.create?null:options.labelId!=null?labels.find(item=>String(item.id)===String(options.labelId)):labels[0];
  if(options.labelId!=null&&!label)return;
  if(label&&(label.id==null||isObjectLocked(doc,label.raw))){tell('This connector label is locked or read-only.');return;}
  try{const position=label?.position??(options.point?connectorLabelPosition(o.connector,[options.point.x,options.point.y]):.5);connectorLabelLayout(o,label||{position,html:''});source=richtext.sanitizeRichText(label?.html||'');inlineLabel={labelId:label?.id??null,position};}catch{tell('This imported label cannot be edited safely. Its original data is preserved.');return;}
 }
 inlineBackground=textBackground(o.kind==='line'?label?.raw:o.raw);$('inline-background').value=inlineBackground;$('inline-background').removeAttribute('aria-invalid');syncColourPicker($('inline-background'));inlineId=id;inlineRevision=snapshot();setSelection([id]);const e=$('inline-editor');e.style.fontSize=finite(o.style.fontSize,16)+'px';e.style.fontFamily=safeFont(o.style.fontFamily);e.style.color=safeColor(o.style.textColor,'#29454d');e.style.textAlign=o.style.textAlign||'center';for(const property of ['fontWeight','fontStyle','textDecoration'])e.style[property]=options.creationDefaults?o.style[property]||'normal':'';e.setAttribute('aria-label',o.kind==='line'?'Edit connector label':'Edit text');e.innerHTML=source;e.dataset.original=e.innerHTML;e.hidden=false;showInlineToolbar();syncInlineText();positionInlineEditor();e.focus({preventScroll:true});const range=document.createRange();range.selectNodeContents(e);const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);inlineFormatting.start();
}
// New text may replace every styled placeholder node. Keep the editor's inherited
// defaults in the saved markup without overwriting explicit per-word formatting.
function newTextHTML(editor){
 const wrapper=document.createElement('div');
 for(const property of ['fontFamily','fontSize','color','fontWeight','fontStyle','textDecoration','textAlign'])wrapper.style[property]=editor.style[property];
 for(const child of editor.childNodes)wrapper.append(child.cloneNode(true));
 return wrapper.outerHTML;
}
// Only the first Text-tool commit sizes a fresh label. Existing/imported and
// manually resized text boxes keep their chosen wrapping width on later edits.
function fitNewText(id){
 const object=operations.editableObjects(doc).find(object=>String(object.id)===String(id));
 const runs=richtext.parseRichText(labelHTML(object.raw)||''),fontSize=finite(object.style.fontSize,16,1,512);
 const measureText=(text,style)=>{textMeasure.font=`${style.italic?'italic ':''}${style.bold?'bold ':''}${style.fontSize}px ${safeFont(style.fontFamily)}`;return textMeasure.measureText(text).width;};
 const natural=richtext.layoutRichText(runs,{width:1e7,height:1e7,fontSize,measureText});
 const width=Math.max(40,Math.min(180,Math.ceil(natural.width+14)));
 const wrapped=richtext.layoutRichText(runs,{width:width-14,height:1e7,fontSize,measureText});
 operations.resizeObject(doc,id,{x:object.x,y:object.y,width,height:Math.max(38,Math.ceil(wrapped.height+8))});
}
function finishText(cancel=false,restoreFocus=true){
 if(inlineId==null)return;if(restoringInlineFocus)return false;
 if(!cancel&&(!inlineFormatting.flush()||!flushInlineBackground()))return false;
 invalidInlineControl=null;const e=$('inline-editor'),id=inlineId,label=inlineLabel,revision=inlineRevision,background=$('inline-background').value,backgroundChanged=background!==inlineBackground;
 inlineId=null;inlineLabel=null;inlineRevision='';inlineFormatting.close();closeColourPicker($('inline-background'));e.hidden=true;document.querySelector('.actionbar').classList.remove('text-editing');syncInlineText();const draft=newTextDraft;newTextDraft=null;
 const apply=()=>{if(label)setConnectorLabel(doc,id,{...label,html:e.innerHTML,preserveText:label.labelId!=null&&e.innerHTML===e.dataset.original,...(backgroundChanged?{background}:{})});else{if(e.innerHTML!==e.dataset.original)richtext.setRichText(doc,id,draft?newTextHTML(e):e.innerHTML);if(backgroundChanged)operations.setObjectStyles(doc,[id],{textBackground:background});}};
 // Placement, typing and background are one history step; Escape changes nothing.
 if(draft&&snapshot()===revision){
  const candidate=doc;undoStack=draft.undo;redoStack=draft.redo;doc=JSON.parse(draft.base).doc;selectedIds=new Set(draft.selection);
  if(cancel||!e.textContent.trim()){render();changed();}
  else commit(()=>{doc=candidate;apply();fitNewText(id);return[id];});
 }else if(!cancel&&(e.innerHTML!==e.dataset.original||backgroundChanged)){if(snapshot()!==revision)tell('The diagram changed while text was being edited. Reopen the label before editing it.');else commit(apply);}
 renderSelection();if(restoreFocus)viewport.focus({preventScroll:true});
}
let invalidInlineControl=null,restoringInlineFocus=false;
function focusInlineControl(input){
 invalidInlineControl=input;if(restoringInlineFocus)return;restoringInlineFocus=true;
 try{toolbarOverflow.reveal($('inline-formatting'));if(input.hidden){const host=input.closest('.colour-field'),trigger=host?.querySelector('.colour-trigger');if(host?.querySelector('.colour-picker')?.hidden)trigger?.click();else trigger?.focus({preventScroll:true});}else input.focus({preventScroll:true});}
 finally{restoringInlineFocus=false;}
}
document.addEventListener('focusin',event=>{
 if(inlineId!=null&&invalidInlineControl?.getAttribute('aria-invalid')==='true'&&!$('inline-formatting').contains(event.target)&&!$('inline-editor').contains(event.target)&&event.target!==$('toolbar-overflow-toggle')&&!$('toolbar-overflow-panel').contains(event.target))focusInlineControl(invalidInlineControl);
});
function flushInlineBackground(){
 const input=$('inline-background');
 try{input.value=checkedTextBackground(input.value);input.removeAttribute('aria-invalid');syncColourPicker(input);positionInlineEditor();return true;}
 catch(error){input.setAttribute('aria-invalid','true');tell(error.message);focusInlineControl(input);return false;}
}

function startDrag(event){if(drag)return;if(event.button!==0&&event.button!==1)return;if(inlineId!=null&&!$('inline-editor').contains(event.target)&&finishText()===false)return;closeContext(false);const p=point(event);lastPointer=p;
 if(handMode||spaceHeld||event.button===1){drag={type:'pan',pointerId:event.pointerId,clientX:event.clientX,clientY:event.clientY,view:{...view}};event.preventDefault();canvas.setPointerCapture(event.pointerId);viewport.focus({preventScroll:true});syncPanCursor();renderConnectionPorts();return;}
 if(textMode){event.preventDefault();createStandaloneText(p);return;}
 const port=event.target.closest('[data-connect-port]');if(port){const o=byId(port.dataset.connectId);if(!canConnect(o))return;const sourcePort=connectionPorts(o).reduce((a,b)=>Math.hypot(a.hx-p.x,a.hy-p.y)<=Math.hypot(b.hx-p.x,b.hy-p.y)?a:b).name;setSelection([o.id]);drag={type:'connect',allowFree:connectMode&&$('connector-route').value==='straight',pointerId:event.pointerId,sourceId:o.id,startPort:sourcePort,start:p,current:p,base:snapshot(),target:null};canvas.setPointerCapture(event.pointerId);renderConnectionPorts();event.preventDefault();return;}
 const h=event.target.closest('[data-resize],[data-rotate],[data-line-point]');if(h){const b=selectionBounds(),single=selected().length===1?selected()[0]:null;drag={pointerId:event.pointerId,frame:single&&single.kind!=='line'?{x:single.x,y:single.y,width:single.width,height:single.height,rotation:single.rotation}:null,type:h.hasAttribute('data-resize')?'resize':h.hasAttribute('data-rotate')?'rotate':'line',handle:h.dataset.resize,start:p,base:snapshot(),bounds:b,selection:ids(),lineId:h.dataset.lineId,pointIndex:Number(h.dataset.linePoint),angle:Math.atan2(p.y-b.y-b.height/2,p.x-b.x-b.width/2)};
  if(drag.type==='line'){const c=connectors.getConnector(doc,drag.lineId),end=drag.pointIndex===0?'start':drag.pointIndex===c.points.length-1?'end':null;if(end)Object.assign(drag,{type:'reconnect',end,sourceId:c[end==='start'?'endNodeId':'startNodeId'],current:p,target:null});}
  canvas.setPointerCapture(event.pointerId);renderConnectionPorts();event.preventDefault();return;}
 const node=event.target.closest('[data-object-id]'),id=effectiveId(node,event),o=byId(id);
 if(connectMode&&$('connector-route').value==='straight'){
  if(o&&!canConnect(o)){tell('Start on empty canvas or an editable shape.');event.preventDefault();return;}
  const startPort=o?connectors.getPorts(doc,o.id).reduce((a,b)=>Math.hypot(a.x-p.x,a.y-p.y)<=Math.hypot(b.x-p.x,b.y-p.y)?a:b).name:null;
  drag={type:'connect',allowFree:true,pointerId:event.pointerId,sourceId:o?.id??null,startPort,start:p,current:p,base:snapshot(),target:null};
  canvas.setPointerCapture(event.pointerId);viewport.focus({preventScroll:true});renderConnectionPorts();event.preventDefault();return;
 }
 if(o&&connectMode){activateConnector(o);event.preventDefault();return;}
 const labelNode=event.target.closest('[data-connector-label]');
 if(o?.kind==='line'&&labelNode&&!event.shiftKey&&!event.metaKey&&!event.ctrlKey){
  setSelection([id]);labelNode.focus({preventScroll:true});const label=visibleConnectorLabels(o).find(item=>String(item.id)===labelNode.dataset.connectorLabel);
  if(label&&label.id!=null&&!readOnly(o)&&!isObjectLocked(doc,label.raw)){const base=snapshot();drag={type:'label',pointerId:event.pointerId,start:p,base,revision:base,selection:ids(),lineId:o.id,labelId:label.id,origin:connectorLabelLocation(o.connector,label)};}
  event.preventDefault();return;
 }
 if(o){if(event.shiftKey||event.metaKey||event.ctrlKey){setSelection([id],{toggle:true});return;}if(!selectedIds.has(id))setSelection([id]);node.focus({preventScroll:true});if(!readOnly(o)&&editable().length===selected().length)drag={type:'move',pointerId:event.pointerId,start:p,base:snapshot(),bounds:selectionBounds(),selection:ids()};}
 else{const add=event.shiftKey||event.metaKey||event.ctrlKey;if(!add)setSelection([]);drag={type:'marquee',pointerId:event.pointerId,start:p,current:p,selection:ids(),add};viewport.focus({preventScroll:true});}
 // Retain the clicked target until a real drag begins so native dblclick works.
 if(drag&&drag.type!=='move')canvas.setPointerCapture(event.pointerId);event.preventDefault();
}
function drawGuides(bounds,dx,dy){const host=$('drawing-guides');host.replaceChildren();if(doc.stage.drawingGuidesOn===false)return{dx,dy};const tolerance=5/zoom,candidates=objects.filter(o=>!selectedIds.has(String(o.id))&&o.groupId==null&&o.kind!=='line');let gx=null,gy=null;
 for(const other of candidates){const b=objectBounds(other);for(const a of [bounds.x+dx,bounds.x+dx+bounds.width/2,bounds.x+dx+bounds.width])for(const target of [b.x,b.x+b.width/2,b.x+b.width])if(Math.abs(a-target)<tolerance&&gx==null){dx+=target-a;gx=target;}for(const a of [bounds.y+dy,bounds.y+dy+bounds.height/2,bounds.y+dy+bounds.height])for(const target of [b.y,b.y+b.height/2,b.y+b.height])if(Math.abs(a-target)<tolerance&&gy==null){dy+=target-a;gy=target;}}
 if(gx!=null)host.append(svg('line',{x1:gx,y1:view.y,x2:gx,y2:view.y+view.height,stroke:'#d55cc7','stroke-width':1/zoom}));if(gy!=null)host.append(svg('line',{x1:view.x,y1:gy,x2:view.x+view.width,y2:gy,stroke:'#d55cc7','stroke-width':1/zoom}));return{dx,dy};}
function moveDrag(event){const p=point(event);lastPointer=p;$('cursor-position').textContent=`${Math.round(p.x)}, ${Math.round(p.y)}`;if(!drag){const port=event.target.closest('[data-connect-port]'),id=port?.dataset.connectId??effectiveId(event.target.closest('[data-object-id]'),event),next=canConnect(byId(id))?String(id):nearConnectionHandle(hoveredConnectionId,p)?hoveredConnectionId:null;if(next!==hoveredConnectionId){hoveredConnectionId=next;renderConnectionPorts();}return;}
 if(drag.pointerId!=null&&event.pointerId!==drag.pointerId)return;
 if(connectionGesture()){drag.current=p;drag.moved ||= Math.hypot(p.x-drag.start.x,p.y-drag.start.y)*zoom>=3;drag.target=connectionTarget(p,drag.sourceId,drag.type==='reconnect'||drag.allowFree?event:null);renderConnectionPorts();return;}
 if(drag.type==='pan'){view.x=drag.view.x-(event.clientX-drag.clientX)/zoom;view.y=drag.view.y-(event.clientY-drag.clientY)/zoom;updateView();return;}
 if(drag.type==='marquee'){drag.current=p;const x=Math.min(p.x,drag.start.x),y=Math.min(p.y,drag.start.y),w=Math.abs(p.x-drag.start.x),h=Math.abs(p.y-drag.start.y);const found=objects.filter(o=>o.groupId==null).filter(o=>{const b=objectBounds(o);return b.x>=x&&b.y>=y&&b.x+b.width<=x+w&&b.y+b.height<=y+h;}).map(o=>String(o.id));selectedIds=new Set([...drag.selection,...found]);renderSelection();$('selection-overlay').append(svg('rect',{x,y,width:w,height:h,class:'marquee'}));return;}
 if(drag.type==='label'&&snapshot()!==drag.revision){const pointerId=drag.pointerId;drag=null;releasePointer(pointerId);tell('The diagram changed. Drag the label again.');render();return;}
 if(!drag.moved&&Math.hypot(p.x-drag.start.x,p.y-drag.start.y)*zoom<2)return;
 if(['move','label'].includes(drag.type)&&!canvas.hasPointerCapture(event.pointerId))canvas.setPointerCapture(event.pointerId);
 drag.moved=true;
 try{drag.failure=null;doc=JSON.parse(drag.base).doc;selectedIds=new Set(drag.selection);const dx=p.x-drag.start.x,dy=p.y-drag.start.y;
 if(drag.type==='label'){let delta={dx,dy};if(event.shiftKey){if(Math.abs(dx)>Math.abs(dy))delta.dy=0;else delta.dx=0;}moveConnectorLabel(doc,drag.lineId,drag.labelId,[drag.origin[0]+delta.dx,drag.origin[1]+delta.dy]);}
 if(drag.type==='move'){let delta={dx:snapped(drag.bounds.x+dx)-drag.bounds.x,dy:snapped(drag.bounds.y+dy)-drag.bounds.y};if(event.shiftKey){if(Math.abs(dx)>Math.abs(dy))delta.dy=0;else delta.dx=0;}delta=drawGuides(drag.bounds,delta.dx,delta.dy);operations.moveObjects(doc,ids(),delta.dx,delta.dy);}
 if(drag.type==='resize'){if(drag.frame){const preserveAspect=event.shiftKey||$('shape-aspect').checked,b=resizeFrame(drag.frame,drag.handle,{x:dx,y:dy},{preserveAspect,snap:snapped});operations.resizeObject(doc,drag.selection[0],b,{preserveAspect});}else{const b={...drag.bounds},h=drag.handle;if(h.includes('e'))b.width=Math.max(1,snapped(b.x+b.width+dx)-b.x);if(h.includes('s'))b.height=Math.max(1,snapped(b.y+b.height+dy)-b.y);if(h.includes('w')){b.x=Math.min(b.x+b.width-1,snapped(b.x+dx));b.width=drag.bounds.x+drag.bounds.width-b.x;}if(h.includes('n')){b.y=Math.min(b.y+b.height-1,snapped(b.y+dy));b.height=drag.bounds.y+drag.bounds.height-b.y;}operations.resizeObjects(doc,ids(),b,{preserveAspect:event.shiftKey||$('shape-aspect').checked||selected().some(o=>Math.abs(o.rotation%180)>.00001)});}}
 if(drag.type==='rotate'){const b=drag.bounds,a=Math.atan2(p.y-b.y-b.height/2,p.x-b.x-b.width/2);let angle=(a-drag.angle)*180/Math.PI;if(event.shiftKey)angle=Math.round(angle/15)*15;operations.rotateObjects(doc,ids(),angle);}
 if(drag.type==='line'){const c=connectors.getConnector(doc,drag.lineId),end=drag.pointIndex===0?'start':drag.pointIndex===c.points.length-1?'end':null;if(end)connectors.detachConnectorEndpoint(doc,drag.lineId,end);connectors.moveConnectorPoint(doc,drag.lineId,drag.pointIndex,snapped(p.x),snapped(p.y));}
 if(drag.type!=='label')connectors.updateAttachedConnectors(doc,ids());else drag.revision=snapshot();render();
 }catch(e){doc=JSON.parse(drag.base).doc;if(drag.type==='label')drag.revision=snapshot();render();drag.failure=e;}
}
function finishDrag(event){if(!drag||drag.pointerId!=null&&event.pointerId!==drag.pointerId)return;const active=drag;drag=null;
 if(active.type==='pan'){releasePointer(active.pointerId);syncPanCursor();renderSelection();return;}
 if(active.type==='connect'){releasePointer(active.pointerId);const moved=active.moved||Math.hypot(point(event).x-active.start.x,point(event).y-active.start.y)*zoom>=3;if(snapshot()!==active.base){connectTool(false);tell('The diagram changed. Start the connection again.');return;}if(!moved){if(active.sourceId!=null)activateConnector(byId(active.sourceId),active.startPort);renderConnectionPorts();return;}const target=connectionTarget(point(event),active.sourceId,active.allowFree?event:null);if(active.allowFree){const p=point(event),a=active.sourceId!=null?connectors.portPosition(doc,active.sourceId,active.startPort):[snapped(active.start.x),snapped(active.start.y)],b=target?[target.x,target.y]:[snapped(p.x),snapped(p.y)];if(Math.hypot(b[0]-a[0],b[1]-a[1])*zoom>=3)commit(()=>[newDrawnLine(active,target,p)]);connectTool(false);}else if(target){commit(()=>[newConnection(active.sourceId,target.id,active.startPort,target.port)]);connectTool(false);}else{connectTool(false);tell('Connection cancelled. Drop on a connection point to attach the line.');}renderConnectionPorts();return;}
 if(active.type==='reconnect'){
  releasePointer(active.pointerId);
  if(snapshot()!==active.base){tell('The diagram changed. Drag the endpoint again.');render();return;}
  if(active.moved){active.current=point(event);active.target=connectionTarget(active.current,active.sourceId,event);commit(()=>{applyReconnection(doc,active);return[active.lineId];});}
  render();return;
 }
 if(active.type==='label'&&snapshot()!==active.revision){releasePointer(active.pointerId);tell('The diagram changed. Drag the label again.');render();return;}
 if(['move','label'].includes(active.type)&&!active.moved){renderConnectionPorts();return;}
 try{
 if(active.base&&snapshot()!==active.base){captureDoc(doc);undoStack.push(active.base);if(undoStack.length>MAX_HISTORY)undoStack.shift();redoStack=[];changed();}if(active.failure)error(active.failure);
 }catch(e){if(active.base)doc=JSON.parse(active.base).doc;error(e);}finally{$('drawing-guides').replaceChildren();render();if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);}}

const styleFields={'shape-fill':'fill','shape-stroke':'stroke','shape-stroke-width':'strokeWidth','shape-opacity':'opacity','shape-dash':'dash','shape-corner':'cornerRadius','shape-shadow':'dropShadow','shape-gradient':'gradient','shape-aspect':'lockAspectRatio','text-font':'fontFamily','text-size':'fontSize','text-color':'textColor','text-background':'textBackground','text-align':'textAlign','text-vertical':'verticalAlign','text-position':'textPosition','shape-text':'text'};
function applyField(e){if(e.disabled){e.dataset.changed='false';return true;}if(e.id==='shape-text'&&(selected().length!==1||selected()[0]?.kind==='group'||e.readOnly)){e.dataset.changed='false';return true;}const current=e.type==='checkbox'?String(e.checked):e.value;if(e.dataset.changed!=='true')return true;if(current===e.dataset.original&&e.dataset.mixed!=='true'){e.dataset.changed='false';e.removeAttribute('aria-invalid');return true;}const id=e.id,list=selected();if(id!=='line-route'&&!drawingTool()&&!list.length||e.dataset.selection!==selectionKey()){e.dataset.changed='false';return true;}
 if(e.type==='number'&&(e.value.trim()===''||!Number.isFinite(Number(e.value)))){e.setAttribute('aria-invalid','true');tell('Enter a valid number.');return false;}
 if(id==='line-route'&&!selectedRouteLine())return applyDrawingDefault(e);
 if(drawingTool())return applyDrawingDefault(e);
 const applied=commit(()=>{if(styleFields[id]){const value=e.type==='checkbox'?e.checked:e.type==='number'?Number(e.value):e.value;operations.setObjectStyles(doc,ids(),{[styleFields[id]]:value});}else if(['text-bold','text-italic','text-underline','text-strike'].includes(id)){for(const object of list){operations.setObjectStyles(doc,[object.id],textTogglePatch(id,e.checked,object.style));}}
 else if(['shape-x','shape-y'].includes(id)){const b=list.length===1?list[0]:selectionBounds();operations.moveObjects(doc,ids(),id==='shape-x'?Number(e.value)-b.x:0,id==='shape-y'?Number(e.value)-b.y:0);}
 else if(['shape-width','shape-height'].includes(id)){const key=id.endsWith('width')?'width':'height';if(list.length===1){operations.resizeObject(doc,list[0].id,{...list[0],[key]:Number(e.value)},{preserveAspect:$('shape-aspect').checked});}else{const b=selectionBounds(),rotated=list.some(o=>Math.abs(o.rotation%180)>.00001),ratio=Number(e.value)/b[key];operations.resizeObjects(doc,ids(),rotated?{...b,width:b.width*ratio,height:b.height*ratio}:{...b,[key]:Number(e.value)},{preserveAspect:$('shape-aspect').checked||rotated});}}
 else if(id==='shape-rotation')operations.rotateObjects(doc,ids(),Number(e.value)-(list[0].rotation||0));
 else if(id==='line-route')connectors.setConnectorOptions(doc,list[0].id,connectorRouteOptions(e.value,list[0].connector.cornerRadius));
 else if(id.startsWith('line-')){const keys={'line-route':'route','line-start-arrow':'startArrow','line-end-arrow':'endArrow','line-corner-radius':'cornerRadius','line-hop':'lineHop'},arrows=['none','triangle','open','diamond','circle','crow','bar'];connectors.setConnectorOptions(doc,list[0].id,{[keys[id]]:['line-route','line-hop'].includes(id)?e.value:id==='line-corner-radius'?Number(e.value):arrows[Number(e.value)]});}
 return true;});if(!applied){e.setAttribute('aria-invalid','true');return false;}e.dataset.original=current;e.dataset.changed='false';delete e.dataset.mixed;if(e.type==='checkbox')e.indeterminate=false;e.removeAttribute('aria-invalid');return true;}
function applyDrawingDefault(input){
 const id=input.id,kind=drawingTool(),value=input.type==='checkbox'?input.checked:input.type==='number'?Number(input.value):input.value;
 try{
  if(styleFields[id]&&id!=='shape-text')drawingDefaults.style(kind,{[styleFields[id]]:value});
  else if(['text-bold','text-italic','text-underline','text-strike'].includes(id))drawingDefaults.style(kind,textTogglePatch(id,value,drawingDefaults.object(kind).style));
  else if(id==='line-route'){drawingDefaults.line(connectorRouteOptions(value));$('connector-route').value=value;syncConnectionTools();}
  else if(['line-start-arrow','line-end-arrow'].includes(id))drawingDefaults.line({[id==='line-start-arrow'?'startArrow':'endArrow']:['none','triangle','open','diamond','circle','crow','bar'][Number(value)]});
  else return true;
  input.dataset.original=input.type==='checkbox'?String(input.checked):input.value;input.dataset.changed='false';input.removeAttribute('aria-invalid');renderSelection();return true;
 }catch(e){input.setAttribute('aria-invalid','true');error(e);return false;}
}
function textTogglePatch(id,checked,style={}){
 if(id==='text-bold')return {fontWeight:checked?'bold':'normal'};
 if(id==='text-italic')return {fontStyle:checked?'italic':'normal'};
 const decoration=new Set((style.textDecoration||'none').split(' ').filter(value=>value!=='none'));
 const value=id==='text-underline'?'underline':'line-through';checked?decoration.add(value):decoration.delete(value);
 return {textDecoration:['underline','line-through'].filter(value=>decoration.has(value)).join(' ')||'none'};
}
const textToolbarFields={'inline-font':'text-font','inline-size':'text-size','inline-color':'text-color','inline-background':'text-background'};
function syncTextToolbar(){
 textAlignment.sync();
 if(inlineId!=null)return;
 for(const [id,source]of Object.entries(textToolbarFields)){
  const input=$(id),field=$(source);input.disabled=field.disabled;
  if(input!==document.activeElement||field.dataset.changed!=='true'){
   if(input.tagName==='SELECT'&&field.value&&![...input.options].some(option=>option.value===field.value)){const option=html('option',{value:field.value},field.value==='__mixed__'?'Mixed':field.value);option.disabled=field.value==='__mixed__';input.append(option);}
   input.value=field.value;input.placeholder=field.dataset.mixed==='true'?'Mixed':'';input.dataset.changed=field.dataset.changed||'false';
  }
  if(field.hasAttribute('aria-invalid'))input.setAttribute('aria-invalid','true');else input.removeAttribute('aria-invalid');syncColourPicker(input);
 }
 $('inline-size').min='6';$('inline-size').max='200';
 for(const button of $('inline-formatting').querySelectorAll('[data-inline-format]')){const field=$('text-'+button.dataset.inlineFormat);button.disabled=field.disabled;button.setAttribute('aria-pressed',field.indeterminate?'mixed':String(field.checked));}
}
function flushFormattingFields(){for(const field of propertyControls('input,select,textarea')){if(applyField(field)===false){syncTextToolbar();const shared=Object.entries(textToolbarFields).find(([,source])=>source===field.id),target=shared?$(shared[0]):field;toolbarOverflow.reveal(shared?$('inline-formatting'):target);target.focus({preventScroll:true});return false;}}return true;}
function cancelFormattingFields(){for(const field of propertyControls('input,select,textarea')){if(field.dataset.changed==='true'){if(field.type==='checkbox'){field.checked=field.dataset.original==='true';field.indeterminate=field.dataset.mixed==='true';}else field.value=field.dataset.original??'';}field.dataset.changed='false';field.removeAttribute('aria-invalid');}if(inlineId==null)syncTextToolbar();}
async function preserveWorkingCopy(){clearTimeout(workingCopyTimer);if(snapshot()!==emptyDocumentState||localSavedState||workingDocumentIds.has(documentId)){workingDocumentIds.add(documentId);await workspace.saveWorkingCopy(JSON.parse(captureDoc(doc)),{id:documentId,name:filename});}}
async function replaceDocument(candidate,name='Untitled diagram',id=null,request=null,{preserveCurrent=true}={}){if(drag?.type==='label')cancelDrag();const token=request??++openRequest;let previous=null,assigned=false;try{const valid=parseDocument(captureDoc(candidate));serializeGluffy(valid);const revision=snapshot();if(preserveCurrent)await preserveWorkingCopy();if(token!==openRequest)return false;if(snapshot()!==revision)throw new Error('The diagram changed while the file was opening. Open the file again when ready.');previous={doc,filename,documentId,selectedIds,editingGroup,undoStack,redoStack,savedState,localSavedState,downloadedState,view:{...view},zoom,connectMode,connectSource};doc=valid;assigned=true;filename=name.replace(/\.(gluffy|gliffy|gon|gxml|json|drawio|xml|vdx|vsdx)$/i,'');documentId=id||crypto.randomUUID();selectedIds=new Set();editingGroup=null;undoStack=[];redoStack=[];savedState=snapshot();localSavedState='';downloadedState='';connectTool(false);render();syncConnectionTools();fit();changed();return true;}catch(e){if(assigned&&previous){clearTimeout(workingCopyTimer);({doc,filename,documentId,selectedIds,editingGroup,undoStack,redoStack,savedState,localSavedState,downloadedState,view,zoom,connectMode,connectSource}=previous);try{render();syncConnectionTools();updateView();changed();}catch{ /* retain the previous native document even if rendering is unavailable */ }}error(e);return false;}}

function download(blob,name){const url=URL.createObjectURL(blob),a=html('a',{href:url,download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
function cleanName(){return filename.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,140)||'diagram';}
function saveNative(){if(!flushFormattingFields())return;if(inlineId!=null&&finishText()===false)return;if(drag?.type==='label')cancelDrag();try{library.syncLibraryResources?.(doc);const content=serializeGluffy(doc);download(new Blob([content],{type:GLUFFY_MIME_TYPE}),cleanName()+'.gluffy');savedState=snapshot();downloadedState=savedState;changed();tell(['Gluffy file download requested. Check your browser downloads.',...nativeFileWarnings(content)].join(' '));}catch(e){error(e);}}
async function saveLocal(){
 if(restoringLibraryRevision){tell('Wait for this revision to finish restoring.');return;}
 if(!flushFormattingFields())return;
 if(inlineId!=null&&finishText()===false)return;
 if(drag?.type==='label')cancelDrag();
 clearTimeout(workingCopyTimer);let requestedState;
 try{
  library.syncLibraryResources?.(doc);
  const state=snapshot(),id=documentId,name=filename,candidate=parseDocument(captureDoc(doc));requestedState=state;$('save-status').textContent='Saving revision…';
  await workspace.saveDocument(candidate,{id,name});
  if(documentId===id){localSavedState=state;savedState=state;changed();}
  tell(workspace.workspacePersistent===false?'Revision kept for this session only. Download a copy to keep it.':'Revision saved in this browser.');
  if($('documents-dialog').open)showDocuments();
 }catch(e){if(requestedState===snapshot())$('save-status').textContent='Revision not saved. Download a copy.';error(e);}
}
async function openFile(file){if(!file)return;const request=++openRequest;try{const result=await formats.importDiagram(file);if(request!==openRequest)return;captureDoc(result.doc);if(result.pages?.length>1){importingPages=result.pages;const host=$('import-page-list');host.replaceChildren();for(const page of result.pages){const b=html('button',{class:'button full'},page.name);b.onclick=async()=>{if(await replaceDocument(page.doc,page.name))$('pages-dialog').close();};host.append(b);}$('pages-dialog').showModal();}else if(await replaceDocument(result.doc,file.name,null,request)){if(result.format!=='gluffy')tell('Imported '+file.name+'. Save a .gluffy copy to keep editing in Gluffy.');}if(result.warnings?.length)tell(result.warnings.join(' '));}catch(e){error(e);}finally{$('file-input').value='';$('import-input').value='';}}
async function insertImages(files){for(const file of files){try{const base=snapshot(),candidate=parseDocument(captureDoc(doc)),id=await library.importImageFile(candidate,file,{x:snapped(lastPointer.x),y:snapped(lastPointer.y)});captureDoc(candidate);if(snapshot()!==base)throw new Error('The diagram changed while this image was loading. Insert the image again to keep your latest edits.');doc=candidate;selectedIds=new Set([String(id)]);undoStack.push(base);redoStack=[];render();changed();}catch(e){error(e);}}$('image-input').value='';}

function selectionExportObjects(){
 return objects.filter(o=>{
  let current=o,depth=0;
  while(current&&depth++<100){if(selectedIds.has(String(current.id)))return true;current=current.parentId!=null?byId(current.parentId):null;}
  return false;
 });
}
function exportBounds(area){const pad=Math.max(24,...objects.map(o=>finite(o.style?.strokeWidth,2,0,1000)*(o.kind==='line'?8:.6)));if(area==='page')return{x:0,y:0,width:doc.stage.width||1600,height:doc.stage.height||1000};if(area==='viewport')return{...view};if(area==='selection'){if(!selectedIds.size)throw new Error('Select objects before exporting a selection.');const b=renderedBounds(selectionExportObjects());return{x:b.x-pad,y:b.y-pad,width:b.width+pad*2,height:b.height+pad*2};}const b=renderedBounds();return{x:b.x-pad,y:b.y-pad,width:b.width+pad*2,height:b.height+pad*2};}
function makeSVG(area='diagram',background='#fff',scale=1){const b=exportBounds(area),out=svg('svg',{xmlns:SVG,width:Math.ceil(b.width*scale),height:Math.ceil(b.height*scale),viewBox:`${b.x} ${b.y} ${b.width} ${b.height}`});for(const notice of library.getAssetNotices?.(doc)||[]){const desc=svg('desc');desc.textContent=`${notice.name} ${notice.version||''} · ${notice.source||''}\n${notice.license||''}`;out.append(desc);}out.append($('canvas-defs').cloneNode(true));if(background&&background!=='none')out.append(svg('rect',{x:b.x,y:b.y,width:b.width,height:b.height,fill:safeColor(background,'#fff')}));const layer=$('diagram-objects').cloneNode(true);if(area==='selection'){const included=new Set(selectionExportObjects().map(o=>String(o.id)));for(const child of [...layer.children])if(!included.has(child.dataset.objectId))child.remove();const hops=projectedLineHops(objects.filter(o=>included.has(String(o.id))));for(const child of layer.children){const o=byId(child.dataset.objectId),line=child.querySelector('[data-connector-visible]');if(line&&o.connector)line.setAttribute('d',hops.get(String(o.id))||connectors.connectorPath(o.connector));child.querySelector('[data-connector-hop-hit]')?.remove();}}for(const hit of layer.querySelectorAll('[data-connector-hop-hit]'))hit.remove();for(const e of [layer,...layer.querySelectorAll('*')]){for(const attr of [...e.attributes])if(attr.name.startsWith('data-')||['role','tabindex','aria-label','aria-pressed','id'].includes(attr.name))e.removeAttribute(attr.name);}out.append(layer);return out;}
function renderPrintBreaks(){const host=$('page-breaks');host.replaceChildren();const config=readPrintSettings(doc);if(!config.showBreaks)return;try{appendPageBreaks(host,printLayout(exportBounds(config.area),config));}catch{/* Oversized layouts remain editable; Print setup explains the limit. */}}
function printDiagram(){printUI.show();}
async function restoreLocalRevision(id,revisionId){
 if(restoringLibraryRevision)return;
 restoringLibraryRevision=true;
 const restoreButtons=[...document.querySelectorAll('#document-list .document-revision button')];for(const button of restoreButtons)button.disabled=true;
 try{
 if(!flushFormattingFields()||(inlineId!=null&&finishText()===false))return;
 if(drag?.type==='label')cancelDrag();
 const state=snapshot(),wasCurrent=documentId===id,restoreRequest=++openRequest;let newerEdits=false;
 if(wasCurrent)await preserveWorkingCopy();
 const record=await workspace.restoreRevision(id,revisionId);
 if(wasCurrent&&documentId===id){localSavedState=JSON.stringify({doc:record.doc,filename:record.name,documentId:id});savedState=localSavedState;}
 if(wasCurrent&&documentId===id&&snapshot()===state&&restoreRequest===openRequest){
  if(await replaceDocument(record.doc,record.name,id,restoreRequest,{preserveCurrent:false})){
   localSavedState=snapshot();savedState=localSavedState;changed();
  }
 }else if(wasCurrent&&documentId===id&&snapshot()!==state){
  newerEdits=true;changed();
 }
 if($('documents-dialog').open&&restoreRequest===openRequest)await showDocuments({preserveCurrent:false});
 tell(newerEdits?'Revision restored in the library. Your newer canvas edits are still a working copy.':'Revision restored. The previous saved version and working changes remain in Revisions.');
 }finally{restoringLibraryRevision=false;for(const button of restoreButtons)button.disabled=false;}
}
async function deleteLocalDocument(item){
 // Invalidate pending opens before the storage write, and stop the active autosave.
 ++openRequest;
 if(documentId===item.id)clearTimeout(workingCopyTimer);
 try{await workspace.deleteDocument(item.id);}catch(e){if(documentId===item.id)changed();throw e;}
 workingDocumentIds.delete(item.id);expandedDocuments.delete(item.id);
 if(documentId===item.id){
  doc=createDocument();filename='Untitled diagram';documentId=crypto.randomUUID();
  selectedIds=new Set();editingGroup=null;undoStack=[];redoStack=[];localSavedState='';downloadedState='';
  emptyDocumentState=snapshot();savedState=emptyDocumentState;
  connectTool(false);render();syncConnectionTools();fit();changed();
 }else changed();
}
async function showDocuments({preserveCurrent=true}={}){
 const request=++documentListRequest,dialog=$('documents-dialog'),host=$('document-list');
 $('documents-heading').textContent='Local documents';if(workspace.workspacePersistent===false)$('document-storage-note').textContent='Browser storage is unavailable. Changes and revisions are kept only for this session. Download a copy to keep your work.';if(!dialog.open)dialog.showModal();host.replaceChildren();
 const current=()=>request===documentListRequest&&dialog.open;
 const button=(parent,label,action,attrs={})=>{
  const element=html('button',{class:'button compact',...attrs},label);parent.append(element);
  element.onclick=async()=>{if(element.disabled)return;element.disabled=true;try{await action();}catch(e){error(e);}finally{element.disabled=false;}};
  return element;
 };
 const controls=html('div',{class:'dialog-toolbar library-backups'});host.append(controls);
 button(controls,'Backup all',async()=>{const backup=await workspace.exportWorkspace();download(new Blob([backup],{type:'application/json'}),'gluffy-workspace-backup.json');tell('Workspace backup download requested.'+(JSON.parse(backup).sourceReferencesPreserved?' Original text or imported metadata contains source-format references and is preserved unchanged.':''));});
 button(controls,'Import backup',async()=>{
  const input=html('input',{type:'file',accept:'.json'});
  input.onchange=async()=>{const file=input.files?.[0];if(!file)return;try{await workspace.importWorkspace(await file.text());if(current())await showDocuments();tell('Backup imported as new local documents.');}catch(e){error(e);}};input.click();
 });
 const loading=html('p',{class:'field-hint',role:'status'},'Loading local documents…');host.append(loading);
 try{
  if(preserveCurrent)try{await preserveWorkingCopy();}catch(e){if(current())host.append(html('p',{class:'dialog-message',role:'alert'},`Current changes are not saved. Download a copy before deleting. ${e.message}`));}
  if(!current())return;const items=await workspace.listDocuments();if(!current())return;loading.remove();
  const query=$('document-search').value.trim().toLowerCase(),visible=items.filter(item=>!query||item.name.toLowerCase().includes(query));
  for(const item of visible){
   const row=html('div',{class:'document-row','data-document-id':item.id}),header=html('div',{class:'document-row-header'}),description=html('div',{class:'document-info'});
   const status=item.hasWorkingChanges?(item.hasSavedVersion?'Working copy · changes since last saved revision':'Working copy · no saved revisions'):(workspace.workspacePersistent===false?'Revision kept for this session':'Revision saved in this browser');
   description.append(html('strong',{},item.name||'Untitled diagram'),html('small',{},new Date(item.updatedAt).toLocaleString()),html('small',{class:'document-state'},status));
   if(item.previousTrash)description.append(html('small',{class:'document-recovered'},'Previously removed · retained locally'));
   header.append(description);row.append(header);host.append(row);
   button(header,'Open',async()=>{
    // Capture pending edits before reading so reopening this row cannot load a stale working copy.
    const openingRequest=++openRequest,openingState=snapshot();await preserveWorkingCopy();const record=await workspace.loadDocument(item.id);if(!current()||openingRequest!==openRequest)return;if(snapshot()!==openingState)throw new Error('The diagram changed while opening. Open this document again when ready.');
    if(await replaceDocument(record.doc,record.name,item.id,openingRequest)){
     dialog.close();if(record.hasSavedVersion&&!record.hasWorkingChanges){localSavedState=snapshot();savedState=localSavedState;changed();}
    }
   });
   const deleteButton=button(header,'Delete',async()=>{
    if(!current())return;
    if(await documentDeletion.show(item)){if(dialog.open)await showDocuments({preserveCurrent:false});tell('Local document deleted, including its working copy and saved revisions.');}
    else if(current()&&deleteButton.isConnected){deleteButton.disabled=false;deleteButton.focus({preventScroll:true});}
   },{class:'button compact danger','aria-label':`Delete ${item.name||'Untitled diagram'}`});
   const details=html('details',{class:'document-details'}),summary=html('summary',{},`Details · ${item.revisionCount} revision${item.revisionCount===1?'':'s'}`),body=html('div',{class:'document-details-body'});
   details.append(summary,body);row.append(details);
   const actions=html('div',{class:'document-detail-actions'});body.append(actions);
   button(actions,'Rename',async()=>{const name=prompt('Document name',item.name);if(name==null)return;const state=snapshot(),wasSaved=state===localSavedState;const saved=await workspace.renameDocument(item.id,name);if(documentId===item.id&&snapshot()===state){filename=saved.name;if(wasSaved){localSavedState=snapshot();savedState=localSavedState;}render();changed();}if(current())await showDocuments();});
   button(actions,'Duplicate',async()=>{if(documentId===item.id)await preserveWorkingCopy();await workspace.duplicateDocument(item.id,(item.name||'Diagram')+' copy');if(current())await showDocuments();});
   body.append(html('h3',{},'Revisions'),html('p',{class:'field-hint'},'Save revision creates a revision when the document changes. Restoring keeps the versions it replaces.'));
   const revisionsHost=html('div',{class:'document-revisions'});body.append(revisionsHost);
   let loaded=false;
   const loadRevisions=async()=>{
    if(loaded)return;loaded=true;revisionsHost.replaceChildren(html('p',{class:'field-hint'},'Loading revisions…'));
    try{
     const revisions=await workspace.listRevisions(item.id);if(!current()||!row.isConnected)return;revisionsHost.replaceChildren();
     if(!revisions.length)revisionsHost.append(html('p',{class:'field-hint'},'No saved revisions yet. Open this document and choose Save revision.'));
     for(const [index,revision]of revisions.entries()){
      const entry=html('div',{class:'document-revision','data-revision-id':revision.id}),info=html('div',{class:'document-info'});
      const label=revision.kind==='recovery'?'Recovered working copy':revision.kind==='restore'?'Restored revision':`Revision ${revisions.length-index}`;
      info.append(html('strong',{},label+(revision.isCurrent?' · Current saved version':'')),html('small',{},new Date(revision.createdAt).toLocaleString()));entry.append(info);
      if(!revision.isCurrent||item.hasWorkingChanges)button(entry,'Restore',()=>restoreLocalRevision(item.id,revision.id),{'aria-label':`Restore ${label.toLowerCase()} of ${item.name}`});
      revisionsHost.append(entry);
     }
    }catch(e){loaded=false;revisionsHost.replaceChildren(html('p',{class:'field-hint'},e.message));button(revisionsHost,'Retry',loadRevisions);}
   };
   details.ontoggle=()=>{if(details.open){expandedDocuments.add(item.id);loadRevisions();}else expandedDocuments.delete(item.id);};
   if(expandedDocuments.has(item.id)){details.open=true;loadRevisions();}
  }
  if(!visible.length)host.append(html('p',{class:'field-hint'},items.length?'No documents match your search.':'No local documents yet. Save a document to get started.'));
 }catch(e){if(!current())return;loading.remove();host.append(html('p',{class:'field-hint'},e.message));button(host,'Retry',showDocuments);}
}
async function copySelection(cut=false){if(!ids().length)return;try{clipboard=operations.serializeClipboard(doc,ids());navigator.clipboard?.writeText(clipboard).catch(()=>{});const warning=JSON.parse(clipboard).sourceReferencesPreserved?' Original text or imported metadata contains source-format references and is preserved unchanged.':'';if(cut){const result=commit(()=>{operations.deleteObjects(doc,ids());return[];});if(result instanceof Array)tell('Selection cut.'+warning);}else tell('Selection copied.'+warning);}catch(e){error(e);}}
async function pasteSelection(atPointer=false){try{let payload=clipboard;if(!payload&&navigator.clipboard?.readText){const text=await navigator.clipboard.readText();if(text)payload=text;}if(!payload){tell('Copy an object in Gluffy first.');return;}commit(()=>operations.pasteObjects(doc,payload,atPointer?{x:lastPointer.x,y:lastPointer.y}:{offset:24}));}catch(e){error(e);}}
const themes={
 'sea-glass':{fill:'#e3f1ee',stroke:'#2e6b5a',textColor:'#1d473d',fontFamily:'Arial',fontSize:16},
 blueprint:{fill:'#e3edf9',stroke:'#315b87',textColor:'#203d5e',fontFamily:'Helvetica',fontSize:16},
 warm:{fill:'#fff1d6',stroke:'#956529',textColor:'#62451f',fontFamily:'Georgia',fontSize:16},
 monochrome:{fill:'#ffffff',stroke:'#39434d',textColor:'#202830',fontFamily:'Arial',fontSize:16}
};
function applyTheme(scope){const theme=themes[$('theme-preset').value];if(!theme)return;const target=[],wanted=scope==='selection'?new Set(ids()):null;
 function visit(values,chosen=false){for(const value of values){const kind=objectKind(value);if(isObjectLocked(doc,value)||kind==='unsupported')continue;const included=scope==='all'||chosen||wanted.has(String(value.id));if(kind==='group'){visit(value.children||[],included);continue;}if(included&&kind!=='image'&&value.graphic?.type!=='Image')target.push({id:value.id,kind});}}
 visit(doc.stage.objects);if(!target.length){tell(scope==='selection'?'Select editable shapes, connectors or text to apply a theme.':'There are no editable shapes, connectors or text to theme.');return;}
 const grouped=new Map();for(const item of target){const fill=item.kind==='line'||item.kind==='text'?'none':theme.fill,key=fill==='none'?'unfilled':'filled';if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(item.id);}
 const result=commit(()=>{for(const [key,values]of grouped)operations.setObjectStyles(doc,values,{...theme,fill:key==='unfilled'?'none':theme.fill,strokeWidth:2,opacity:1,dash:'solid',dropShadow:false,gradient:false,fontWeight:'normal',fontStyle:'normal'});return true;});if(result)tell(`Theme applied to ${target.length} editable object${target.length===1?'':'s'}.`);}
function moveSelectionToActiveLayer(){const active=operations.listLayers(doc).find(l=>l.active);if(!active){tell('Create and activate a layer first.');return;}if(!selectedIds.size){tell('Select objects to move to the active layer.');return;}commit(()=>operations.moveToLayer(doc,ids(),active.guid??active.id));}
function commands(name){if(!flushFormattingFields())return;formattingToolbar.closeAll({restoreFocus:true});if(inlineId!=null&&finishText()===false)return;if(drag?.type==='label')cancelDrag();closeContext(true);menubar.closeAll();try{
 if(name.startsWith('insert-')){connectTool(false);addLibraryShape(name.slice(7));return;}
 if(name.startsWith('match-'))return commit(()=>matchObjectSizes(doc,ids(),name.slice(6)));
 if(name==='fit-text')return commit(()=>fitObjectsToText(doc,ids(),{measureText:(text,style)=>{textMeasure.font=`${style.italic?'italic ':''}${style.bold?'bold ':''}${style.fontSize}px ${safeFont(style.fontFamily)}`;return textMeasure.measureText(text).width;}}));
 if(name==='swap-line-ends')return commit(()=>swapConnectorEnds(doc,ids()));
 if(name.startsWith('align-'))return commit(()=>operations.alignObjects(doc,ids(),name.slice(6)));
 if(name.startsWith('distribute-'))return commit(()=>operations.distributeObjects(doc,ids(),name.slice(11)));
 if(['front','back','forward','backward'].includes(name))return commit(()=>operations.orderObjects(doc,ids(),name));
 switch(name){case'mindmap-child':extendMindmap('child');break;case'mindmap-sibling':extendMindmap('sibling');break;case'theme-selection':applyTheme('selection');break;case'theme-all':applyTheme('all');break;case'move-active-layer':moveSelectionToActiveLayer();break;case'new':return replaceDocument(createDocument()).then(opened=>{if(opened){emptyDocumentState=snapshot();changed();$('documents-dialog').close();}return opened;});case'templates':$('templates-dialog').showModal();break;case'open':$('file-input').click();break;case'import':$('import-input').click();break;case'save':saveNative();break;case'save-local':saveLocal();break;case'documents':showDocuments();break;case'image':$('image-input').click();break;case'export':exportUI.show();break;case'print':printDiagram();break;case'page':showPanel('page');break;case'layers':showPanel('layers');break;case'help':$('compatibility-dialog').showModal();break;case'undo':history('undo');break;case'redo':history('redo');break;case'copy':copySelection();break;case'cut':copySelection(true);break;case'paste':pasteSelection();break;case'duplicate':commit(()=>operations.duplicateObjects(doc,ids()));break;case'delete':commit(()=>{operations.deleteObjects(doc,ids());return[];});break;case'select-all':setSelection(objects.filter(o=>o.groupId==null&&o.parentId==null).map(o=>o.id));break;case'group':commit(()=>[operations.groupObjects(doc,ids())]);break;case'ungroup':commit(()=>operations.ungroupObjects(doc,ids()));break;case'lock':commit(()=>operations.setObjectStyles(doc,ids(),{lockShape:true}));break;case'unlock':commit(()=>operations.setObjectStyles(doc,ids(),{lockShape:false}));break;case'unlock-all':{const layer=operations.listLayers(doc).find(l=>l.active);const target=objects.filter(o=>o.raw?.layerId===layer?.guid&&o.raw.lockShape).map(o=>o.id);commit(()=>operations.setObjectStyles(doc,target,{lockShape:false}));break;}
 case'copy-style':if(selected()[0]){styleClipboard={...selected()[0].style};syncSelectionToolbar();tell('Style copied. Choose Style → Paste style on another selection.');}break;case'paste-style':if(styleClipboard){const{link,note,lockShape,lockAspectRatio,...style}=styleClipboard;commit(()=>operations.setObjectStyles(doc,ids(),style));}break;
 case'open-link':{const object=selectedIds.size===1?selected()[0]:null,link=objectLink(object);if(!link)throw new Error('Select an object with a safe imported web link.');const url=new URL(link);if(!['https:','http:'].includes(url.protocol))throw new Error('Only HTTP and HTTPS links can be opened.');window.open(url.href,'_blank','noopener,noreferrer');break;}
 case'find':{const term=prompt('Find label text');if(term){const found=objects.filter(o=>(o.kind==='line'?visibleConnectorLabels(o).map(label=>label.text).join('\n'):o.text||'').toLowerCase().includes(term.toLowerCase()));if(found.length){setSelection(found.map(o=>o.groupId??o.id));fit(found);tell(`${found.length} matching objects.`);}else tell('No matching text.');}break;}
 case'grid':commit(()=>operations.setPageProperties(doc,{gridOn:doc.stage.gridOn===false}));break;case'snap':commit(()=>operations.setPageProperties(doc,{snapToGrid:!doc.stage.snapToGrid}));break;case'guides':commit(()=>operations.setPageProperties(doc,{drawingGuidesOn:doc.stage.drawingGuidesOn===false}));break;case'zoom-in':setZoom(zoom*1.2);break;case'zoom-out':setZoom(zoom/1.2);break;case'fit':fit();break;case'actual-size':setZoom(1);break;case'edit-text':if(selected()[0])beginText(selected()[0].id);break;case'add-line-label':if(selected()[0]?.kind==='line')beginText(selected()[0].id,{create:true});break;
 case'add-point':if(context?.object?.kind==='line'){const c=context.object.connector,p=context.point;let nearest=0,distance=Infinity;for(let i=0;i<c.points.length-1;i++){const a=c.points[i],b=c.points[i+1],dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p.x-a[0])*dx+(p.y-a[1])*dy)/(dx*dx+dy*dy||1))),d=Math.hypot(p.x-a[0]-t*dx,p.y-a[1]-t*dy);if(d<distance){distance=d;nearest=i;}}commit(()=>connectors.addConnectorPoint(doc,c.id,nearest+1,p.x,p.y));}break;
 case'auto-route':if(selected()[0]?.kind==='line')commit(()=>connectors.setConnectorOptions(doc,selected()[0].id,{route:'orthogonal',manual:false}));break;
 case'remove-point':if(context?.object?.kind==='line'){const c=context.object.connector,p=context.point;let index=1;for(let i=1;i<c.points.length-1;i++)if(Math.hypot(c.points[i][0]-p.x,c.points[i][1]-p.y)<Math.hypot(c.points[index][0]-p.x,c.points[index][1]-p.y))index=i;commit(()=>connectors.removeConnectorPoint(doc,c.id,index));}break;case'detach-start':case'detach-end':if(selected()[0])commit(()=>connectors.detachConnectorEndpoint(doc,selected()[0].id,name==='detach-start'?'start':'end'));break;
 case'chart-edit':{const o=selected()[0],data=library.getChartData(o.raw),text=prompt('One label and nonnegative value per line, separated by a tab',data.map(v=>`${v.label}\t${v.value}`).join('\n'));if(text!=null)commit(()=>library.setChartData(doc,o.id,text.split('\n').map(line=>{const parts=line.split('\t');if(parts.length!==2)throw new Error('Separate each chart label and value with a tab.');return{label:parts[0],value:Number(parts[1])};})));break;}case'table-edit':editTable();break;case'swimlane-edit':{const o=selected()[0],titles=prompt('One swimlane title per line',o.raw.gluffy.swimlane.titles.join('\n'));if(titles!=null)commit(()=>library.setSwimlaneTitles(doc,o.id,titles.split('\n')));break;}
 }
 }catch(e){error(e);}}
function closeContext(restoreFocus=true){const menu=$('context-menu');if(menu.hidden)return;menu.hidden=true;if(restoreFocus)context?.focus?.focus({preventScroll:true});}
function showContext(event,keyboard=false){event.preventDefault();const node=event.target.closest('[data-object-id]'),id=effectiveId(node,event);if(id!=null&&!selectedIds.has(id))setSelection([id]);if(id==null&&!keyboard)setSelection([]);const object=selected()[0],menu=$('context-menu'),p=keyboard?lastPointer:point(event);lastPointer=p;context={object,point:p,focus:keyboard?document.activeElement:node||viewport};menu.replaceChildren();const entries=[];
 if(!object)entries.push(['Paste here',()=>pasteSelection(true)],['Select all','select-all'],['Insert image…','image'],['Templates…','templates'],['Page settings','page']);
 else if(readOnly(object))entries.push(...(object.raw?.lockShape?[['Unlock object','unlock']]:[]),['About this object',()=>tell('This object is locked or uses unsupported features. Its original data is preserved unchanged.') ]);
 else{entries.push([object.kind==='line'?'Edit line label':'Edit text','edit-text'],['Cut','cut'],['Copy','copy'],['Duplicate','duplicate'],['Delete','delete']);if(object.kind==='line')entries.push(['Add line label here',()=>beginText(object.id,{create:true,point:p})],['Reroute automatically','auto-route'],['Add bend point','add-point'],...(object.connector.points.length>2?[['Remove nearest bend','remove-point']]:[]),['Detach start','detach-start'],['Detach end','detach-end'],['Move to active layer','move-active-layer']);else entries.push(['Bring to front','front'],['Send to back','back'],...(selectedIds.size>1?[['Group','group'],['Align left','align-left'],['Align centres','align-center'],['Align right','align-right'],['Align top','align-top'],['Align middles','align-middle'],['Align bottom','align-bottom'],['Distribute horizontally','distribute-horizontal'],['Distribute vertically','distribute-vertical']]:[]),...(object.kind==='group'?[['Ungroup','ungroup']]:[]),['Move to active layer','move-active-layer'],...(selectedIds.size===1&&library.getTableCells?.(object.raw)?.length?[['Edit table cells…','table-edit']]:[]),...(selectedIds.size===1&&object.raw?.gluffy?.chart?[['Edit chart data…','chart-edit']]:[]),...(selectedIds.size===1&&object.raw?.gluffy?.swimlane?[['Edit swimlane titles…','swimlane-edit']]:[]),['Copy style','copy-style'],...(styleClipboard?[['Paste style','paste-style']]:[]),['Lock object','lock']);}
 if(object&&selectedIds.size===1&&mindmap.isMindmapNode(object)&&object.parentId==null&&!readOnly(object)){for(const relation of ['child','sibling']){const state=mindmap.mindmapActionState(doc,object.id,relation);entries.push([relation==='child'?'Add child':'Add sibling','mindmap-'+relation,state.reason]);}}
 if(object&&selectedIds.size===1&&objectLink(object))entries.push(['Open link','open-link']);
 for(const[label,action,disabledReason]of entries){const button=html('button',{role:'menuitem',type:'button'},label);if(typeof action==='string')button.dataset.command=action;if(disabledReason){button.disabled=true;button.title=disabledReason;}if(action==='open-link')button.title=objectLink(object);button.onclick=event=>{event.stopPropagation();closeContext(true);typeof action==='function'?action():commands(action);};menu.append(button);}menu.hidden=false;const rect=viewport.getBoundingClientRect(),x=keyboard?rect.x+rect.width/2:event.clientX,y=keyboard?rect.y+rect.height/2:event.clientY;menu.style.left=Math.max(4,Math.min(x,window.innerWidth-menu.offsetWidth-8))+'px';menu.style.top=Math.max(4,Math.min(y,window.innerHeight-menu.offsetHeight-8))+'px';menu.querySelector('button')?.focus();}
function editTable(){const o=selected()[0];if(!o||!library.getTableCells)return;const cells=library.getTableCells(o.raw);if(!cells?.length){tell('Select a table.');return;}const dialog=html('dialog',{class:'large-dialog'}),head=html('header'),title=html('h2',{},'Edit table cells'),close=html('button',{class:'dialog-close','aria-label':'Close'},'×');close.onclick=()=>dialog.close();head.append(title,close);dialog.append(head);const grid=html('div',{class:'table-editor'});for(let rowIndex=0;rowIndex<(o.raw.gluffy.table.rows||3);rowIndex++){const line=html('div',{class:'form-grid'});for(const cell of cells.filter(c=>c.row===rowIndex)){const columnIndex=cell.column;const input=html('input',{value:typeof cell==='object'?cell.text||'':cell,'aria-label':`Row ${rowIndex+1}, column ${columnIndex+1}`});input.onchange=()=>commit(()=>library.setTableCell(doc,o.id,rowIndex,columnIndex,input.value));line.append(input);}grid.append(line);}dialog.append(grid);if(library.resizeTable){const controls=html('div',{class:'form-grid'}),rows=html('input',{type:'number',min:1,max:50,value:o.raw.gluffy.table.rows,'aria-label':'Rows'}),cols=html('input',{type:'number',min:1,max:30,value:o.raw.gluffy.table.columns,'aria-label':'Columns'}),apply=html('button',{class:'button'},'Resize table');apply.onclick=()=>{commit(()=>library.resizeTable(doc,o.id,Number(rows.value),Number(cols.value)));dialog.close();editTable();};controls.append(rows,cols,apply);dialog.append(controls);}dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();}

function drawContainerText(group,o){
 const cells=library.getTableCells?.(o.raw)||[];for(const cell of cells)drawText(group,{...o,raw:null,x:o.x+cell.x,y:o.y+cell.y,width:cell.width,height:cell.height,text:cell.text,style:{...o.style,textPosition:'inside'}});
 for(const label of library.getChartLabels?.(o.raw)||[]){const t=svg('text',{x:o.x+label.x,y:o.y+label.y,'text-anchor':'middle','font-size':12,fill:safeColor(o.style?.textColor,'#243d47'),'font-family':safeFont(o.style?.fontFamily),'pointer-events':'none'});t.textContent=label.text;group.append(t);}
 const lanes=o.raw?.gluffy?.swimlane;if(lanes?.titles?.length){const titles=lanes.titles;for(const [i,title]of titles.entries()){const vertical=lanes.orientation==='vertical',b=vertical?{x:o.x+i*o.width/titles.length,y:o.y,width:o.width/titles.length,height:o.height*.16}:{x:o.x,y:o.y+i*o.height/titles.length,width:o.width*.12,height:o.height/titles.length};drawText(group,{...o,raw:null,...b,text:title,style:{...o.style,textPosition:'inside',fontSize:14}});}}
}
function renderedBounds(list=objects){
 let x=Infinity,y=Infinity,right=-Infinity,bottom=-Infinity;
 const included=new Set(list.map(o=>String(o.id)));
 for(const node of $('diagram-objects').children){
  if(!included.has(node.dataset.objectId))continue;
  try{
   const b=node.getBBox(),o=byId(node.dataset.objectId),angle=(o?.rotation||0)*Math.PI/180,cx=o?o.x+o.width/2:0,cy=o?o.y+o.height/2:0;
   for(const [px,py]of [[b.x,b.y],[b.x+b.width,b.y],[b.x+b.width,b.y+b.height],[b.x,b.y+b.height]]){
    const a=px-cx,c=py-cy,qx=o?.kind!=='line'?cx+a*Math.cos(angle)-c*Math.sin(angle):px,qy=o?.kind!=='line'?cy+a*Math.sin(angle)+c*Math.cos(angle):py;
    x=Math.min(x,qx);y=Math.min(y,qy);right=Math.max(right,qx);bottom=Math.max(bottom,qy);
   }
  }catch{}
 }
 return Number.isFinite(x)?{x,y,width:Math.max(1,right-x),height:Math.max(1,bottom-y)}:boundsOf(list);
}
function showInlineToolbar(){const bar=$('inline-formatting');bar.hidden=false;$('inline-background').disabled=false;$('inline-size').min='1';$('inline-size').max='512';syncColourPicker($('inline-background'));document.querySelector('.actionbar').classList.add('text-editing');}
// The editor is an overlay only for browser text input, not a floating panel.
// Keep its dimensions in document units so imported span sizes scale with zoom.
function positionInlineEditor(){
 if(inlineId==null)return;const o=byId(inlineId);if(!o)return;
 const e=$('inline-editor'),s=o.style||{};let box={x:o.x,y:o.y,width:o.width,height:o.height},rotation=o.rotation,inset=o.kind==='diamond'?o.width*.2:7;
 if(o.kind==='line'){
  const label=visibleConnectorLabels(o).find(label=>String(label.id)===String(inlineLabel?.labelId))||{position:inlineLabel?.position??.5,html:''};
  box=connectorLabelLayout(o,label).box;rotation=0;
 }else{const position=s.textPosition;if(position==='above')box.y-=o.height;else if(position==='below')box.y+=o.height;else if(position==='left')box.x-=o.width;else if(position==='right')box.x+=o.width;}
 const width=Math.max(1,box.width-inset*2),height=Math.max(1,box.height-8);let contentHeight=finite(s.fontSize,16)*1.25;
 try{contentHeight=richtext.layoutRichText(richtext.parseRichText(e.innerHTML),{width,height,fontSize:finite(s.fontSize,16,1,512),measureText:(text,style)=>{textMeasure.font=`${style.italic?'italic ':''}${style.bold?'bold ':''}${style.fontSize}px ${safeFont(style.fontFamily)}`;return textMeasure.measureText(text).width;}}).height;}catch{ /* Formatting validation reports unsupported draft content. */ }
 const vertical=o.kind==='line'?'top':s.verticalAlign||'middle',offset=vertical==='bottom'?height-contentHeight:vertical==='middle'?(height-contentHeight)/2:0;
 const x=box.x+inset,y=box.y+4+offset,origin=rotation?framePoint(o,x-o.x,y-o.y):{x,y},rect=viewport.getBoundingClientRect(),point=new DOMPoint(origin.x,origin.y).matrixTransform(canvas.getScreenCTM());
 e.style.backgroundColor=safeColor($('inline-background').value==='none'?'transparent':$('inline-background').value,'transparent');e.style.left=(point.x-rect.left)+'px';e.style.top=(point.y-rect.top)+'px';e.style.width=width+'px';e.style.minHeight=Math.max(contentHeight,20)+'px';e.style.transformOrigin='0 0';e.style.transform=`scale(${zoom}) rotate(${rotation||0}deg)`;
}
function syncInlineText(){
 for(const group of $('diagram-objects').children){const editing=inlineId!=null&&group.dataset.objectId===String(inlineId);
  for(const label of group.querySelectorAll('[data-editable-label]'))label.style.visibility=editing?'hidden':'';
  for(const label of group.querySelectorAll('[data-connector-label]'))label.style.visibility=editing&&inlineLabel?.labelId!=null&&label.dataset.connectorLabel===String(inlineLabel.labelId)?'hidden':'';
 }
}
canvas.addEventListener('pointerdown',startDrag);canvas.addEventListener('pointermove',moveDrag);canvas.addEventListener('pointerup',finishDrag);canvas.addEventListener('pointercancel',cancelDrag);canvas.addEventListener('lostpointercapture',cancelDrag);canvas.addEventListener('pointerleave',event=>{if(['move','label'].includes(drag?.type)&&!drag.moved&&(drag.pointerId==null||drag.pointerId===event.pointerId))drag=null;if(!drag){hoveredConnectionId=null;renderConnectionPorts();}});canvas.addEventListener('contextmenu',showContext);
canvas.addEventListener('dblclick',event=>{if(handMode||spaceHeld||drag?.type==='pan')return;const node=event.target.closest('[data-object-id]'),id=effectiveId(node,event),o=byId(id);if(!o)return;if(o.kind==='group'&&event.altKey){editingGroup=o.id;return;}if(o.kind==='line'&&event.altKey){context={object:o,point:point(event)};commands('add-point');}else if(o.kind==='line'){const labelId=event.target.closest('[data-connector-label]')?.dataset.connectorLabel;beginText(id,labelId!=null?{labelId}:{create:true,point:point(event)});}else beginText(id);});
viewport.addEventListener('wheel',event=>{event.preventDefault();if(event.ctrlKey||event.metaKey)setZoom(zoom*Math.exp(-event.deltaY*.008),point(event));else{view.x+=event.deltaX/zoom;view.y+=event.deltaY/zoom;updateView();}},{passive:false});
viewport.addEventListener('dragover',event=>{if([...event.dataTransfer.types].some(t=>['application/x-gluffy-shape','application/x-gluffy-custom-shape','Files'].includes(t)))event.preventDefault();});viewport.addEventListener('drop',event=>{event.preventDefault();const p=point(event),shape=event.dataTransfer.getData('application/x-gluffy-shape');lastPointer=p;const custom=event.dataTransfer.getData('application/x-gluffy-custom-shape');if(custom)customLibraryUI.drop(custom,p);else if(shape)addLibraryShape(shape,p);else if(event.dataTransfer.files.length){const files=[...event.dataTransfer.files];if(files.every(f=>f.type.startsWith('image/')))insertImages(files);else openFile(files[0]);}});
const inlineFormatting=createInlineFormatting({editor:$('inline-editor'),toolbar:$('inline-formatting'),finish:finishText,message:tell,focusInvalid:focusInlineControl,change:positionInlineEditor,readHTML:()=>newTextDraft?newTextHTML($('inline-editor')):$('inline-editor').innerHTML,navigationControls:[$('toolbar-overflow-toggle'),$('toolbar-overflow-panel')]});
for(const [id,source]of Object.entries(textToolbarFields))for(const type of ['input','change','blur'])$(id).addEventListener(type,()=>{
 if(inlineId!=null||$(id).disabled)return;const input=$(id),field=$(source);if(type==='blur'&&input.dataset.changed!=='true')return;input.dataset.changed='true';field.value=input.value;field.dataset.changed='true';
 if(type!=='input'){applyField(field);syncTextToolbar();}
});
for(const button of $('inline-formatting').querySelectorAll('[data-inline-format]'))button.addEventListener('click',()=>{
 if(inlineId!=null||button.disabled)return;const field=$('text-'+button.dataset.inlineFormat);field.checked=button.getAttribute('aria-pressed')!=='true';field.dataset.changed='true';applyField(field);syncTextToolbar();
});
$('inline-editor').addEventListener('input',positionInlineEditor);
$('inline-editor').addEventListener('pointerdown',event=>{if(inlineId!=null&&(!inlineFormatting.flush()||!flushInlineBackground())){event.preventDefault();event.stopPropagation();}});
$('inline-background').addEventListener('change',()=>{if(inlineId!=null)flushInlineBackground();});
$('inline-editor').addEventListener('paste',event=>{event.preventDefault();const text=event.clipboardData.getData('text/plain'),selection=window.getSelection();if(selection?.rangeCount){const range=selection.getRangeAt(0);range.deleteContents();const textNode=document.createTextNode(text);range.insertNode(textNode);range.setStartAfter(textNode);range.collapse(true);selection.removeAllRanges();selection.addRange(range);$('inline-editor').dispatchEvent(new window.Event('input'));}});
for(const element of [$('inline-editor'),$('inline-formatting'),$('toolbar-overflow-toggle'),$('toolbar-overflow-panel')])element.addEventListener('keydown',event=>{if(inlineId==null)return;if(event.isComposing||event.keyCode===229){event.stopPropagation();return;}if(event.altKey&&event.key==='F10'){event.preventDefault();toolbarOverflow.reveal($('inline-formatting'));inlineFormatting.focus();}else if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){event.preventDefault();if(finishText()!==false)commands(event.shiftKey?'save-local':'save');}else if((event.ctrlKey||event.metaKey)&&['b','i','u'].includes(event.key.toLowerCase())){event.preventDefault();inlineFormatting.format({[{b:'bold',i:'italic',u:'underline'}[event.key.toLowerCase()]]:true});}if(event.key==='Escape'){event.preventDefault();finishText(true);}else if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)){event.preventDefault();finishText();}event.stopPropagation();});
$('inline-editor').addEventListener('click',event=>{if(event.target.closest('a'))event.preventDefault();});
$('properties-form').addEventListener('submit',event=>event.preventDefault());for(const e of propertyControls('input,select,textarea')){e.addEventListener('input',()=>e.dataset.changed='true');e.addEventListener('change',()=>{e.dataset.changed='true';applyField(e);});e.addEventListener('blur',()=>applyField(e));}
$('document-name').addEventListener('change',event=>{const name=event.target.value.trim();if(name&&name!==filename)commit(()=>{filename=name;if(doc.metadata&&typeof doc.metadata==='object'&&!Array.isArray(doc.metadata))doc.metadata.title=name;});else event.target.value=filename;});
$('document-name').addEventListener('blur',()=>{if($('document-name').value.trim()!==filename)$('document-name').dispatchEvent(new Event('change'));});
$('file-input').onchange=event=>openFile(event.target.files[0]);$('import-input').onchange=event=>openFile(event.target.files[0]);$('image-input').onchange=event=>insertImages(event.target.files);$('document-search').oninput=()=>showDocuments();$('documents-dialog').addEventListener('close',()=>{documentListRequest++;documentDeletion.cancel();});
$('undo').onclick=()=>history('undo');$('redo').onclick=()=>history('redo');$('select-tool').onclick=()=>connectTool(false);$('hand-tool').onclick=()=>handTool(!handMode);$('text-tool').onclick=textTool;$('connect-tool').onclick=()=>connectTool(!connectMode||$('connector-route').value==='straight',$('connector-route').value==='straight'?'orthogonal':$('connector-route').value);$('straight-line-tool').onclick=()=>connectTool(!connectMode||$('connector-route').value!=='straight','straight');$('shape-search').oninput=renderLibrary;$('library-category').onchange=renderLibrary;
$('zoom-in').onclick=()=>setZoom(zoom*1.2);$('zoom-out').onclick=()=>setZoom(zoom/1.2);$('zoom-reset').onclick=()=>setZoom(1);$('fit-diagram').onclick=()=>fit();$('close-help').onclick=()=>$('compatibility-dialog').close();
for(const[key,prop]of [['grid','gridOn'],['snap','snapToGrid'],['guides','drawingGuidesOn']])$(key+'-toggle').onchange=event=>{const checked=event.target.checked;commit(()=>operations.setPageProperties(doc,{[prop]:checked}));};
$('add-layer').onclick=()=>{const name=prompt('Layer name','New layer');if(name)commit(()=>operations.addLayer(doc,name));};$('move-selection-layer').onclick=moveSelectionToActiveLayer;
$('apply-page').onclick=()=>{const applied=commit(()=>{operations.setPageProperties(doc,{width:Number($('page-width').value),height:Number($('page-height').value),background:$('page-background-color').value,gridSize:Number($('page-grid-size').value)});return true;});if(applied)$('page-dialog').close();};$('page-preset').onchange=event=>{const size={'a4-landscape':[1123,794],'a4-portrait':[794,1123],letter:[816,1056],wide:[1600,900]}[event.target.value];if(size){$('page-width').value=size[0];$('page-height').value=size[1];}};
document.addEventListener('click',event=>{const command=event.target.closest('[data-command]');if(command){event.preventDefault();commands(command.dataset.command);}const close=event.target.closest('[data-close-dialog]');if(close)$(close.dataset.closeDialog).close();if(!event.target.closest('#context-menu'))closeContext(false);});
document.addEventListener('keydown',event=>{const target=event.target;if(target.closest('dialog[open]'))return;const typing=target.matches('input,textarea,select,[contenteditable=true]');if(event.key==='Escape'){closeContext();cancelDrag();connectTool(false);return;}
 if(!$('context-menu').hidden){if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();const buttons=[...$('context-menu').querySelectorAll('button:not(:disabled)')],i=buttons.indexOf(document.activeElement),next=event.key==='Home'?0:event.key==='End'?buttons.length-1:(i+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length;buttons[next]?.focus();}if(event.key==='Tab')closeContext();return;}
 if(!event.metaKey&&!event.ctrlKey&&['Enter',' '].includes(event.key)&&target.closest('button,a,summary'))return;
 if(typing){if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){event.preventDefault();target.blur?.();commands(event.shiftKey?'save-local':'save');}return;}const mod=event.metaKey||event.ctrlKey,key=event.key.toLowerCase();
 if(mod&&!event.shiftKey&&!event.altKey&&['3','6'].includes(key)){event.preventDefault();if(!event.repeat)connectTool(true,key==='3'?($('connector-route').value==='straight'?'orthogonal':$('connector-route').value):'straight');return;}
 if(mod){const map={s:event.shiftKey?'save-local':'save',o:'open',n:'new',a:'select-all',c:'copy',x:'cut',v:'paste',d:'duplicate',g:event.shiftKey?'ungroup':'group',z:event.shiftKey?'redo':'undo',y:'redo',f:'find',p:'print','=':'zoom-in','+':'zoom-in','-':'zoom-out','0':'fit'};if(map[key]){event.preventDefault();commands(map[key]);return;}}
 // Unmodified editing keys belong to the drawing surface, not its surrounding
 // controls. In particular, viewport descendants include zoom and text controls.
 // Deliberate Ctrl/Meta command accelerators above retain their existing scope.
 if(target!==viewport&&!canvas.contains(target))return;
 if(!mod&&!event.altKey&&key==='t'){event.preventDefault();if(!event.repeat)textTool();return;}
 if(textMode&&!mod&&!event.altKey&&event.key==='Enter'){event.preventDefault();if(!event.repeat)createStandaloneText({x:view.x+view.width/2-90,y:view.y+view.height/2-25});return;}
 if(!mod&&!event.altKey&&key==='h'){event.preventDefault();if(!event.repeat)handTool(true);return;}
 if(handMode&&!mod&&!event.altKey){
  const direction={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
  if(direction){event.preventDefault();if(!drag){const step=(event.shiftKey?200:50)/zoom;view.x+=direction[0]*step;view.y+=direction[1]*step;updateView();}return;}
  if(['Enter','F2',' '].includes(event.key)){event.preventDefault();return;}
 }
 if((event.shiftKey&&event.key==='F10')||event.key==='ContextMenu'){showContext(event,true);return;}
 const focusedLabel=target.closest('[data-connector-label]');
 if(focusedLabel&&!mod&&!connectMode&&!drag){
  const owner=byId(focusedLabel.closest('[data-object-id]')?.dataset.objectId),label=owner&&visibleConnectorLabels(owner).find(item=>String(item.id)===focusedLabel.dataset.connectorLabel);
  if(!label&&['Enter','F2','ArrowLeft','ArrowRight','ArrowUp','ArrowDown',' '].includes(event.key)){event.preventDefault();tell('This label is preserved read-only.');return;}
  if(label&&['Enter','F2','ArrowLeft','ArrowRight','ArrowUp','ArrowDown',' '].includes(event.key)){
   event.preventDefault();if(!selectedIds.has(String(owner.id)))setSelection([owner.id]);if(event.key==='Enter'||event.key==='F2'){if(!event.repeat)beginText(owner.id,{labelId:label.id});}
   else if(event.key===' ')setSelection([owner.id]);
   else if(!event.altKey){const step=event.shiftKey?10:1,[x,y]=connectorLabelLocation(owner.connector,label);commit(()=>moveConnectorLabel(doc,owner.id,label.id,[x+(event.key==='ArrowRight'?step:event.key==='ArrowLeft'?-step:0),y+(event.key==='ArrowDown'?step:event.key==='ArrowUp'?-step:0)]));}
   return;
  }
 }
 const portNode=target.closest('[data-connect-port]');if(!mod&&portNode&&['Enter',' '].includes(event.key)){event.preventDefault();if(!event.repeat)activateConnector(byId(portNode.dataset.connectId),portNode.dataset.connectPort);return;}
 // SVG button roles do not receive native Enter/Space activation. Handle the focused
 // object before Enter-to-edit or canvas Space-to-pan can act on another selection.
 const node=target.closest('[data-object-id]');
 const mindmapDirection={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down'}[event.key];
 if(mindmapDirection&&!connectMode&&!drag&&!document.querySelector('dialog[open]')&&(target===viewport||canvas.contains(target))&&selectedIds.size===1&&mindmap.isMindmapNode(selected()[0])&&(!node||effectiveId(node,event)===ids()[0])&&(mod&&!event.altKey||event.altKey&&!mod&&!event.shiftKey)){
  event.preventDefault();if(event.repeat)return;
  if(mod)extendMindmap(event.shiftKey?'sibling':'child',mindmapDirection);
  else try{const next=mindmap.navigateMindmap(doc,selected()[0].id,mindmapDirection);if(next!=null)focusMindmapNode(next);else tell('No connected mindmap node in that direction.');}catch(e){error(e);}
  return;
 }
 if(!mod&&node&&['Enter',' '].includes(event.key)){
  event.preventDefault();if(event.repeat)return;const id=effectiveId(node,event),o=byId(id);if(!o)return;
  if(connectMode)activateConnector(o);
  else if(event.key==='Enter'&&!event.shiftKey&&selectedIds.has(id))beginText(id);
  else setSelection([id],{toggle:event.shiftKey});
  return;
 }
 if(event.key==='F2'&&selectedIds.size===1){event.preventDefault();if(!event.repeat)beginText(selected()[0].id);}else if(event.key===' '){spaceHeld=true;syncPanCursor();renderConnectionPorts();event.preventDefault();}else if(['Delete','Backspace'].includes(event.key)&&selectedIds.size){event.preventDefault();commands('delete');}else if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)&&selectedIds.size){event.preventDefault();const step=event.shiftKey?10:1;commit(()=>operations.moveObjects(doc,ids(),event.key==='ArrowRight'?step:event.key==='ArrowLeft'?-step:0,event.key==='ArrowDown'?step:event.key==='ArrowUp'?-step:0));}else if(event.key==='Enter'&&selectedIds.size){event.preventDefault();beginText(selected()[0].id);}else if(key==='v')connectTool(false);else if(key==='c')connectTool(true,$('connector-route').value==='straight'?'orthogonal':$('connector-route').value);});
document.addEventListener('keyup',event=>{if(event.key===' '){spaceHeld=false;syncPanCursor();renderConnectionPorts();}});window.addEventListener('blur',()=>{spaceHeld=false;cancelDrag();syncPanCursor();renderConnectionPorts();});window.addEventListener('beforeunload',event=>{if(snapshot()!==downloadedState&&snapshot()!==localSavedState&&dirty()){event.preventDefault();event.returnValue='';}});new ResizeObserver(updateView).observe(viewport);
for(const [id,name,allowNone] of [['shape-fill','Fill',true],['shape-stroke','Border / line',true],['page-background-color','Page background',true],['export-background','Export background',true]])createColourPicker($(id),{name,allowNone,embedded:['shape-fill','shape-stroke'].includes(id),noneLabel:id.includes('background')?'Transparent background':'No colour'});
createTextColourPicker($('text-background'),$('text-color'));
createTextColourPicker($('inline-background'),$('inline-color'),{scope:()=>inlineId!=null?'inline':textMode?'creation':'selection'});
exportUI=createExportUI({getBounds:exportBounds,getSource:makeSVG,getName:cleanName,download,tell});
printUI=createPrintUI({getDocument:()=>doc,getSource:area=>makeSVG(area,safeColor(doc.stage.background,'#fff')),getBounds:exportBounds,applySettings:settings=>commit(()=>{setPrintSettings(doc,settings);return true;}),tell});
customLibraryUI=createCustomLibraryUI({onInsert:addCustomAsset,onChange:renderLibrary,tell,download});initialiseLibrary();syncConnectionTools();render();fit();savedState=snapshot();emptyDocumentState=savedState;changed();
