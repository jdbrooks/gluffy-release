/** Safe connector geometry and editing. Raw native fields remain the source of truth.
 * Routing metadata and endpoint geometry use the native document contract.
 */
import { parseDocument, serializeDocument, listObjects, objectKind } from './document.js';
import { avoidObstacles, ROUTING_LIMITS } from './routing.js';

const record = value => !!value && typeof value === 'object' && !Array.isArray(value);
const same = (a, b) => a != null && b != null && String(a) === String(b);
const finite = (value, fallback = 0) => typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const ROUTES = new Set(['straight', 'orthogonal', 'curved']);
// Native v2 controlPath uses relative waypoints. The quadratic visual projection is approximate.
const NATIVE_INTERPOLATION = {straight:'linear',orthogonal:'orthogonal',curved:'quadratic'};
const ARROWS = ['none', 'triangle', 'open', 'diamond', 'circle', 'crow', 'bar'];
const SUPPORTED_INTERPOLATION = new Set(['linear', 'orthogonal', 'quadratic']);
const supportedGroup = raw => Array.isArray(raw?.children) && ((!raw.graphic && raw.uid === 'gluffy:object/shape.basic.basic_v1.default.group') || (raw.gluffy?.group === true && raw.graphic?.type === 'Group'));
// Numeric arrow values are retained for existing native v2 documents. Import mapping evidence is documented separately.
const NATIVE_ARROWS = [
  ['none',false,6], ['open',false,6], ['triangle',true,6], ['triangle',false,6],
  ['triangle',false,10], ['diamond',false,12], ['open',false,10], ['diamond',true,12],
  ['classic',true,6], ['er-zero-many',true,10], ['er-one-many',true,10],
  ['er-mandatory-one',true,10], ['er-one',true,10], ['er-zero-one',true,10],
  ['crow',true,10], ['circle',false,10], ['bar',false,6], ['triangle',true,6],
  ['classic',true,6], ['open-async',false,10]
];
const ARROW_IDS = {none:0,open:1,triangle:2,diamond:7,circle:15,crow:14,bar:16};
const I = [1, 0, 0, 1, 0, 0];
const mul = (a, b) => [a[0]*b[0]+a[2]*b[1], a[1]*b[0]+a[3]*b[1], a[0]*b[2]+a[2]*b[3], a[1]*b[2]+a[3]*b[3], a[0]*b[4]+a[2]*b[5]+a[4], a[1]*b[4]+a[3]*b[5]+a[5]];
const apply = (m, p) => [m[0]*p[0]+m[2]*p[1]+m[4], m[1]*p[0]+m[3]*p[1]+m[5]];
function inverse(m) {
  const d = m[0]*m[3]-m[1]*m[2];
  if (!Number.isFinite(d) || Math.abs(d) < 1e-10) throw new Error('This connector transform is not editable.');
  return [m[3]/d, -m[1]/d, -m[2]/d, m[0]/d, (m[2]*m[5]-m[3]*m[4])/d, (m[1]*m[4]-m[0]*m[5])/d];
}
function matrix(raw) {
  const a = finite(raw.rotation)*Math.PI/180, c = Math.cos(a), s = Math.sin(a);
  const cx = finite(raw.width)/2, cy = finite(raw.height)/2;
  return [c,s,-s,c,finite(raw.x)+cx-c*cx+s*cy,finite(raw.y)+cy-s*cx-c*cy];
}
function entries(doc) {
  const result = [];
  function walk(objects, parentMatrix = I, ancestors = []) {
    for (const raw of objects || []) {
      const transform = mul(parentMatrix, matrix(raw));
      result.push({ raw, matrix: transform, ancestors });
      if (Array.isArray(raw.children)) walk(raw.children, transform, [...ancestors, raw]);
    }
  }
  walk(doc.stage?.objects);
  return result;
}
function find(doc, id) {
  const entry = entries(doc).find(e => same(e.raw.id, id));
  if (!entry) throw new Error('That diagram object no longer exists.');
  return entry;
}
function locked(doc, entry) {
  return [...entry.ancestors, entry.raw].some(raw => raw.lockShape || doc.stage?.layers?.some(layer => layer.guid === raw.layerId && layer.locked));
}
function editable(doc, entry) {
  if (locked(doc, entry)) throw new Error('This connector or its layer is locked.');
  if (entry.ancestors.some(raw => !supportedGroup(raw))) {
    throw new Error('Connectors in an unsupported imported group are read-only.');
  }
}
function lineOf(entry) {
  const line = entry.raw.graphic?.type === 'Line' && entry.raw.graphic.Line;
  if (!record(line) || !Array.isArray(line.controlPath) || line.controlPath.length < 2 || !line.controlPath.every(p => Array.isArray(p) && p.length >= 2 && p.slice(0,2).every(Number.isFinite))) {
    throw new Error('This object is not a supported connector.');
  }
  return line;
}
function editableLine(doc, id) {
  const entry = find(doc, id); editable(doc, entry);
  const line = lineOf(entry);
  if (line.interpolationType && !SUPPORTED_INTERPOLATION.has(line.interpolationType)) throw new Error('This connector interpolation is preserved read-only.');
  return entry;
}
function transaction(doc, action) {
  const draft = parseDocument(serializeDocument(doc));
  const result = action(draft);
  serializeDocument(draft);
  for (const key of Object.keys(doc)) delete doc[key];
  // Object.assign treats an imported own "__proto__" key as a prototype setter.
  // Define own data properties so unknown JSON keys remain data, including it.
  Object.defineProperties(doc,Object.getOwnPropertyDescriptors(draft));
  return result;
}
function geometry(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > 1e7) throw new Error('Connector coordinates must be finite numbers within the editing range.');
  return value;
}
function metadata(raw) { return record(raw.gluffyConnector) ? raw.gluffyConnector : {}; }
function setMeta(raw, patch) { raw.gluffyConnector = { ...metadata(raw), ...patch }; }
// Existing cardinal and center names keep their original coordinates. New quarter
// points are normalized to the object, so resize/rotation and nested groups work.
const names = { top:[.5,0], right:[1,.5], bottom:[.5,1], left:[0,.5], center:[.5,.5],
  'top-left':[.25,0], 'top-right':[.75,0], 'right-top':[1,.25], 'right-bottom':[1,.75],
  'bottom-right':[.75,1], 'bottom-left':[.25,1], 'left-bottom':[0,.75], 'left-top':[0,.25] };
