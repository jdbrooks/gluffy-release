/** Independent connector text children. Anchor metadata is additive; imports
 * retain their original fields. Curves are sampled only for label placement. */
import { addShape, isObjectLocked, objectKind, parseDocument, plainText, serializeDocument } from './document.js';
import { connectorParts, getConnector } from './connectors.js';
import { writeTextBackground } from './text-background.js';
import { sanitizeRichText } from './richtext.js';

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const same = (a,b) => a != null && b != null && String(a) === String(b);
const bounded = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
const coordinate = value => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 1e7;
export function connectorLabels(view) {
  return (view?.raw?.children || []).filter(child => child.graphic?.type === 'Text' && record(child.graphic.Text)).map(raw => ({
    id:raw.id, raw, html:raw.graphic.Text.html || '', text:plainText(raw.graphic.Text.html),
    position:bounded(raw.gluffyConnectorLabel?.position) ? raw.gluffyConnectorLabel.position : .5,
    offsetX:coordinate(raw.gluffyConnectorLabel?.offset?.x) ? raw.gluffyConnectorLabel.offset.x : 0,
    offsetY:coordinate(raw.gluffyConnectorLabel?.offset?.y) ? raw.gluffyConnectorLabel.offset.y : 0,
  }));
}

function samples(view) {
  const parts = connectorParts(view), result = [];
  // Bound projection work for large imported paths. There is no model rewrite.
  const steps = Math.max(2, Math.min(32, Math.floor(20000 / Math.max(1, parts.length))));
  for (const part of parts) {
    if (part.type === 'move' || part.type === 'line') { result.push(part.to); continue; }
    if (part.type === 'cubic') {
      for (let i=1;i<=steps;i++) { const t=i/steps,u=1-t;result.push([0,1].map(k=>u*u*u*part.from[k]+3*u*u*t*part.c1[k]+3*u*t*t*part.c2[k]+t*t*t*part.to[k])); }
    } else if (part.type === 'arc') {
      const [a,b]=[part.from,part.to],dx=b[0]-a[0],dy=b[1]-a[1],center=part.sweep?[(a[0]+b[0]-dy)/2,(a[1]+b[1]+dx)/2]:[(a[0]+b[0]+dy)/2,(a[1]+b[1]-dx)/2],start=Math.atan2(a[1]-center[1],a[0]-center[0]);
      for(let i=1;i<=steps;i++){const angle=start+(part.sweep?1:-1)*Math.PI/2*i/steps;result.push([center[0]+part.radius*Math.cos(angle),center[1]+part.radius*Math.sin(angle)]);}
    }
  }
  return result;
}
function segments(view) {
  const points=samples(view),result=[];let total=0;
  for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],length=Math.hypot(b[0]-a[0],b[1]-a[1]);if(length){result.push({a,b,length,start:total});total+=length;}}
  return {points,segments:result,total};
}
export function connectorLabelPoint(view,position=.5) {
  const path=segments(view),distance=(bounded(position)?position:.5)*path.total;
  const segment=path.segments.find(s=>s.start+s.length>=distance)||path.segments.at(-1);
  if(!segment)return path.points[0]||[0,0];
  const t=(distance-segment.start)/segment.length;
  return segment.a.map((v,k)=>v+(segment.b[k]-v)*t);
}
export function connectorLabelPosition(view,point) {
  if(!Array.isArray(point)||point.length<2||!point.slice(0,2).every(Number.isFinite))return .5;
  const path=segments(view);let nearest=Infinity,position=.5;
  for(const s of path.segments){const dx=s.b[0]-s.a[0],dy=s.b[1]-s.a[1],t=Math.max(0,Math.min(1,((point[0]-s.a[0])*dx+(point[1]-s.a[1])*dy)/(s.length*s.length))),distance=Math.hypot(point[0]-s.a[0]-t*dx,point[1]-s.a[1]-t*dy);if(distance<nearest){nearest=distance;position=(s.start+t*s.length)/path.total;}}
  return position;
}

export function connectorLabelLocation(view,label) {
  const [x,y]=connectorLabelPoint(view,label.position);
  return [x+(coordinate(label.offsetX)?label.offsetX:0),y+(coordinate(label.offsetY)?label.offsetY:0)];
}

/** Move only anchor extension fields. Native coordinates, text and unknown
 * metadata are retained. Offsets are in canvas units and stay horizontal. */
export function moveConnectorLabel(doc,connectorId,labelId,point) {
  if(!Array.isArray(point)||point.length!==2||!point.every(coordinate))throw new Error('Label coordinates must be finite numbers within the editing range.');
  const draft=parseDocument(serializeDocument(doc)),view=getConnector(draft,connectorId);
  if(!view||view.readOnly||objectKind(view.raw)!=='line')throw new Error('This connector is preserved read-only.');
  const label=connectorLabels(view).find(item=>same(item.id,labelId));
  if(!label)throw new Error('This connector label no longer exists.');
  if(isObjectLocked(draft,label.raw))throw new Error('This connector label is locked.');
  if(label.raw.hidden||draft.stage.layers?.some(layer=>layer.guid===label.raw.layerId&&layer.visible===false))throw new Error('Show this connector label before moving it.');
  const metadata=label.raw.gluffyConnectorLabel;
  if(metadata!=null&&!record(metadata)||metadata?.offset!=null&&!record(metadata.offset))throw new Error('This label has conflicting preserved position metadata.');
  const current=connectorLabelLocation(view,label);
  if(current.every((value,index)=>Math.abs(value-point[index])<1e-9))return;
  const position=connectorLabelPosition(view,point),anchor=connectorLabelPoint(view,position),offset={x:point[0]-anchor[0],y:point[1]-anchor[1]};
  if(!Object.values(offset).every(coordinate))throw new Error('This label offset is outside the editing range.');
  label.raw.gluffyConnectorLabel={...metadata,position,offset:{...metadata?.offset,...offset}};
  serializeDocument(draft);
  for(const key of Object.keys(doc))delete doc[key];
  Object.defineProperties(doc,Object.getOwnPropertyDescriptors(draft));
}

/** Empty new text is a no-op. Existing empty labels retain metadata and identity. */
export function setConnectorLabel(doc,connectorId,{labelId=null,position=.5,html='',background,preserveText=false }={}) {
  if(!bounded(position))throw new Error('Choose a label position between the connector endpoints.');
  const safe=sanitizeRichText(html),draft=parseDocument(serializeDocument(doc)),view=getConnector(draft,connectorId);
  if(!view||view.readOnly||objectKind(view.raw)!=='line')throw new Error('This connector is preserved read-only.');
  let label=labelId==null?null:connectorLabels(view).find(item=>same(item.id,labelId))?.raw;
  if(labelId!=null&&!label)throw new Error('This connector label no longer exists.');
  if(label&&isObjectLocked(draft,label))throw new Error('This connector label is locked.');
  if(!label){
    if(!plainText(safe).trim())return null;
    const id=addShape(draft,'text',{text:'',width:180,height:50});label=draft.stage.objects.pop();
    if(label.id!==id)throw new Error('Could not allocate a connector label.');
    label.x=0;label.y=0;label.uid=null;label.order='auto';label.layerId=view.raw.layerId;
    label.gluffyConnectorLabel={position};view.raw.children??=[];view.raw.children.push(label);
  }
  if(!preserveText)label.graphic.Text.html=safe;
  if(background!=null)writeTextBackground(label,background);
  serializeDocument(draft);
  for(const key of Object.keys(doc))delete doc[key];
  Object.defineProperties(doc,Object.getOwnPropertyDescriptors(draft));
  return label.id;
}
