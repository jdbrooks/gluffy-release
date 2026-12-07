import * as model from './document.js';
import { textLabels, textBackground, checkedTextBackground, writeTextBackground } from './text-background.js';
import { containsSourceReferences, validateNativeIdentifiers } from './native-identifiers.js';
import { updateAttachedConnectors, connectorCornerRadius } from './connectors.js';
import { parseRichText, formatRichTextRange, sanitizeRichText } from './richtext.js';

const clone = value => structuredClone(value);
const key = value => String(value);
const same = (a, b) => a != null && b != null && key(a) === key(b);
const n = (value, fallback = 0) => typeof value === 'number' && Number.isFinite(value) && Math.abs(value)<=1e7 ? value : fallback;
const record = value => value && typeof value === 'object' && !Array.isArray(value);
const identity = [1, 0, 0, 1, 0, 0];
const matrix = (a, b) => [a[0]*b[0]+a[2]*b[1], a[1]*b[0]+a[3]*b[1], a[0]*b[2]+a[2]*b[3], a[1]*b[2]+a[3]*b[3], a[0]*b[4]+a[2]*b[5]+a[4], a[1]*b[4]+a[3]*b[5]+a[5]];
const point = (m, x, y) => [m[0]*x+m[2]*y+m[4], m[1]*x+m[3]*y+m[5]];
const translate = (x, y) => [1,0,0,1,x,y];
function rotate(angle) { const r=angle*Math.PI/180, c=Math.cos(r), s=Math.sin(r); return [c,s,-s,c,0,0]; }
function objectMatrix(raw) {
  const x=n(raw.x), y=n(raw.y), w=n(raw.width), h=n(raw.height);
  return matrix(translate(x+w/2,y+h/2), matrix(rotate(n(raw.rotation)), translate(-w/2,-h/2)));
}
function inverse(m) { const d=m[0]*m[3]-m[1]*m[2]; if (!d) throw new Error('Cannot edit a singular object transform.'); return [m[3]/d,-m[1]/d,-m[2]/d,m[0]/d,(m[2]*m[5]-m[3]*m[4])/d,(m[1]*m[4]-m[0]*m[5])/d]; }
const ownGroup = raw => Array.isArray(raw?.children) && ((raw?.gluffy?.group === true && raw.graphic?.type === 'Group') || (!raw.graphic && raw.uid === 'gluffy:object/shape.basic.basic_v1.default.group'));
function entries(doc) {
  const result=[];
  function visit(objects,parent=null,parentMatrix=identity,angle=0,ancestors=[]) {
    for(const raw of objects) {
      const world=matrix(parentMatrix, objectMatrix(raw));
      const entry={raw,parent,objects,parentMatrix,world,angle:angle+n(raw.rotation),ancestors};
      result.push(entry);
      if(Array.isArray(raw.children)) visit(raw.children,raw,world,entry.angle,[...ancestors,raw]);
    }
  }
  visit(doc.stage.objects); return result;
}
function entry(doc,id) { const found=entries(doc).find(e=>same(e.raw.id,id)); if(!found) throw new Error('That diagram object no longer exists.'); return found; }
export function findObject(doc,id) { return entry(doc,id).raw; }
function kind(doc,raw) {
  if(ownGroup(raw)) return raw.children.every(child=>kind(doc,child)!=='unsupported')?'group':'unsupported';
  if(linePath(raw)&&['linear','orthogonal','quadratic'].includes(raw.graphic.Line.interpolationType??'linear'))return 'line';
  if(model.objectKind) return model.objectKind(raw);
  return model.listObjects(doc).find(o=>o.raw===raw)?.kind ?? 'unsupported';
}
function locked(doc,raw) { return !!(raw.lockShape || doc.stage.layers?.some(l=>l.guid===raw.layerId && l.locked)); }
function checkEntry(doc,e,{deep=true,allowLocked=false}={}) {
  if(kind(doc,e.raw)==='unsupported') throw new Error('Unsupported objects are preserved read-only.');
  const layerLocked=doc.stage.layers?.some(l=>l.guid===e.raw.layerId&&l.locked);
  if(layerLocked||e.ancestors.some(a=>locked(doc,a))||(!allowLocked&&e.raw.lockShape)) throw new Error('The selection contains a locked object or layer.');
  if(e.ancestors.some(a=>(!ownGroup(a)||kind(doc,a)==='unsupported')&&!(e.raw.graphic?.type==='Text'&&kind(doc,a)!=='unsupported'&&a.children?.includes(e.raw)))) throw new Error('Objects inside imported unsupported groups are read-only.');
  if(deep && ownGroup(e.raw)) {
    for(const child of entries(doc).filter(v=>v.ancestors.includes(e.raw))) checkEntry(doc,child,{deep:false,allowLocked});
  }
}
function selection(doc,ids,options={}) {
  const unique=[...new Set((Array.isArray(ids)?ids:[ids]).filter(id=>id!=null).map(key))];
  const all=entries(doc), selected=all.filter(e=>unique.includes(key(e.raw.id)));
  if(selected.length!==unique.length) throw new Error('The selection contains a missing object.');
  const roots=selected.filter(e=>!e.ancestors.some(a=>unique.includes(key(a.id))));
  for(const e of roots) checkEntry(doc,e,options);
  return roots;
}
function finite(value,name,{positive=false,min=-1e7,max=1e7}={}) {
  if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max||(positive&&value<=0)) throw new Error(`${name} must be a valid ${positive?'positive ':''}number.`);
  return value;
}
function replace(target,source) {
  for(const name of Object.keys(target)) delete target[name];
  for(const [name,value] of Object.entries(source)) Object.defineProperty(target,name,{value,enumerable:true,writable:true,configurable:true});
}
function transaction(doc,action) {
  const working=model.parseDocument(model.serializeDocument(doc));
  const result=action(working);
  model.serializeDocument(working);
  replace(doc,working); return result;
}
function allocator(doc) {
  const used=new Set(entries(doc).map(e=>key(e.raw.id))), MAX=Number.MAX_SAFE_INTEGER;
  let next=Number.isSafeInteger(doc.stage.nodeIndex)&&doc.stage.nodeIndex>=0&&doc.stage.nodeIndex<MAX?doc.stage.nodeIndex+1:1;
  return ()=>{while(used.has(key(next))) next=next===MAX?1:next+1; const value=next; used.add(key(value)); doc.stage.nodeIndex=value; next=next===MAX?1:next+1; return value;};
}
const constraintNames=[['startConstraint','StartPositionConstraint'],['endConstraint','EndPositionConstraint']];
function endpointReferences(raw) { return constraintNames.flatMap(([name,type])=>{const p=raw.constraints?.[name]?.[type];return p?.nodeId!=null?[{name,type,position:p}]:[];}); }
function linePath(raw) { return raw.graphic?.type==='Line'&&Array.isArray(raw.graphic.Line?.controlPath)&&raw.graphic.Line.controlPath.length>=2&&raw.graphic.Line.controlPath.every(p=>Array.isArray(p)&&p.length>=2&&p.slice(0,2).every(Number.isFinite)); }
function nodeReferences(value,out=new Set()) {
  if(!value||typeof value!=='object') return out;
  for(const [name,child] of Object.entries(value)) { if(name==='nodeId'&&(typeof child==='string'||typeof child==='number')) out.add(key(child)); else if(child&&typeof child==='object') nodeReferences(child,out); }
  return out;
}
function refreshConnections(doc,movedIds) {
  const all=entries(doc), byId=new Map(all.map(e=>[key(e.raw.id),e]));
  for(const e of all) {
    const references=nodeReferences(Object.fromEntries(Object.entries(e.raw).filter(([name])=>name!=='children')));
    if(kind(doc,e.raw)==='unsupported'&&[...references].some(id=>movedIds.has(id)))throw new Error('This edit would change an unsupported dependent object.');
    const refs=endpointReferences(e.raw).filter(r=>movedIds.has(key(e.raw.id))||movedIds.has(key(r.position.nodeId)));
    if(!refs.length) continue;
    checkEntry(doc,e,{deep:false});
    if(!linePath(e.raw)) throw new Error('This edit would change an unsupported connector. Preserve the original or detach it explicitly first.');
    const toLocal=inverse(e.world), path=e.raw.graphic.Line.controlPath;
    for(const {name,position:p} of refs) {
      const target=byId.get(key(p.nodeId)); if(!target) throw new Error('A connector endpoint refers to a missing shape.');
      const anchor=point(target.world,n(p.px,.5)*n(target.raw.width),n(p.py,.5)*n(target.raw.height));
      const local=point(toLocal,...anchor);
      path[name==='startConstraint'?0:path.length-1]=local;
    }
  }
  updateAttachedConnectors(doc,[...movedIds]);
}
function descendantIds(doc,roots) { const set=new Set(roots.map(e=>key(e.raw.id))); for(const e of entries(doc)) if(e.ancestors.some(a=>set.has(key(a.id)))) set.add(key(e.raw.id)); return set; }
function projected(doc) {
  const originals=new Map(model.listObjects(doc).map(o=>[o.raw,o]));
  const hidden=new Set(); const result=[];
  for(const e of entries(doc)) {
    const raw=e.raw, k=kind(doc,raw), parentKind=e.parent?kind(doc,e.parent):null;
    if(raw.hidden||doc.stage.layers?.some(l=>l.guid===raw.layerId&&l.visible===false)||e.ancestors.some(a=>hidden.has(a))) { hidden.add(raw); continue; }
    if(e.parent&&parentKind!=='group'&&parentKind!=='unsupported'&&k==='text') continue;
    const original=originals.get(raw)||{}, width=Math.max(1,n(raw.width,120)), height=Math.max(1,n(raw.height,70));
    const center=point(e.world,width/2,height/2), style=objectStyle(raw);
    const ownedAncestors=e.ancestors.filter(a=>ownGroup(a)&&kind(doc,a)==='group');
    const o={...original,id:raw.id,kind:k,raw,x:center[0]-width/2,y:center[1]-height/2,width,height,rotation:e.angle,style,...style,
      locked:locked(doc,raw)||e.ancestors.some(a=>locked(doc,a)),readOnly:k==='unsupported'||e.ancestors.some(a=>!ownGroup(a)||kind(doc,a)==='unsupported'),parentId:e.parent?.id,
      groupId:ownedAncestors[0]?.id,childIds:ownGroup(raw)?raw.children.map(c=>c.id):undefined};
    if(k==='group') {o.text='';o.fill='none';o.stroke='none';}
    if(linePath(raw)) o.points=raw.graphic.Line.controlPath.map(([x,y])=>point(e.world,n(x),n(y)));
    result.push(o);
  }
  return result;
}
export function editableObjects(doc) { return projected(doc); }
function boundsOf(objects) {
  if(!objects.length) return null;
  const ps=objects.flatMap(o=>{
    if(o.kind==='line'&&o.points?.length) return o.points;
    const m=matrix(translate(o.x+o.width/2,o.y+o.height/2),rotate(n(o.rotation)));
    return [[-o.width/2,-o.height/2],[o.width/2,-o.height/2],[o.width/2,o.height/2],[-o.width/2,o.height/2]].map(p=>point(m,...p));
  });
  let x=Infinity,y=Infinity,right=-Infinity,bottom=-Infinity;
  for(const [px,py] of ps){x=Math.min(x,px);y=Math.min(y,py);right=Math.max(right,px);bottom=Math.max(bottom,py);}
  return {x,y,width:Math.max(1,right-x),height:Math.max(1,bottom-y)};
}
export function getSelectionBounds(doc,ids) { const wanted=new Set((Array.isArray(ids)?ids:[ids]).filter(id=>id!=null).map(key)); return boundsOf(projected(doc).filter(o=>wanted.has(key(o.id)))); }
export function moveObjects(doc,ids,dx,dy,{snap=false}={}) {
  finite(dx,'Horizontal movement');finite(dy,'Vertical movement');
  return transaction(doc,d=>{
    const roots=selection(d,ids); if(!roots.length)return;
    if(snap){const grid=typeof snap==='number'?finite(snap,'Grid spacing',{positive:true}):n(d.stage.gridSize,10);const box=getSelectionBounds(d,roots.map(e=>e.raw.id));dx=Math.round((box.x+dx)/grid)*grid-box.x;dy=Math.round((box.y+dy)/grid)*grid-box.y;}
    for(const e of roots){const inv=inverse(e.parentMatrix), origin=point(inv,0,0), delta=point(inv,dx,dy);e.raw.x=finite(n(e.raw.x)+delta[0]-origin[0],'X');e.raw.y=finite(n(e.raw.y)+delta[1]-origin[1],'Y');}
    refreshConnections(d,descendantIds(d,roots));
  });
}
function scaleRaw(raw,sx,sy) {
  raw.width=finite(Math.max(.01,n(raw.width,1)*sx),'Width',{positive:true});raw.height=finite(Math.max(.01,n(raw.height,1)*sy),'Height',{positive:true});
  if(linePath(raw)) raw.graphic.Line.controlPath=raw.graphic.Line.controlPath.map(([x,y,...tail])=>[x*sx,y*sy,...tail]);
  if(Array.isArray(raw.children)) for(const child of raw.children){child.x=n(child.x)*sx;child.y=n(child.y)*sy;scaleRaw(child,sx,sy);}
}
export function resizeObjects(doc,ids,bounds,{preserveAspect=false}={}) {
  for(const name of ['x','y','width','height'])finite(bounds[name],name,{positive:name==='width'||name==='height'});
  return transaction(doc,d=>{
    const roots=selection(d,ids);if(!roots.length)return;
    for(const root of roots)for(const child of entries(d).filter(e=>e.ancestors.includes(root.raw)))if(kind(d,child.raw)==='unsupported'||locked(d,child.raw))throw new Error('Resizing would change a locked or unsupported child object.');
    const old=getSelectionBounds(d,roots.map(e=>e.raw.id));let sx=bounds.width/old.width,sy=bounds.height/old.height;
    if(preserveAspect||roots.some(e=>e.raw.lockAspectRatio)){const scale=Math.abs(sx-1)>Math.abs(sy-1)?sx:sy;sx=sy=scale;}
    if(Math.abs(sx-sy)>1e-9&&entries(d).some(e=>(roots.includes(e)||roots.some(root=>e.raw===root.raw||e.ancestors.includes(root.raw)))&&Math.abs(e.angle%180)>1e-8)) throw new Error('Use proportional resizing for rotated objects to preserve their geometry.');
    for(const e of roots){const center=point(e.world,n(e.raw.width)/2,n(e.raw.height)/2),newCenter=[bounds.x+(center[0]-old.x)*sx,bounds.y+(center[1]-old.y)*sy],local=point(inverse(e.parentMatrix),...newCenter);scaleRaw(e.raw,sx,sy);e.raw.x=finite(local[0]-n(e.raw.width)/2,'X');e.raw.y=finite(local[1]-n(e.raw.height)/2,'Y');}
    refreshConnections(d,descendantIds(d,roots));
  });
}
// Bounds describe the unrotated frame at its world-space centre, as in editableObjects.
// Unlike resizing a world-axis selection, this changes dimensions along the shape's axes.
export function resizeObject(doc,id,bounds,{preserveAspect=false}={}) {
  for(const name of ['x','y','width','height'])finite(bounds[name],name,{positive:name==='width'||name==='height'});
  return transaction(doc,d=>{
    const [root]=selection(d,[id]);if(!root)return;
    if(linePath(root.raw))throw new Error('Use connector handles to resize a line.');
    const descendants=entries(d).filter(e=>e.ancestors.includes(root.raw));
    for(const child of descendants)if(kind(d,child.raw)==='unsupported'||locked(d,child.raw))throw new Error('Resizing would change a locked or unsupported child object.');
    let sx=bounds.width/Math.max(1,n(root.raw.width,120)),sy=bounds.height/Math.max(1,n(root.raw.height,70));
    if(preserveAspect||root.raw.lockAspectRatio){const scale=Math.abs(sx-1)>Math.abs(sy-1)?sx:sy;sx=sy=scale;}
    if(Math.abs(sx-sy)>1e-9&&descendants.some(e=>Math.abs((e.angle-root.angle)%180)>1e-8))throw new Error('Use proportional resizing for rotated child objects to preserve their geometry.');
    const width=Math.max(1,n(root.raw.width,120)),height=Math.max(1,n(root.raw.height,70)),center=point(root.world,width/2,height/2);
    scaleRaw(root.raw,sx,sy);
    const dw=(n(root.raw.width)-width)/2,dh=(n(root.raw.height)-height)/2;
    const dx=bounds.x-(center[0]-width/2)+dw,dy=bounds.y-(center[1]-height/2)+dh,inv=inverse(root.parentMatrix);
    root.raw.x=finite(n(root.raw.x)+(inv[0]*dx+inv[2]*dy-dw),'X');root.raw.y=finite(n(root.raw.y)+(inv[1]*dx+inv[3]*dy-dh),'Y');
    refreshConnections(d,descendantIds(d,[root]));
  });
}
export function rotateObjects(doc,ids,angle) {
  finite(angle,'Rotation',{min:-36000,max:36000});
  return transaction(doc,d=>{
    const roots=selection(d,ids);if(!roots.length)return;
    const box=getSelectionBounds(d,roots.map(e=>e.raw.id)),cx=box.x+box.width/2,cy=box.y+box.height/2,m=matrix(translate(cx,cy),matrix(rotate(angle),translate(-cx,-cy)));
    for(const e of roots){const center=point(e.world,n(e.raw.width)/2,n(e.raw.height)/2),local=point(inverse(e.parentMatrix),...point(m,...center));e.raw.x=local[0]-n(e.raw.width)/2;e.raw.y=local[1]-n(e.raw.height)/2;e.raw.rotation=((n(e.raw.rotation)+angle)%360+360)%360;}
    refreshConnections(d,descendantIds(d,roots));
  });
}
export function groupObjects(doc,ids) {
  return transaction(doc,d=>{
    const roots=selection(d,ids);if(roots.length<2)throw new Error('Select at least two objects to group.');
    if(roots.some(e=>e.objects!==roots[0].objects||e.raw.layerId!==roots[0].raw.layerId))throw new Error('Group objects in the same parent and layer.');
    const parentInverse=inverse(roots[0].parentMatrix), objects=roots[0].objects;
    const localViews=roots.map(e=>{const center=point(parentInverse,...point(e.world,n(e.raw.width)/2,n(e.raw.height)/2));return {x:center[0]-n(e.raw.width)/2,y:center[1]-n(e.raw.height)/2,width:n(e.raw.width),height:n(e.raw.height),rotation:n(e.raw.rotation),kind:kind(d,e.raw),points:linePath(e.raw)?e.raw.graphic.Line.controlPath.map(([x,y])=>point(objectMatrix(e.raw),x,y)):undefined};});
    const box=boundsOf(localViews),id=allocator(d)();
    const children=roots.map(e=>e.raw).sort((a,b)=>n(a.order)-n(b.order));
    for(const child of children){child.x=n(child.x)-box.x;child.y=n(child.y)-box.y;}
    const group={id,x:box.x,y:box.y,width:box.width,height:box.height,rotation:0,order:Math.min(...children.map(o=>n(o.order))),layerId:children[0].layerId,uid:'gluffy:object/shape.basic.basic_v1.default.group',lockShape:false,lockAspectRatio:false,hidden:false,children,graphic:null,gluffy:{group:true,version:1}};
    for(let i=objects.length-1;i>=0;i--)if(children.includes(objects[i]))objects.splice(i,1);
    objects.push(group);return id;
  });
}
export function ungroupObjects(doc,ids) {
  return transaction(doc,d=>{
    const roots=selection(d,ids),result=[];
    for(const e of roots){if(!ownGroup(e.raw))throw new Error('Only supported Gluffy groups can be ungrouped.');const g=e.raw,transform=objectMatrix(g),children=g.children;
      if(entries(d).some(other=>other.raw!==g&&nodeReferences(Object.fromEntries(Object.entries(other.raw).filter(([name])=>name!=='children'))).has(key(g.id))))throw new Error('Detach connectors referencing the group before ungrouping it.');
      for(const child of children){if(linePath(child)){const combined=matrix(transform,objectMatrix(child)),path=child.graphic.Line.controlPath.map(([x,y,...tail])=>[...point(combined,x,y),...tail]);child.x=0;child.y=0;child.rotation=0;child.graphic.Line.controlPath=path;}else{const center=point(transform,n(child.x)+n(child.width)/2,n(child.y)+n(child.height)/2);child.x=center[0]-n(child.width)/2;child.y=center[1]-n(child.height)/2;child.rotation=((n(child.rotation)+n(g.rotation))%360+360)%360;}result.push(child.id);}
      e.objects.splice(e.objects.indexOf(g),1,...children);
    }return result;
  });
}
export function alignObjects(doc,ids,mode) {
  if(!['left','center','right','top','middle','bottom'].includes(mode))throw new Error('Choose a valid alignment.');
  return transaction(doc,d=>{
    const roots=selection(d,ids);if(roots.length<2)throw new Error('Select at least two objects to align.');
    const boxes=roots.map(e=>({e,box:getSelectionBounds(d,[e.raw.id])})),all=getSelectionBounds(d,roots.map(e=>e.raw.id));
    for(const {e,box} of boxes){let dx=0,dy=0;if(mode==='left')dx=all.x-box.x;if(mode==='center')dx=all.x+all.width/2-box.x-box.width/2;if(mode==='right')dx=all.x+all.width-box.x-box.width;if(mode==='top')dy=all.y-box.y;if(mode==='middle')dy=all.y+all.height/2-box.y-box.height/2;if(mode==='bottom')dy=all.y+all.height-box.y-box.height;const inv=inverse(e.parentMatrix),origin=point(inv,0,0),delta=point(inv,dx,dy);e.raw.x=n(e.raw.x)+delta[0]-origin[0];e.raw.y=n(e.raw.y)+delta[1]-origin[1];}
    refreshConnections(d,descendantIds(d,roots));
  });
}
export function distributeObjects(doc,ids,axis) {
  if(!['horizontal','vertical','x','y'].includes(axis))throw new Error('Choose horizontal or vertical distribution.');
  return transaction(doc,d=>{
    const roots=selection(d,ids);if(roots.length<3)throw new Error('Select at least three objects to distribute.');
    const horizontal=['horizontal','x'].includes(axis),position=horizontal?'x':'y',size=horizontal?'width':'height';
    const sorted=roots.map(e=>({e,box:getSelectionBounds(d,[e.raw.id])})).sort((a,b)=>a.box[position]-b.box[position]);
    const start=sorted[0].box[position],end=sorted.at(-1).box[position]+sorted.at(-1).box[size],space=(end-start-sorted.reduce((s,o)=>s+o.box[size],0))/(sorted.length-1);let cursor=start;
    for(const {e,box} of sorted){const delta=cursor-box[position],inv=inverse(e.parentMatrix),origin=point(inv,0,0),v=point(inv,horizontal?delta:0,horizontal?0:delta);e.raw.x=n(e.raw.x)+v[0]-origin[0];e.raw.y=n(e.raw.y)+v[1]-origin[1];cursor+=box[size]+space;}
    refreshConnections(d,descendantIds(d,roots));
  });
}
export function orderObjects(doc,ids,action) {
  if(!['front','back','forward','backward'].includes(action))throw new Error('Choose a valid ordering command.');
  return transaction(doc,d=>{
    const roots=selection(d,ids),selected=new Set(roots.map(e=>e.raw));
    for(const objects of new Set(roots.map(e=>e.objects))){let ordered=[...objects].sort((a,b)=>n(a.order)-n(b.order));
      if(action==='front')ordered=[...ordered.filter(o=>!selected.has(o)),...ordered.filter(o=>selected.has(o))];
      if(action==='back')ordered=[...ordered.filter(o=>selected.has(o)),...ordered.filter(o=>!selected.has(o))];
      if(action==='forward')for(let i=ordered.length-2;i>=0;i--)if(selected.has(ordered[i])&&!selected.has(ordered[i+1]))[ordered[i],ordered[i+1]]=[ordered[i+1],ordered[i]];
      if(action==='backward')for(let i=1;i<ordered.length;i++)if(selected.has(ordered[i])&&!selected.has(ordered[i-1]))[ordered[i],ordered[i-1]]=[ordered[i-1],ordered[i]];
      for(let i=0;i<ordered.length;){if(!selected.has(ordered[i])){i++;continue;}const start=i;while(i<ordered.length&&selected.has(ordered[i]))i++;const count=i-start,previous=start>0?n(ordered[start-1].order):null,next=i<ordered.length?n(ordered[i].order):null;if(previous!=null&&next!=null&&next<=previous)throw new Error('This imported ordering cannot be changed without rewriting preserved objects.');for(let j=0;j<count;j++)ordered[start+j].order=previous==null?(next==null?j:next-count+j):next==null?previous+j+1:previous+(next-previous)*(j+1)/(count+1);}
      objects.splice(0,objects.length,...ordered);
    }
  });
}
function clipboardAssetReferences(objects) {
  const svg=new Set(),legacy=new Set(),nodes=[];
  function visit(raw){nodes.push(raw);if(raw.graphic?.type==='Svg'&&raw.graphic.Svg?.embeddedResourceId!=null)svg.add(key(raw.graphic.Svg.embeddedResourceId));if(raw.gluffy?.image===true&&raw.gluffy.imageResource!=null)legacy.add(key(raw.gluffy.imageResource));raw.children?.forEach(visit);}
  objects.forEach(visit);return {svg,legacy,nodes};
}
const nativeSVGResource = resource => record(resource)&&['string','number'].includes(typeof resource.id)&&resource.mimeType==='image/svg+xml'&&typeof resource.data==='string';
function clipboardResources(resources,objects) {
  const copied=clone(resources??{index:0,resources:[]}),references=clipboardAssetReferences(objects);
  // Only known asset records can safely be omitted. Unknown resource structures
  // and fields stay in the clipboard; the original document is never changed.
  const list=Array.isArray(copied)?copied:copied?.resources;
  if(Array.isArray(list))for(let i=list.length-1;i>=0;i--)if(nativeSVGResource(list[i])&&!references.svg.has(key(list[i].id)))list.splice(i,1);
  if(record(copied?.gluffyImages))for(const [id,asset]of Object.entries(copied.gluffyImages))if(!references.legacy.has(id)&&typeof asset?.data==='string'&&asset.data.startsWith('data:image/'))delete copied.gluffyImages[id];
  return copied;
}
function clipboardPayload(doc,ids) {
  const roots=selection(doc,ids), copied=roots.map(e=>clone(e.raw));
  for(let i=0;i<copied.length;i++){const raw=copied[i],e=roots[i];if(e.parent){const center=point(e.world,n(raw.width)/2,n(raw.height)/2);raw.x=center[0]-n(raw.width)/2;raw.y=center[1]-n(raw.height)/2;raw.rotation=e.angle;}}
  return {type:'application/x-gluffy-clipboard',version:2,objects:copied,embeddedResources:clipboardResources(doc.embeddedResources,copied)};
}
export function serializeClipboard(doc,ids) {
  const payload=clipboardPayload(doc,ids);
  validateNativeIdentifiers({stage:{objects:payload.objects}});
  payload.version=2;payload.sourceReferencesPreserved=containsSourceReferences(payload);
  const output=JSON.stringify(payload);
  if(new TextEncoder().encode(output).length>25*1024*1024)throw new Error('Clipboard content is too large.');
  return output;
}
function assetFingerprint(value,omitId=false) {
  if(Array.isArray(value))return `[${value.map(item=>assetFingerprint(item)).join(',')}]`;
  if(record(value))return `{${Object.keys(value).filter(name=>!(omitId&&name==='id')).sort().map(name=>`${JSON.stringify(name)}:${assetFingerprint(value[name])}`).join(',')}}`;
  return JSON.stringify(value);
}
function mergeResources(doc,incoming,objects) {
  const references=clipboardAssetReferences(objects),svgMapping=new Map(),legacyMapping=new Map();
  incoming=clipboardResources(incoming,objects);
  if(doc.embeddedResources==null)doc.embeddedResources=Array.isArray(incoming)?[]:{index:0,resources:[]};
  const existing=doc.embeddedResources,source=Array.isArray(incoming)?incoming:incoming?.resources,target=Array.isArray(existing)?existing:existing?.resources;
  for(const raw of references.nodes){
    if(raw.graphic?.type==='Svg'&&raw.graphic.Svg?.embeddedResourceId==null)throw new Error('Clipboard SVG resource is missing or unsupported.');
    if(raw.graphic?.type==='Image'&&raw.gluffy?.image===true&&raw.gluffy.imageResource!=null&&!raw.graphic.Image?.url&&!raw.gluffy.imageData&&(!record(incoming?.gluffyImages)||!Object.hasOwn(incoming.gluffyImages,key(raw.gluffy.imageResource))))throw new Error('Clipboard legacy image resource is missing.');
  }
  if(references.svg.size&&(!record(incoming)||!record(existing)))throw new Error('Clipboard SVG resources use an unsupported structure.');
  if(!Array.isArray(source)||!Array.isArray(target)){
    if(references.svg.size||references.legacy.size||assetFingerprint(incoming)!==assetFingerprint(existing))throw new Error('Clipboard resources use an unsupported structure.');
    return;
  }
  const sourceIds=new Set(),used=new Set(target.filter(record).map(item=>key(item.id??item.resourceId)));
  for(const item of source){const id=item?.id??item?.resourceId;if(id!=null){if(sourceIds.has(key(id)))throw new Error('Clipboard contains duplicate resource IDs.');sourceIds.add(key(id));}}
  const reserved=new Set([...used,...sourceIds]);
  for(const id of references.svg)if(!source.some(item=>nativeSVGResource(item)&&same(item.id,id)))throw new Error('Clipboard SVG resource is missing or unsupported.');
  let next=0;
  for(const item of source){
    const id=item?.id??item?.resourceId,known=nativeSVGResource(item)&&references.svg.has(key(item.id));
    if(known){
      const fingerprint=assetFingerprint(item,true),equal=target.find(resource=>nativeSVGResource(resource)&&assetFingerprint(resource,true)===fingerprint);
      if(equal){svgMapping.set(key(item.id),equal.id);continue;}
      const copied=clone(item);
      if(used.has(key(item.id))){while(reserved.has(key(next)))next++;copied.id=next++;}
      used.add(key(copied.id));reserved.add(key(copied.id));target.push(copied);svgMapping.set(key(item.id),copied.id);
      if(record(existing)&&Number.isSafeInteger(copied.id)&&copied.id<Number.MAX_SAFE_INTEGER)existing.index=Math.max(Number.isSafeInteger(existing.index)?existing.index:0,copied.id+1);
    }else{
      const found=id==null?target.find(resource=>assetFingerprint(resource)===assetFingerprint(item)):target.find(resource=>same(resource?.id??resource?.resourceId,id));
      if(found&&assetFingerprint(found)!==assetFingerprint(item))throw new Error('Clipboard image resource IDs conflict with this diagram.');
      if(!found){target.push(clone(item));if(id!=null)used.add(key(id));}
    }
  }
  if(record(incoming)&&record(existing)){
    if(incoming.gluffyImages!=null){
      if(!record(incoming.gluffyImages)||existing.gluffyImages!=null&&!record(existing.gluffyImages))throw new Error('Clipboard legacy images use an unsupported structure.');
      if(existing.gluffyImages==null)Object.defineProperty(existing,'gluffyImages',{value:{},enumerable:true,writable:true,configurable:true});
      const images=existing.gluffyImages;
      for(const [id,asset]of Object.entries(incoming.gluffyImages)){
        const equal=Object.keys(images).find(name=>assetFingerprint(images[name])===assetFingerprint(asset));
        if(references.legacy.has(id)){
          let destination=equal??id;
          if(equal==null&&Object.hasOwn(images,destination)){let suffix=0;while(Object.hasOwn(images,`gluffy-clipboard-${suffix}`))suffix++;destination=`gluffy-clipboard-${suffix}`;}
          if(!Object.hasOwn(images,destination))Object.defineProperty(images,destination,{value:clone(asset),enumerable:true,writable:true,configurable:true});
          legacyMapping.set(id,destination);
        }else if(!Object.hasOwn(images,id))Object.defineProperty(images,id,{value:clone(asset),enumerable:true,writable:true,configurable:true});
        else if(assetFingerprint(images[id])!==assetFingerprint(asset))throw new Error('Clipboard contains conflicting unknown legacy image data.');
      }
    }
    for(const [name,value]of Object.entries(incoming))if(!['index','resources','gluffyImages'].includes(name)){
      if(Object.hasOwn(existing,name)){if(assetFingerprint(existing[name])!==assetFingerprint(value))throw new Error('Clipboard contains conflicting unknown resource metadata.');}
      else Object.defineProperty(existing,name,{value:clone(value),enumerable:true,writable:true,configurable:true});
    }
  }
  for(const raw of references.nodes){if(raw.graphic?.type==='Svg'&&svgMapping.has(key(raw.graphic.Svg?.embeddedResourceId)))raw.graphic.Svg.embeddedResourceId=svgMapping.get(key(raw.graphic.Svg.embeddedResourceId));if(raw.gluffy?.image===true&&legacyMapping.has(key(raw.gluffy.imageResource)))raw.gluffy.imageResource=legacyMapping.get(key(raw.gluffy.imageResource));}
}
function pastePayload(d,payload,{x,y,offset=24}={}) {
  if(typeof payload==='string'){if(payload.length>25*1024*1024)throw new Error('Clipboard content is too large.');try{payload=model.parseSafeJSON(payload);}catch(error){throw new Error('Clipboard does not contain a safe Gluffy selection. '+error.message);}}
  if(!record(payload)||payload.type!=='application/x-gluffy-clipboard'||payload.version!==2||!Array.isArray(payload.objects))throw new Error('Clipboard does not contain a Gluffy selection.');
  const temp={...model.createDocument(),embeddedResources:clone(payload.embeddedResources??{index:0,resources:[]})};temp.stage.objects=clone(payload.objects);validateNativeIdentifiers(temp);model.serializeDocument(temp);
  selection(temp,temp.stage.objects.map(o=>o.id));
  const allocate=allocator(d),copied=clone(temp.stage.objects),mapping=new Map();
  mergeResources(d,payload.embeddedResources,copied);
  function reId(raw){const old=raw.id;raw.id=allocate();if(old!=null)mapping.set(key(old),raw.id);raw.children?.forEach(reId);}
  copied.forEach(reId);
  function remap(raw){for(const {name,type,position:p}of endpointReferences(raw)){if(mapping.has(key(p.nodeId)))p.nodeId=mapping.get(key(p.nodeId));else delete raw.constraints[name];}raw.children?.forEach(remap);}
  copied.forEach(remap);
  const box=boundsOf(projected(temp).filter(o=>payload.objects.some(r=>same(r.id,o.id)))),dx=x==null?offset:finite(x,'Paste X')-n(box?.x),dy=y==null?offset:finite(y,'Paste Y')-n(box?.y);
  const layer=d.stage.layers?.find(l=>l.active)??d.stage.layers?.[0];if(layer?.locked)throw new Error('The active layer is locked.');
  let order=d.stage.objects.reduce((m,o)=>Math.max(m,n(o.order)),0);
  for(const raw of copied){raw.x=n(raw.x)+dx;raw.y=n(raw.y)+dy;raw.order=++order;function assignLayer(node){node.layerId=layer?.guid;node.children?.forEach(assignLayer);}assignLayer(raw);d.stage.objects.push(raw);}
  return copied.map(o=>o.id);
}
export function pasteObjects(doc,payload,options={}) { return transaction(doc,d=>pastePayload(d,payload,options)); }
export function duplicateObjects(doc,ids) { const payload=clipboardPayload(doc,ids);return transaction(doc,d=>pastePayload(d,payload,{offset:24})); }
export function deleteObjects(doc,ids) {
  return transaction(doc,d=>{
    const roots=selection(d,ids),remove=descendantIds(d,roots);let changed=true;
    while(changed){changed=false;for(const e of entries(d)){if(remove.has(key(e.raw.id)))continue;const references=nodeReferences(Object.fromEntries(Object.entries(e.raw).filter(([name])=>name!=='children')));if(![...references].some(id=>remove.has(id)))continue;
      if(!linePath(e.raw)||kind(d,e.raw)==='unsupported')throw new Error('This deletion would leave an unsupported object referencing a removed shape.');checkEntry(d,e,{deep:false});remove.add(key(e.raw.id));changed=true;
    }}
    function prune(objects){for(let i=objects.length-1;i>=0;i--){if(remove.has(key(objects[i].id)))objects.splice(i,1);else if(Array.isArray(objects[i].children))prune(objects[i].children);}}
    prune(d.stage.objects);
  });
}
function safeColor(value) { if(typeof value!=='string'||!/^(?:#[\da-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%]+\)|[a-z]{1,24})$/i.test(value))throw new Error('Choose a valid colour.');return value; }
function safeUrl(value) {if(value==='')return '';if(typeof value!=='string'||value.length>2048||! /^(https?:\/\/|mailto:)/i.test(value)||/[\u0000-\u001f]/.test(value))throw new Error('Links must use http, https or mailto.');return value;}
const escapeHTML=value=>String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
function textObject(raw){return raw.graphic?.type==='Text'?raw:raw.children?.find(c=>c.graphic?.type==='Text');}
function cssValue(html,name) {return typeof html==='string'?html.match(new RegExp(`(?:^|[;\\s\"'])${name}\\s*:\\s*([^;\"']+)`,'i'))?.[1]?.trim():undefined;}
export function getObjectStyle(doc,id) {return objectStyle(findObject(doc,id));}
function objectStyle(raw) {
  const native=raw.graphic?.Shape??raw.graphic?.Line??raw.graphic?.Svg??raw.graphic?.Image??{},label=textObject(raw),html=label?.graphic?.Text?.html??'',custom=record(raw.gluffy?.style)?raw.gluffy.style:{};
  const weight=cssValue(html,'font-weight'),fontSize=parseFloat(cssValue(html,'font-size'));
  const position=label?.graphic?.Text?.hposition;const vertical=label?.graphic?.Text?.vposition;
  const defaults={textBackground:textBackground(raw),fill:native.fillColor??(raw.graphic?.type==='Text'?'none':'#ffffff'),stroke:native.strokeColor??'#334155',strokeWidth:n(native.strokeWidth,2),opacity:n(native.opacity,1),dash:native.dashStyle??'solid',dropShadow:!!native.dropShadow,gradient:!!native.gradient,cornerRadius:n(native.cornerRadius,4),fontFamily:cssValue(html,'font-family')??'Arial',fontSize:Number.isFinite(fontSize)?fontSize:16,textColor:cssValue(html,'color')??'#314d53',fontWeight:weight??'normal',fontStyle:cssValue(html,'font-style')??'normal',textDecoration:cssValue(html,'text-decoration')??'none',textAlign:cssValue(html,'text-align')??'center',verticalAlign:label?.graphic?.Text?.valign??'middle',textPosition:['left','right'].includes(position)?position:['above','below'].includes(vertical)?vertical:'inside',lockAspectRatio:!!raw.lockAspectRatio,lockShape:!!raw.lockShape,link:raw.gluffy?.link??'',note:raw.gluffy?.note??''};
  const result={...defaults,...Object.fromEntries(Object.entries(custom).filter(([name])=>Object.hasOwn(defaults,name)))};
  // Connector editing and rendering use the native radius, including a sharp
  // default. A stale generic style hint must not override it when copying styles.
  result.textBackground=textBackground(raw);
  if(raw.graphic?.type==='Line')result.cornerRadius=connectorCornerRadius(native.cornerRadius);
  for(const name of ['fill','stroke','textColor']){try{safeColor(result[name]);}catch{result[name]=name==='fill'?'#ffffff':name==='stroke'?'#334155':'#314d53';}}
  if(typeof result.fontFamily!=='string'||! /^[\w\s,.-]{1,100}$/.test(result.fontFamily))result.fontFamily='Arial';
  for(const [name,min,max,fallback]of [['fontSize',1,512,16],['strokeWidth',0,1000,2],['opacity',0,1,1],['cornerRadius',0,1000,4]])result[name]=Math.min(max,Math.max(min,n(result[name],fallback)));
  for(const [name,values]of Object.entries({dash:['solid','dash','dashed','dot','dotted','dashdot','none'],fontWeight:['normal','bold','100','200','300','400','500','600','700','800','900'],fontStyle:['normal','italic'],textDecoration:['none','underline','line-through','underline line-through'],textAlign:['left','center','right','justify'],verticalAlign:['top','middle','bottom'],textPosition:['inside','above','below','left','right','none']}))if(!values.includes(String(result[name])))result[name]=values[0];
  try{safeUrl(result.link);}catch{result.link='';}result.note=typeof result.note==='string'?result.note.slice(0,4000):'';return result;
}
function formatLabelHTML(source,patch) {
  const inline={};
  for(const name of ['fontFamily','fontSize'])if(patch[name]!=null)inline[name]=patch[name];
  if(patch.textColor!=null)inline.color=patch.textColor;
  if(patch.fontWeight!=null)inline.bold=patch.fontWeight==='bold'||Number(patch.fontWeight)>=600;
  if(patch.fontStyle!=null)inline.italic=patch.fontStyle==='italic';
  if(patch.textDecoration!=null){inline.underline=patch.textDecoration.includes('underline');inline.strike=patch.textDecoration.includes('line-through');}
  const length=parseRichText(source).reduce((sum,run)=>sum+(run.break?0:run.text.length),0);
  let html=Object.keys(inline).length?formatRichTextRange(source,0,length,inline):sanitizeRichText(source);
  if(patch.textAlign!=null){
    // Work only on canonical tag attributes, never literal label text.
    html=html.replace(/style="([^"]*)"/g,(_,css)=>`style="${css.replace(/text-align:(?:left|center|right|justify);?/g,`text-align:${patch.textAlign};`)}"`)
      .replace(/<p(?: style="[^"]*")?>/g,`<p style="text-align:${patch.textAlign};">`);
  }
  return html;
}
export function setObjectStyles(doc,ids,patch={}) {
  return applyObjectStyles(doc,ids,patch);
}
// Replacing several labels is destructive and must be an explicit caller action.
// Group containers never imply consent to replace their descendants' labels.
export function replaceObjectLabels(doc,ids,text) {
  return applyObjectStyles(doc,ids,{text},{replaceLabels:true});
}
function applyObjectStyles(doc,ids,patch={}, {replaceLabels=false}={}) {
  if(!Object.keys(patch).length)return;
  return transaction(doc,d=>{
    const allowLocked=Object.keys(patch).every(k=>k==='lockShape'),roots=selection(d,ids,{allowLocked,deep:!allowLocked}),allowed=new Set(['text','fill','stroke','strokeWidth','opacity','dash','dropShadow','gradient','cornerRadius','fontFamily','fontSize','textColor','textBackground','fontWeight','fontStyle','textDecoration','textAlign','verticalAlign','textPosition','lockAspectRatio','lockShape']);
    if(patch.text!=null&&roots.some(e=>ownGroup(e.raw)))throw new Error('Select individual objects to replace their labels, not a group.');
    if(patch.text!=null&&roots.length>1&&!replaceLabels)throw new Error('Use Replace selected labels to change several labels together.');
    for(const name of Object.keys(patch))if(!allowed.has(name))throw new Error(`Unsupported style property: ${name}.`);
    for(const name of ['fill','stroke','textColor'])if(patch[name]!=null)safeColor(patch[name]);
    if(patch.textBackground!=null)checkedTextBackground(patch.textBackground);
    for(const name of ['strokeWidth','fontSize','cornerRadius'])if(patch[name]!=null)finite(patch[name],name,{min:name==='fontSize'?1:0,max:name==='fontSize'?512:1000});
    if(patch.opacity!=null)finite(patch.opacity,'Opacity',{min:0,max:1});
    for(const name of ['gradient','dropShadow','lockShape','lockAspectRatio'])if(patch[name]!=null&&typeof patch[name]!=='boolean')throw new Error(`${name} must be true or false.`);
    if(patch.fontFamily!=null&&(typeof patch.fontFamily!=='string'||! /^[\w\s,.-]{1,100}$/.test(patch.fontFamily)))throw new Error('Choose a safe font family.');
    for(const [name,values]of Object.entries({dash:['solid','dash','dashed','dot','dotted','dashdot','none'],fontWeight:['normal','bold','100','200','300','400','500','600','700','800','900'],fontStyle:['normal','italic'],textDecoration:['none','underline','line-through','underline line-through'],textAlign:['left','center','right','justify'],verticalAlign:['top','middle','bottom'],textPosition:['inside','above','below','left','right','none']}))if(patch[name]!=null&&!values.includes(String(patch[name])))throw new Error(`Choose a valid ${name}.`);
    if(patch.text!=null&&(typeof patch.text!=='string'||patch.text.length>100000))throw new Error('Text must be a string up to 100,000 characters.');
    const textKeys=['text','fontFamily','fontSize','textColor','textBackground','fontWeight','fontStyle','textDecoration','textAlign','verticalAlign','textPosition'];
    const targets=allowLocked?roots.map(e=>e.raw):roots.flatMap(e=>ownGroup(e.raw)?entries(d).filter(c=>c.ancestors.includes(e.raw)&&!ownGroup(c.raw)&&!(c.parent?.graphic?.type==='Shape'&&c.raw.graphic?.type==='Text')).map(c=>c.raw):[e.raw]);
    const allocate=allocator(d);
    for(const raw of targets){const style=objectStyle(raw),merged={...style,...patch},native=raw.graphic?.Shape??raw.graphic?.Line??raw.graphic?.Svg??raw.graphic?.Image;
      if(native)for(const [name,nativeName]of Object.entries({fill:'fillColor',stroke:'strokeColor',strokeWidth:'strokeWidth',opacity:'opacity',dash:'dashStyle',dropShadow:'dropShadow',gradient:'gradient',cornerRadius:'cornerRadius'}))if(patch[name]!=null)native[nativeName]=patch[name];
      if(raw.gluffy!=null&&!record(raw.gluffy))throw new Error('This object has conflicting preserved Gluffy metadata.');raw.gluffy??={};if(raw.gluffy.style!=null&&!record(raw.gluffy.style))throw new Error('This object has conflicting preserved style metadata.');raw.gluffy.style={...(record(raw.gluffy.style)?raw.gluffy.style:{}),...Object.fromEntries(Object.entries(patch).filter(([name])=>!['text','textBackground','link','note','lockShape','lockAspectRatio'].includes(name)))};
      if(roots.some(e=>e.raw===raw)){if(patch.lockShape!=null)raw.lockShape=!!patch.lockShape;if(patch.lockAspectRatio!=null)raw.lockAspectRatio=!!patch.lockAspectRatio;}
      if(textKeys.some(name=>patch[name]!=null)){
        let label=textObject(raw);
        if(label&&locked(d,label))throw new Error('The text object is locked.');
        if(!label){label={id:allocate(),x:2,y:0,width:Math.max(1,n(raw.width,160)-4),height:n(raw.height,80),rotation:0,order:'auto',graphic:{type:'Text',Text:{type:'fixed'}}};raw.children??=[];raw.children.push(label);}
        const nativeText=label.graphic.Text;
        if(patch.textBackground!=null)for(const target of textLabels(raw))writeTextBackground(target,patch.textBackground);
        if(patch.text!=null){
          let content=escapeHTML(patch.text).replace(/\n/g,'<br/>');
          if(merged.link)content=`<a href="${escapeHTML(safeUrl(merged.link))}">${content}</a>`;
          nativeText.html=`<p style="text-align:${merged.textAlign};"><span style="font-family:${escapeHTML(merged.fontFamily)};font-size:${merged.fontSize}px;color:${merged.textColor};font-weight:${merged.fontWeight};font-style:${merged.fontStyle};text-decoration:${merged.textDecoration};white-space:pre-wrap;">${content}</span></p>`;
        }else if(textKeys.some(name=>!['text','textBackground','verticalAlign','textPosition'].includes(name)&&patch[name]!=null))nativeText.html=formatLabelHTML(nativeText.html??'',patch);
        if(patch.verticalAlign!=null)nativeText.valign=patch.verticalAlign;
        if(patch.textPosition!=null){nativeText.hposition=['left','right'].includes(patch.textPosition)?patch.textPosition:'none';nativeText.vposition=['above','below'].includes(patch.textPosition)?patch.textPosition:'none';}
      }
    }
    for(const e of roots){if(patch.lockShape!=null)e.raw.lockShape=!!patch.lockShape;if(patch.lockAspectRatio!=null)e.raw.lockAspectRatio=!!patch.lockAspectRatio;}
  });
}
// This deliberately small rich-text vocabulary can be rendered without accepting
// imported links, arbitrary CSS, or browser event attributes.
function safeRichText(html) {
  if(typeof html!=='string'||html.length>100000)throw new Error('Rich text must be HTML up to 100,000 characters.');
  const stack=[],tags=new Set(['p','span','strong','em','u','br']);
  let result='',cursor=0;
  for(const match of html.matchAll(/<[^>]*>/g)){
    const text=html.slice(cursor,match.index);if(text.includes('<'))throw new Error('Invalid rich text markup.');result+=text;cursor=match.index+match[0].length;
    const parsed=match[0].match(/^<(\/)?([a-z]+)(\s+style=(?:"([^"]*)"|'([^']*)'))?\s*(\/)?\s*>$/i);
    if(!parsed||!tags.has(parsed[2].toLowerCase()))throw new Error('Rich text supports p, span, strong, em, u and br only.');
    const [,closing,rawTag,,doubleStyle,singleStyle,selfClosing]=parsed,tag=rawTag.toLowerCase(),style=doubleStyle??singleStyle;
    if(closing){if(style||selfClosing||stack.pop()!==tag)throw new Error('Rich text tags must be correctly nested.');result+=`</${tag}>`;continue;}
    const declarations=[];
    if(style!=null)for(const declaration of style.split(';').filter(s=>s.trim())){
      const pair=declaration.match(/^\s*([a-z-]+)\s*:\s*([^:]+?)\s*$/i);if(!pair)throw new Error('Invalid rich text style.');
      const name=pair[1].toLowerCase(),value=pair[2];
      if(name==='color'||name==='background-color')safeColor(value);
      else if(name==='font-family'){if(!/^[\w\s,.-]{1,100}$/.test(value))throw new Error('Invalid rich text font.');}
      else if(name==='font-size'){if(!/^(?:\d+(?:\.\d+)?)px$/.test(value)||parseFloat(value)<1||parseFloat(value)>512)throw new Error('Invalid rich text size.');}
      else {const allowed={'font-weight':['normal','bold','100','200','300','400','500','600','700','800','900'],'font-style':['normal','italic'],'text-decoration':['none','underline','line-through'],'text-align':['left','center','right','justify'],'white-space':['normal','pre-wrap']};if(!allowed[name]?.includes(value))throw new Error('Unsupported rich text style.');}
      declarations.push(`${name}:${value}`);
    }
    if(selfClosing&&tag!=='br')throw new Error('Only br may be self-closing.');
    result+=`<${tag}${declarations.length?` style="${escapeHTML(declarations.join(';'))}"`:''}${tag==='br'?'/':''}>`;
    if(tag!=='br')stack.push(tag);
  }
  const tail=html.slice(cursor);if(tail.includes('<')||stack.length)throw new Error('Rich text tags must be correctly nested.');return result+tail;
}
export function setObjectRichText(doc,id,html) {
  const safe=safeRichText(html);
  return transaction(doc,d=>{
    const [selected]=selection(d,[id]);if(ownGroup(selected.raw)||kind(d,selected.raw)==='line')throw new Error('Select a shape or text object to edit its label.');
    let label=textObject(selected.raw);
    if(!label){label={id:allocator(d)(),x:2,y:0,width:Math.max(1,n(selected.raw.width,160)-4),height:n(selected.raw.height,80),rotation:0,order:'auto',graphic:{type:'Text',Text:{type:'fixed'}}};selected.raw.children??=[];selected.raw.children.push(label);}
    if(locked(d,label))throw new Error('The text object is locked.');
    label.graphic.Text.html=safe;
  });
}
export function listLayers(doc) {return clone(doc.stage.layers??[]).sort((a,b)=>n(a.order)-n(b.order));}
function layer(doc,id){const l=doc.stage.layers?.find(l=>same(l.guid,id));if(!l)throw new Error('That layer no longer exists.');return l;}
export function addLayer(doc,name='New layer') {return transaction(doc,d=>{if(typeof name!=='string'||!name.trim()||name.length>120)throw new Error('Enter a layer name up to 120 characters.');d.stage.layers??=[];let i=1;while(d.stage.layers.some(l=>l.guid===`gluffy-layer-${i}`))i++;d.stage.layers.forEach(l=>l.active=false);const guid=`gluffy-layer-${i}`;d.stage.layers.push({guid,name:name.trim(),order:d.stage.layers.length,active:true,visible:true,locked:false});return guid;});}
export function duplicateLayer(doc,id,name) {
  return transaction(doc,d=>{
    const source=layer(d,id),title=name??`${source.name||'Layer'} copy`;
    if(typeof title!=='string'||!title.trim()||title.length>120)throw new Error('Enter a layer name up to 120 characters.');
    if(source.locked)throw new Error('Unlock the source layer before duplicating it.');
    const roots=d.stage.objects.filter(object=>same(object.layerId,id));
    const payload=clipboardPayload(d,roots.map(object=>object.id));
    let index=1;while(d.stage.layers.some(existing=>existing.guid===`gluffy-layer-${index}`))index++;
    const guid=`gluffy-layer-${index}`;
    d.stage.layers.forEach(existing=>existing.active=false);
    d.stage.layers.push({...clone(source),guid,name:title.trim(),order:d.stage.layers.length,active:true,locked:false});
    if(roots.length)pastePayload(d,payload,{offset:0});
    return guid;
  });
}
export function renameLayer(doc,id,name){return setLayerProperties(doc,id,{name});}
export function setLayerProperties(doc,id,patch={}) {return transaction(doc,d=>{const target=layer(d,id);for(const name of Object.keys(patch))if(!['name','visible','locked','active'].includes(name))throw new Error('Unsupported layer property.');if(patch.name!=null&&(typeof patch.name!=='string'||!patch.name.trim()||patch.name.length>120))throw new Error('Enter a layer name up to 120 characters.');if(patch.active===true)d.stage.layers.forEach(l=>l.active=false);for(const [name,value]of Object.entries(patch))target[name]=name==='name'?value.trim():!!value;if(!d.stage.layers.some(l=>l.active))target.active=true;});}
export function moveToLayer(doc,ids,id){return transaction(doc,d=>{const target=layer(d,id);if(target.locked)throw new Error('The destination layer is locked.');const roots=selection(d,ids),wanted=descendantIds(d,roots);for(const e of entries(d))if(wanted.has(key(e.raw.id)))e.raw.layerId=target.guid;});}
export function reorderLayer(doc,id,toIndex){return transaction(doc,d=>{const target=layer(d,id),layers=[...d.stage.layers].sort((a,b)=>n(a.order)-n(b.order));if(!Number.isInteger(toIndex)||toIndex<0||toIndex>=layers.length)throw new Error('Choose a valid layer position.');layers.splice(layers.indexOf(target),1);layers.splice(toIndex,0,target);layers.forEach((l,i)=>l.order=i);d.stage.layers=layers;});}
export function deleteLayer(doc,id,{moveTo}={}) {
  return transaction(doc,d=>{
    const target=layer(d,id);
    if(d.stage.layers.length<=1)throw new Error('Keep at least one layer in the diagram.');
    if(target.locked)throw new Error('Unlock the layer before deleting it.');
    // Removed interactive actions are preserved as inert metadata, not dependencies.
    const destination=moveTo?layer(d,moveTo):d.stage.layers.find(l=>l!==target&&!l.locked);
    if(!destination||destination===target||destination.locked)throw new Error('Choose an unlocked destination layer.');
    for(const e of entries(d))if(e.raw.layerId===target.guid){checkEntry(d,e,{deep:false});e.raw.layerId=destination.guid;}
    d.stage.layers.splice(d.stage.layers.indexOf(target),1);
    if(target.active){d.stage.layers.forEach(l=>l.active=false);destination.active=true;}
    d.stage.layers.forEach((l,i)=>l.order=i);
  });
}
export function setPageProperties(doc,patch={}){return transaction(doc,d=>{for(const name of Object.keys(patch))if(!['width','height','background','gridOn','snapToGrid','drawingGuidesOn','gridSize','autoFit','orientation'].includes(name))throw new Error('Unsupported page property.');for(const name of ['width','height','gridSize'])if(patch[name]!=null)finite(patch[name],name,{positive:true});if(patch.background!=null)safeColor(patch.background);if(patch.orientation!=null&&!['portrait','landscape'].includes(patch.orientation))throw new Error('Choose portrait or landscape orientation.');for(const [name,value]of Object.entries(patch))d.stage[name]=['gridOn','snapToGrid','drawingGuidesOn','autoFit'].includes(name)?!!value:value;});}