function port(port = 'auto', entry) {
  if (port === 'auto' || port == null) return 'auto';
  if (typeof port === 'string' && Object.hasOwn(names,port)) {
    let [px,py]=names[port];
    if (entry && port.includes('-')) {
      const kind=objectKind(entry.raw),dx=px-.5,dy=py-.5;
      // Additional points follow the actual ellipse/diamond outline, rather
      // than floating at the corners of the shape's rectangular bounding box.
      const scale=kind==='ellipse'?.5/Math.hypot(dx,dy):kind==='diamond'?.5/(Math.abs(dx)+Math.abs(dy)):1;
      px=.5+dx*scale;py=.5+dy*scale;
    }
    return {px,py,name:port};
  }
  if (record(port) && Number.isFinite(port.px) && Number.isFinite(port.py) && port.px >= 0 && port.px <= 1 && port.py >= 0 && port.py <= 1) return { px:port.px, py:port.py, name:typeof port.name === 'string' ? port.name : 'custom' };
  throw new Error('Choose a valid connector port.');
}
function position(entry, spec) { return apply(entry.matrix, [finite(entry.raw.width,120)*spec.px,finite(entry.raw.height,80)*spec.py]); }
function choosePort(entry, towards) {
  const center = position(entry,{px:.5,py:.5});
  let best = port('right'), distance = Infinity;
  for (const name of ['top','right','bottom','left']) {
    const spec = port(name), point = position(entry,spec);
    const distanceToTarget = Math.hypot(point[0]-towards[0],point[1]-towards[1]);
    // Prefer a port that points towards the destination, even on rotated shapes.
    const dot = (point[0]-center[0])*(towards[0]-point[0])+(point[1]-center[1])*(towards[1]-point[1]);
    const score = distanceToTarget + (dot < 0 ? 1e5 : 0);
    if (score < distance) { distance=score;best=spec; }
  }
  return best;
}
export function getPorts(doc, id) {
  const entry=find(doc,id);
  return Object.keys(names).map(name=>{const spec=port(name,entry),[x,y]=position(entry,spec);return {name,x,y,px:spec.px,py:spec.py};});
}
export function portPosition(doc,id,spec='auto',towards) {
  const entry=find(doc,id), parsed=port(spec,entry);
  return position(entry,parsed==='auto'?choosePort(entry,towards||[finite(entry.raw.x)+1000,finite(entry.raw.y)]):parsed);
}
function constraint(raw,end) {
  const name=end==='start'?'startConstraint':'endConstraint', type=end==='start'?'StartPositionConstraint':'EndPositionConstraint';
  return { name,type,value:raw.constraints?.[name]?.[type] };
}
function writeConstraint(raw,end,nodeId,spec) {
  const {name,type}=constraint(raw,end);
  raw.constraints ||= {constraints:[]};
  raw.constraints[name]={...raw.constraints[name],type,[type]:{...raw.constraints[name]?.[type],nodeId,px:spec.px,py:spec.py}};
}
function pointsOf(entry) { return lineOf(entry).controlPath.map(p=>apply(entry.matrix,p)); }
function writePoints(entry,points) {
  if (points.length<2 || points.length>10000) throw new Error('A connector needs between 2 and 10,000 points.');
  const inv=inverse(entry.matrix);
  lineOf(entry).controlPath=points.map(p=>apply(inv,[geometry(p[0]),geometry(p[1])]));
  if (!finite(entry.raw.rotation)) {
    entry.raw.width=Math.max(1,Math.max(...points.map(p=>p[0]))-Math.min(...points.map(p=>p[0])));
    entry.raw.height=Math.max(1,Math.max(...points.map(p=>p[1]))-Math.min(...points.map(p=>p[1])));
  }
}
export function arrowName(value) {
  if (typeof value==='string' && ARROWS.includes(value)) return value;
  return Number.isInteger(value)&&NATIVE_ARROWS[value]?NATIVE_ARROWS[value][0]:value==null?'none':'unknown';
}
function arrowValue(value) {
  const name=arrowName(value);
  if (name==='unknown') throw new Error('Choose a supported arrow style.');
  return Number.isInteger(value)?value:ARROW_IDS[name];
}
function setArrow(raw,end,value){const native=arrowValue(value);raw.graphic.Line[end+'Arrow']=native;setMeta(raw,{[end+'Arrow']:arrowName(native)});}
function arrowDescriptor(line,end){const id=line[end+'Arrow']??0,spec=NATIVE_ARROWS[id];return spec?{nativeId:id,shape:spec[0],filled:spec[1],size:spec[2]}:{nativeId:id,shape:'unknown',filled:false,size:6};}
function projectedArrow(raw,line,end){const own=metadata(raw)[end+'Arrow'];if(ARROWS.includes(own))return own;return arrowName(line[end+'Arrow']);}
function routeOf(raw,line) {
  const own=metadata(raw).route;
  if (ROUTES.has(own)) return own;
  return line.ortho||line.interpolationType==='orthogonal'?'orthogonal':line.interpolationType&&line.interpolationType!=='linear'?'curved':'straight';
}
function dashOf(line) {
  const dash=line.dashStyle;
  if (dash==='dash' || dash==='dashed') return {dash:'dash',dashArray:'8 5'};
  if (dash==='dot' || dash==='dotted') return {dash:'dot',dashArray:'2 4'};
  if (Array.isArray(dash)&&dash.length<20&&dash.every(n=>Number.isFinite(n)&&n>=0&&n<1000)) return {dash:'custom',dashArray:dash.join(' ')};
  return {dash:'solid',dashArray:''};
}
// Project only bounded numeric radii. Never normalize imported data on read.
export function connectorCornerRadius(value) { return Math.max(0,Math.min(1000,finite(value))); }
export function getConnector(doc,id) {
  const entry=entries(doc).find(e=>same(e.raw.id,id));
  if (!entry || entry.raw.graphic?.type!=='Line') return null;
  let line;try{line=lineOf(entry);}catch{return null;}
  let readOnly=false;try{editableLine(doc,id);}catch{readOnly=true;}
  const projected=pointsOf(entry),outOfRange=projected.some(p=>p.some(n=>!Number.isFinite(n)||Math.abs(n)>1e7));
  if(outOfRange)readOnly=true;
  const safeStroke=typeof line.strokeColor==='string'&&/^(?:#[\da-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%]+\)|[a-z]+)$/i.test(line.strokeColor)?line.strokeColor:'#64748b';
  const result={id:entry.raw.id,points:projected.map(p=>p.map(n=>Math.min(1e7,Math.max(-1e7,finite(n))))),route:routeOf(entry.raw,line),startArrow:projectedArrow(entry.raw,line,'start'),endArrow:projectedArrow(entry.raw,line,'end'),rawStartArrow:line.startArrow,rawEndArrow:line.endArrow,
    stroke:safeStroke,strokeWidth:Math.max(0,Math.min(100,finite(line.strokeWidth,2))),cornerRadius:connectorCornerRadius(line.cornerRadius),lineHop:metadata(entry.raw).lineHop==='arc'?'arc':'none',...dashOf(line),manual:metadata(entry.raw).manual===true||(metadata(entry.raw).manual!==false&&projected.length>2),readOnly,outOfRange,raw:entry.raw,
    approximate:!!line.interpolationType&&!['linear','orthogonal'].includes(line.interpolationType),startArrowStyle:arrowDescriptor(line,'start'),endArrowStyle:arrowDescriptor(line,'end'),startPort:metadata(entry.raw).startPort||'auto',endPort:metadata(entry.raw).endPort||'auto'};
  for(const end of ['start','end']){const c=constraint(entry.raw,end).value;if(c?.nodeId!=null)result[end+'NodeId']=c.nodeId;}
  return result;
}
function unique(points) { return points.filter((p,i)=>!i||Math.abs(p[0]-points[i-1][0])>.001||Math.abs(p[1]-points[i-1][1])>.001); }
// An edited orthogonal run can pass a junction and double back along the same
// segment. Remove only that dead-end tail, not outside routes or real corners.
// This is an edit-time operation: opening/styling imported geometry stays exact.
function withoutOvershootTails(points) {
  const result=[];
  const samePoint=(a,b)=>Math.abs(a[0]-b[0])<1e-7&&Math.abs(a[1]-b[1])<1e-7;
  for(const p of points){
    while(result.length>1){
      const a=result.at(-2),b=result.at(-1),axis=Math.abs(a[0]-b[0])<1e-7&&Math.abs(b[0]-p[0])<1e-7?1:Math.abs(a[1]-b[1])<1e-7&&Math.abs(b[1]-p[1])<1e-7?0:null;
      if(axis==null||(b[axis]-a[axis])*(p[axis]-b[axis])>=0)break;
      result.pop();
    }
    if(!result.length||!samePoint(result.at(-1),p))result.push(p);
  }
  return result.length>1?result:[points[0],points.at(-1)];
}
function direction(entry,spec) {
  const p=position(entry,spec),c=position(entry,{px:.5,py:.5});
  let dx=p[0]-c[0],dy=p[1]-c[1];
  const normal={top:[0,-1],right:[1,0],bottom:[0,1],left:[-1,0]}[spec.name?.split('-')[0]];
  if(normal){dx=entry.matrix[0]*normal[0]+entry.matrix[2]*normal[1];dy=entry.matrix[1]*normal[0]+entry.matrix[3]*normal[1];}
  return Math.abs(dx)>=Math.abs(dy)?[dx>=0?1:-1,0]:[0,dy>=0?1:-1];
}
function orthogonal(a,b,dirA,dirB) {
  const margin=24,sa=[a[0]+dirA[0]*margin,a[1]+dirA[1]*margin],sb=[b[0]+dirB[0]*margin,b[1]+dirB[1]*margin];
  let middle;
  if (dirA[0] && dirB[0]) {const x=(sa[0]+sb[0])/2;middle=[[x,sa[1]],[x,sb[1]]];}
  else if(dirA[1]&&dirB[1]){const y=(sa[1]+sb[1])/2;middle=[[sa[0],y],[sb[0],y]];}
  else middle=dirA[0]?[[sb[0],sa[1]]]:[[sa[0],sb[1]]];
  return unique([a,sa,...middle,sb,b]);
}
function attached(doc,entry,end,other,scene) {
  const c=constraint(entry.raw,end).value;
  if(c?.nodeId==null)return null;
  const target=scene?scene.byId.get(String(c.nodeId)):find(doc,c.nodeId),saved=metadata(entry.raw)[end+'Port'];
  if(!target)throw new Error('That diagram object no longer exists.');
  const spec=saved==='auto'?choosePort(target,other):saved?port(saved,target):port({px:finite(c.px,.5),py:finite(c.py,.5)});
  return {target,spec,point:position(target,spec),direction:direction(target,spec)};
}
function objectBox(entry) {
  const w=finite(entry.raw.width,120),h=finite(entry.raw.height,80);
  const points=[[0,0],[w,0],[w,h],[0,h]].map(p=>apply(entry.matrix,p));
  if(w<=0||h<=0||points.some(p=>p.some(n=>!Number.isFinite(n)||Math.abs(n)>1e7)))return null;
  return {raw:entry.raw,left:Math.min(...points.map(p=>p[0])),right:Math.max(...points.map(p=>p[0])),top:Math.min(...points.map(p=>p[1])),bottom:Math.max(...points.map(p=>p[1]))};
}
function routingScene(doc,all=entries(doc)) {
  const hidden=new Set(),hiddenLayers=new Set((doc.stage.layers||[]).filter(l=>l.visible===false).map(l=>l.guid)),boxes=[];
  let invalid=false;
  for(const entry of all){
    const raw=entry.raw;
    if(raw.hidden||hiddenLayers.has(raw.layerId)||entry.ancestors.some(a=>hidden.has(a))){hidden.add(raw);continue;}
    // Supported groups are empty containers. Their visible children are obstacles;
    // embedded shape labels are already covered by their owner's rectangle.
    if(raw.graphic?.type==='Line'||supportedGroup(raw)||(raw.graphic?.type==='Text'&&entry.ancestors.length&&!supportedGroup(entry.ancestors.at(-1))))continue;
    const box=objectBox(entry);if(box)boxes.push(box);else invalid=true;
  }
  return {byId:new Map(all.map(e=>[String(e.raw.id),e])),boxes,hidden,invalid,budget:{remaining:ROUTING_LIMITS.batchChecks}};
}
function automaticRoute(entry,start,end,a,b,fallback,scene) {
  if(scene.invalid||scene.budget.remaining<=0)return null;
  const excluded=new Set([...entry.ancestors,...(start?.target.ancestors||[]),...(end?.target.ancestors||[])]);
  const groupTargets=[start?.target,end?.target].filter(e=>e&&supportedGroup(e.raw));
  // Charge scene preparation as well as search. Otherwise an early blocked
  // escape could clone a huge scene for every line while spending one check.
  scene.budget.remaining-=scene.boxes.length*3+groupTargets.length*scene.byId.size;
  if(scene.budget.remaining<0)return null;
  for(const target of groupTargets)for(const candidate of scene.byId.values())if(candidate.ancestors.includes(target.raw))excluded.add(candidate.raw);
  const padding=12+Math.max(0,Math.min(100,finite(lineOf(entry).strokeWidth,2)))/2+connectorCornerRadius(lineOf(entry).cornerRadius);
  const boxes=[...scene.boxes,...groupTargets.map(objectBox).filter(Boolean)].filter(box=>!excluded.has(box.raw)).map(box=>{
    // Attached strokes necessarily overlap their own endpoint shape. Inflating
    // that shape by the full stroke width would prevent otherwise safe escapes.
    const gap=box.raw===start?.target.raw||box.raw===end?.target.raw?12+connectorCornerRadius(lineOf(entry).cornerRadius):padding;
    return {...box,left:box.left-gap,right:box.right+gap,top:box.top-gap,bottom:box.bottom+gap};
  });
  return avoidObstacles({a,b,dirA:start?.direction||[1,0],dirB:end?.direction||[-1,0],boxes,startBox:boxes.find(r=>r.raw===start?.target.raw),endBox:boxes.find(r=>r.raw===end?.target.raw),fallback,budget:scene.budget});
}
function reroute(doc,entry,scene=routingScene(doc),obstacleOnly=false) {
  const current=pointsOf(entry),route=routeOf(entry.raw,lineOf(entry)),meta=metadata(entry.raw);
  const start=attached(doc,entry,'start',current.at(-1),scene),end=attached(doc,entry,'end',current[0],scene);
  const a=start?.point||current[0],b=end?.point||current.at(-1);
  let points;
  // Imported waypoints may be intentional. Only an explicit auto-route choice
  // may discard them; unrelated style metadata must never erase native bends.
  const manual=meta.manual===true||(meta.manual!==false&&current.length>2);
  if(manual){points=current.map(p=>[...p]);points[0]=a;points[points.length-1]=b;
    if(route==='orthogonal'){
      if(points.length<4)points=orthogonal(a,b,start?.direction||[1,0],end?.direction||[-1,0]);
      else {const nearStart=points[1],nearEnd=points.at(-2);if(start?.direction[0])nearStart[1]=a[1];else nearStart[0]=a[0];if(end?.direction[0])nearEnd[1]=b[1];else nearEnd[0]=b[0];
        // Reconnect changed end stubs to the retained route with right-angle elbows.
        const fixed=[points[0]];for(let i=1;i<points.length;i++){const p=points[i],prev=fixed.at(-1);if(prev[0]!==p[0]&&prev[1]!==p[1])fixed.push([p[0],prev[1]]);fixed.push(p);}points=unique(fixed);}
    }
  } else if(route==='orthogonal'){
    const fallback=orthogonal(a,b,start?.direction||[1,0],end?.direction||[-1,0]);
    const routed=automaticRoute(entry,start,end,a,b,fallback,scene);
    if(obstacleOnly&&!routed)return;
    points=routed||fallback;
    // Once native two-point lines become automatic routes, don't mistake their
    // generated elbows for imported manual waypoints on the next endpoint move.
    setMeta(entry.raw,{manual:false});
  }
  else points=[a,b];
  for(const [name,value]of[['start',start],['end',end]])if(value)writeConstraint(entry.raw,name,value.target.raw.id,value.spec);
  writePoints(entry,route==='orthogonal'?withoutOvershootTails(points):points);
}
function allocate(doc) {
  const used=new Set(entries(doc).map(e=>String(e.raw.id)));let id=Number.isSafeInteger(doc.stage.nodeIndex)&&doc.stage.nodeIndex<Number.MAX_SAFE_INTEGER?Math.max(1,doc.stage.nodeIndex+1):1;
  while(used.has(String(id)))id=id===Number.MAX_SAFE_INTEGER?1:id+1;
  doc.stage.nodeIndex=id;return id;
}
function targetEntry(doc,id) {
  const entry=find(doc,id);editable(doc,entry);
  if(['Line','Text'].includes(entry.raw.graphic?.type))throw new Error('Connect two shapes, images, or groups.');
  const projection=listObjects(doc).find(o=>same(o.id,id));
  if(projection?.kind==='unsupported' && !supportedGroup(entry.raw))throw new Error('This unsupported object is preserved read-only.');
  if(supportedGroup(entry.raw)) {
    const all=entries(doc), projections=listObjects(doc);
    for(const child of all.filter(e=>e.ancestors.includes(entry.raw))) {
      // Shape labels are not independently editable group members. Their owner
      // is checked below; do not mistake its embedded Text for an imported group.
      const parent=child.ancestors.at(-1);
      if(child.raw.graphic?.type==='Text'&&parent&&!supportedGroup(parent)&&projections.some(o=>o.raw===parent&&o.kind!=='unsupported')){
        if(locked(doc,child))throw new Error('This connector or its layer is locked.');
        continue;
      }
      editable(doc,child);
      const view=projections.find(o=>same(o.id,child.raw.id));
      if(view?.kind==='unsupported' && !supportedGroup(child.raw))throw new Error('This group contains unsupported objects and is preserved read-only.');
    }
  }
  return entry;
}
export function connectShapes(doc,sourceId,targetId,options={}) {
  if(sourceId==null||targetId==null)throw new Error('Choose two shapes to connect.');
  return createConnector(doc,{nodeId:sourceId,port:options.startPort},{nodeId:targetId,port:options.endPort},{...options,route:options.route||'orthogonal'});
}
/** Create a native line with independently attached or free endpoints. */
export function createConnector(doc,start,end,options={}) {
  return transaction(doc,draft=>{
    if(start.nodeId!=null&&same(start.nodeId,end.nodeId))throw new Error('Choose two different shapes to connect.');
    const source=start.nodeId!=null?targetEntry(draft,start.nodeId):null,target=end.nodeId!=null?targetEntry(draft,end.nodeId):null,route=options.route||'straight';
    if(!ROUTES.has(route))throw new Error('Choose a supported connector route.');
    const free=endpoint=>{if(!Array.isArray(endpoint.point)||endpoint.point.length!==2)throw new Error('Choose a valid line endpoint.');return endpoint.point.map(geometry);};
    const sourceCenter=source?position(source,{px:.5,py:.5}):free(start),targetCenter=target?position(target,{px:.5,py:.5}):free(end);
    const sourcePort=source?port(start.port,source):'auto',targetPort=target?port(end.port,target):'auto';
    const sp=source?(sourcePort==='auto'?choosePort(source,targetCenter):sourcePort):'auto',tp=target?(targetPort==='auto'?choosePort(target,sourceCenter):targetPort):'auto';
    const a=source?position(source,sp):sourceCenter,b=target?position(target,tp):targetCenter,id=allocate(draft);
    const layer=draft.stage.layers?.find(l=>l.active)||draft.stage.layers?.find(l=>l.visible!==false&&!l.locked);
    if(layer?.locked||layer?.visible===false)throw new Error('Choose a visible, unlocked layer before adding a line.');
    const raw={id,x:a[0],y:a[1],width:Math.max(1,Math.abs(b[0]-a[0])),height:Math.max(1,Math.abs(b[1]-a[1])),rotation:0,
      uid:'gluffy:object/shape.basic.basic_v1.default.line',order:Math.max(-1,...draft.stage.objects.map(o=>finite(o.order,-1)))+1,layerId:layer?.guid,hidden:false,lockShape:false,children:[],
      graphic:{type:'Line',Line:{strokeWidth:2,strokeColor:'#64748b',fillColor:'none',dashStyle:null,startArrow:arrowValue(options.startArrow??'none'),endArrow:arrowValue(options.endArrow??'triangle'),startArrowRotation:'auto',endArrowRotation:'auto',ortho:route==='orthogonal',interpolationType:NATIVE_INTERPOLATION[route],cornerRadius:null,controlPath:[[0,0],[b[0]-a[0],b[1]-a[1]]],lockSegments:{}}},
      constraints:{constraints:[]},gluffyConnector:{route,manual:false,startPort:start.port||'auto',endPort:end.port||'auto',startArrow:arrowName(options.startArrow??'none'),endArrow:arrowName(options.endArrow??'triangle')}};
    if(source)writeConstraint(raw,'start',source.raw.id,sp);if(target)writeConstraint(raw,'end',target.raw.id,tp);draft.stage.objects.push(raw);reroute(draft,find(draft,id));return id;
  });
}
export function setConnectorOptions(doc,id,patch={}) {
  return transaction(doc,draft=>{
    const entry=editableLine(draft,id),line=lineOf(entry);
    if(patch.route!=null){if(!ROUTES.has(patch.route))throw new Error('Choose a supported connector route.');setMeta(entry.raw,{route:patch.route,manual:false});line.ortho=patch.route==='orthogonal';line.interpolationType=NATIVE_INTERPOLATION[patch.route];}
    for(const end of ['start','end']){
      if(patch[end+'Arrow']!=null)setArrow(entry.raw,end,patch[end+'Arrow']);
      if(patch[end+'Port']!=null){port(patch[end+'Port']);setMeta(entry.raw,{[end+'Port']:patch[end+'Port']});}
    }
    if(patch.dash!=null){if(!['solid','dash','dot'].includes(patch.dash))throw new Error('Choose a supported dash style.');line.dashStyle=patch.dash==='solid'?null:patch.dash;}
    if(patch.stroke!=null){if(typeof patch.stroke!=='string'||!/^(?:#[\da-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]+)$/i.test(patch.stroke))throw new Error('Choose a safe connector colour.');line.strokeColor=patch.stroke;}
    if(patch.strokeWidth!=null){if(geometry(patch.strokeWidth)<0||patch.strokeWidth>100)throw new Error('Connector width must be between 0 and 100.');line.strokeWidth=patch.strokeWidth;}
    if(patch.cornerRadius!=null){if(typeof patch.cornerRadius!=='number'||!Number.isFinite(patch.cornerRadius)||patch.cornerRadius<0||patch.cornerRadius>1000)throw new Error('Connector corner radius must be between 0 and 1000.');line.cornerRadius=patch.cornerRadius;}
    if(patch.lineHop!=null){if(!['none','arc'].includes(patch.lineHop))throw new Error('Choose a supported line hop.');setMeta(entry.raw,{lineHop:patch.lineHop});}
    if(patch.manual!=null)setMeta(entry.raw,{manual:!!patch.manual});
    if(['route','startPort','endPort','manual'].some(key=>patch[key]!=null)||((patch.cornerRadius!=null||patch.strokeWidth!=null)&&metadata(entry.raw).manual===false&&routeOf(entry.raw,line)==='orthogonal'))reroute(draft,entry);
  });
}
export function reconnectConnector(doc,id,end,nodeId,portName='auto') {
  if(!['start','end'].includes(end))throw new Error('Choose the start or end endpoint.');
  return transaction(doc,draft=>{
    const entry=editableLine(draft,id),target=targetEntry(draft,nodeId),points=pointsOf(entry),towards=end==='start'?points.at(-1):points[0];
    const parsed=port(portName,target),spec=parsed==='auto'?choosePort(target,towards):parsed;
    const other=constraint(entry.raw,end==='start'?'end':'start').value;
    if(other&&same(other.nodeId,nodeId))throw new Error('A connector must join different shapes.');
    writeConstraint(entry.raw,end,target.raw.id,spec);setMeta(entry.raw,{[end+'Port']:portName});reroute(draft,entry);
  });
}
export function detachConnectorEndpoint(doc,id,end) {
  if(!['start','end'].includes(end))throw new Error('Choose the start or end endpoint.');
  return transaction(doc,draft=>{const entry=editableLine(draft,id);const {name}=constraint(entry.raw,end);if(entry.raw.constraints)delete entry.raw.constraints[name];setMeta(entry.raw,{[end+'Port']:'auto'});});
}
export function updateAttachedConnectors(doc,ids) {
  const moved=ids==null?null:new Set((Array.isArray(ids)?ids:[ids]).map(String));
  return transaction(doc,draft=>{
    const all=entries(draft),scene=routingScene(draft,all);
    for(const entry of all){
      if(entry.raw.graphic?.type!=='Line')continue;
      const hit=['start','end'].some(end=>{const c=constraint(entry.raw,end).value;return c?.nodeId!=null&&(!moved||moved.has(String(c.nodeId)));});
      const auto=metadata(entry.raw).manual===false&&routeOf(entry.raw,entry.raw.graphic.Line||{})==='orthogonal';
      if(!hit&&(!auto||scene.hidden.has(entry.raw)||scene.budget.remaining<=0))continue;
      if(hit){editable(draft,entry);lineOf(entry);if(lineOf(entry).interpolationType&&!SUPPORTED_INTERPOLATION.has(lineOf(entry).interpolationType))throw new Error('This connector interpolation is preserved read-only.');}
      else {try{editable(draft,entry);lineOf(entry);if(lineOf(entry).interpolationType&&!SUPPORTED_INTERPOLATION.has(lineOf(entry).interpolationType))continue;}catch{continue;}}
      if(hit)reroute(draft,entry,scene);
      else {
        // Imported additive hints can contain stale targets or malformed ports.
        // Background reroutes must preserve that entire line on any failure.
        const candidate={...entry,raw:structuredClone(entry.raw)};
        try{reroute(draft,candidate,scene,true);}catch{continue;}
        for(const key of Object.keys(entry.raw))delete entry.raw[key];
        Object.defineProperties(entry.raw,Object.getOwnPropertyDescriptors(candidate.raw));
      }
    }
  });
}
/** Reconsider only explicitly automatic, editable lines after scene changes.
 * Unlike endpoint edits, an unrelated obstacle must never unlock or rewrite a
 * manual/imported/unsupported line, or prevent editing because a line is locked.
 */
export function refreshAutomaticConnectors(doc) { return updateAttachedConnectors(doc,[]); }
/** Geometry/automatic-clearance signature for editor insert/delete/visibility
 * and generic style changes. Imported manual connector styles stay untouched. */
export function obstacleGeometryKey(doc) {
  const walk=objects=>(objects||[]).map(raw=>raw.graphic?.type==='Line'
    ?metadata(raw).manual===false&&routeOf(raw,raw.graphic.Line||{})==='orthogonal'?[raw.id,'automatic-clearance',raw.graphic.Line?.strokeWidth,raw.graphic.Line?.cornerRadius]:null
    :[raw.id,raw.x,raw.y,raw.width,raw.height,raw.rotation,raw.hidden,raw.layerId,raw.graphic?.type,supportedGroup(raw),walk(raw.children)]).filter(Boolean);
  return JSON.stringify([(doc.stage.layers||[]).map(l=>[l.guid,l.visible]),walk(doc.stage.objects)]);
}
export function moveConnectorPoint(doc,id,index,x,y) {
  return transaction(doc,draft=>{
    const entry=editableLine(draft,id),points=pointsOf(entry);
    if(!Number.isInteger(index)||index<0||index>=points.length)throw new Error('Choose an existing connector point.');
    if((index===0&&constraint(entry.raw,'start').value?.nodeId!=null)||(index===points.length-1&&constraint(entry.raw,'end').value?.nodeId!=null))throw new Error('Detach or reconnect the attached endpoint before moving it.');
    points[index]=[geometry(x),geometry(y)];setMeta(entry.raw,{manual:true});
    if(routeOf(entry.raw,lineOf(entry))==='orthogonal'){
      if(index>0){const prev=points[index-1];if(index>1){if(points[index-2][0]===prev[0])prev[1]=y;else prev[0]=x;}}
      if(index<points.length-1){const next=points[index+1];if(index<points.length-2){if(points[index+2][0]===next[0])next[1]=y;else next[0]=x;}}
      const result=[points[0]];for(let i=1;i<points.length;i++){const p=points[i],a=result.at(-1);if(a[0]!==p[0]&&a[1]!==p[1])result.push([p[0],a[1]]);result.push(p);}writePoints(entry,withoutOvershootTails(unique(result)));
    } else writePoints(entry,points);
  });
}
export function addConnectorPoint(doc,id,index,x,y) {
  return transaction(doc,draft=>{const entry=editableLine(draft,id),points=pointsOf(entry);if(!Number.isInteger(index)||index<1||index>=points.length)throw new Error('Insert a bend between existing endpoints.');points.splice(index,0,[geometry(x),geometry(y)]);setMeta(entry.raw,{manual:true});writePoints(entry,points);if(routeOf(entry.raw,lineOf(entry))==='orthogonal')reroute(draft,entry);});
}
export function removeConnectorPoint(doc,id,index) {
  return transaction(doc,draft=>{const entry=editableLine(draft,id),points=pointsOf(entry);if(!Number.isInteger(index)||index<1||index>=points.length-1)throw new Error('Only interior bend points can be removed.');points.splice(index,1);setMeta(entry.raw,{manual:true});writePoints(entry,points);if(routeOf(entry.raw,lineOf(entry))==='orthogonal')reroute(draft,entry);});
}
/** SVG path from already projected safe numbers; never includes imported markup. */
export function connectorPath(view) { return connectorPartsPath(connectorParts(view)); }

/** Shared render geometry for connector strokes, labels and crossing bridges. */
export function connectorParts(view) {
  if(!view?.points?.length)return [];
  const p=view.points.map(point=>[geometry(point[0]),geometry(point[1])]);
  if(view.route!=='curved')return linearParts(p,view.route==='orthogonal'?connectorCornerRadius(view.cornerRadius):0);
  const parts=[{type:'move',to:p[0]}];
  if(p.length===2){const [a,b]=p,horizontal=Math.abs(b[0]-a[0])>=Math.abs(b[1]-a[1]),c=horizontal?(a[0]+b[0])/2:(a[1]+b[1])/2;
    parts.push({type:'cubic',from:a,c1:horizontal?[c,a[1]]:[a[0],c],c2:horizontal?[c,b[1]]:[b[0],c],to:b});
  }else for(let i=0;i<p.length-1;i++){const prev=p[Math.max(0,i-1)],a=p[i],b=p[i+1],next=p[Math.min(p.length-1,i+2)];parts.push({type:'cubic',from:a,c1:[a[0]+(b[0]-prev[0])/6,a[1]+(b[1]-prev[1])/6],c2:[b[0]-(next[0]-a[0])/6,b[1]-(next[1]-a[1])/6],to:b});}
  return parts;
}
export function connectorPartsPath(parts) {
  return parts.map((part,i)=>part.type==='move'?`${i?' ':''}M ${part.to[0]} ${part.to[1]}`:part.type==='line'?` L ${part.to[0]} ${part.to[1]}`:part.type==='cubic'?` C ${part.c1[0]} ${part.c1[1]}, ${part.c2[0]} ${part.c2[1]}, ${part.to[0]} ${part.to[1]}`:` A ${part.radius} ${part.radius} 0 0 ${part.sweep} ${part.to[0]} ${part.to[1]}`).join('');
}
function linearParts(points,radius) {
  if(!radius||points.length<3)return points.map((to,i)=>i?{type:'line',from:points[i-1],to}:{type:'move',to});
  // Work on the projection only. Redundant native waypoints and their extra
  // fields must survive saves and style edits exactly as imported.
  const p=[];
  for(const next of points){
    if(p.length&&next[0]===p.at(-1)[0]&&next[1]===p.at(-1)[1])continue;
    if(p.length>1){
      const a=p.at(-2),b=p.at(-1),ux=b[0]-a[0],uy=b[1]-a[1],vx=next[0]-b[0],vy=next[1]-b[1],length=Math.hypot(ux,uy)*Math.hypot(vx,vy);
      if(length>0&&(ux*vx+uy*vy)/length>1-1e-12)p.pop();
    }
    p.push(next);
  }
  const parts=[{type:'move',to:p[0]}];
  const line=to=>parts.push({type:'line',from:parts.at(-1).to,to});
  for(let i=1;i<p.length-1;i++){
    const a=p[i-1],b=p[i],c=p[i+1],ux=b[0]-a[0],uy=b[1]-a[1],vx=c[0]-b[0],vy=c[1]-b[1],incoming=Math.hypot(ux,uy),outgoing=Math.hypot(vx,vy);
    // Test the angle, not axis alignment: parent/connector rotation is already
    // included in these world coordinates. Leave non-right-angle bends alone.
    if(!incoming||!outgoing||Math.abs((ux*vx+uy*vy)/(incoming*outgoing))>1e-9){line(b);continue;}
    const r=Math.min(radius,incoming/2,outgoing/2),entry=[b[0]-ux/incoming*r,b[1]-uy/incoming*r],exit=[b[0]+vx/outgoing*r,b[1]+vy/outgoing*r],sweep=ux*vy-uy*vx>0?1:0;
    line(entry);parts.push({type:'arc',from:entry,to:exit,radius:r,sweep});
  }
  if(p.length>1)line(p.at(-1));
  return parts;
}
