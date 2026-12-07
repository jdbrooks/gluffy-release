/** Bounded, render-only crossing bridges. Never changes document path data. */
import { connectorParts, connectorPartsPath } from './connectors.js';

export const LINE_HOP_LIMITS=Object.freeze({lines:2048,pointsPerLine:512,segments:4096,checks:250000,hops:512,maxRadius:24});
const EPS=1e-7;
const cross=(ax,ay,bx,by)=>ax*by-ay*bx;
function invisibleStroke(value) {
  const color=String(value).toLowerCase().trim();
  if(['none','transparent'].includes(color))return true;
  if(/^#[\da-f]{4}$/.test(color))return color.endsWith('0');
  if(/^#[\da-f]{8}$/.test(color))return color.endsWith('00');
  const rgba=color.match(/^(?:rgba|hsla)\([^,]+,[^,]+,[^,]+,\s*([\d.]+)%?\s*\)$/);
  return !!rgba&&Number(rgba[1])===0;
}
const sweep=segment=>segment.dx>EPS||(Math.abs(segment.dx)<=EPS&&segment.dy<0)?1:0;
const width=view=>Number.isFinite(view.strokeWidth)?Math.max(0,Math.min(100,view.strokeWidth)):2;
const offset=(segment,distance)=>[segment.from[0]+segment.dx*distance/segment.length,segment.from[1]+segment.dy*distance/segment.length];
function supported(view) {
  const native=view.raw?.graphic?.Line?.interpolationType;
  return ['straight','orthogonal'].includes(view.route)&&!view.outOfRange&&!view.approximate&&
    (native==null||['linear','orthogonal'].includes(native))&&width(view)>0&&
    !invisibleStroke(view.stroke)&&
    Array.isArray(view.points)&&view.points.length>=2&&view.points.length<=LINE_HOP_LIMITS.pointsPerLine;
}
function crossing(a,b) {
  const denominator=cross(a.dx,a.dy,b.dx,b.dy),sine=Math.abs(denominator)/(a.length*b.length);
  // Near-parallel crossings need oversized jumps and are ambiguous visually.
  if(sine<.5)return null;
  const x=b.from[0]-a.from[0],y=b.from[1]-a.from[1];
  const t=cross(x,y,b.dx,b.dy)/denominator,u=cross(x,y,a.dx,a.dy)/denominator;
  if(t<=0||t>=1||u<=0||u>=1)return null; // No endpoint joins or overlaps.
  const radius=Math.max(6,(a.width+b.width)/2/sine+3);
  if(radius>LINE_HOP_LIMITS.maxRadius)return null;
  const at=t*a.length,under=u*b.length,guard=2*radius+2;
  if(at<guard+a.startGuard||a.length-at<guard+a.endGuard||under<guard+b.startGuard||b.length-under<guard+b.endGuard)return null;
  // An earlier jump has already replaced this part of the under-line.
  if(b.hops.some(hop=>Math.abs(hop.at-under)<hop.radius+2*radius+2)||b.cuts.some(cut=>Math.abs(cut.at-under)<cut.radius+2*radius+2))return null;
  // The under-line meets the bridge's semicircle one radius from its center.
  // Remove only that small projected interval, not the original control path.
  const normal=sweep(a)?[a.dy,-a.dx]:[-a.dy,a.dx];
  const side=normal[0]*b.dx+normal[1]*b.dy>=0?1:-1;
  return {at,radius,under:b,underAt:under,side,cutRadius:(a.width+b.width)/2+2};
}
/** Views must be visible, in back-to-front paint order. Only later opted-in
 * connectors hop. On scene budget exhaustion the entire scene stays ordinary. */
export function lineHopPaths(views) {
  const paths=new Map();
  if(!Array.isArray(views)||views.length>LINE_HOP_LIMITS.lines||!views.some(view=>view?.lineHop==='arc'))return paths;
  const lines=[];let segmentCount=0;
  for(const view of views){
    if(!view||!supported(view))continue;
    let parts;try{parts=connectorParts(view);}catch{continue;}
    const segments=[];
    for(const part of parts){
      if(part.type!=='line')continue;
      const dx=part.to[0]-part.from[0],dy=part.to[1]-part.from[1],length=Math.hypot(dx,dy);
      if(length<EPS)continue;
      segments.push({...part,dx,dy,length,width:width(view),hops:[],cuts:[],startGuard:0,endGuard:0});
    }
    if(segments.length){
      if(view.startArrow&&view.startArrow!=='none')segments[0].startGuard=14*width(view);
      if(view.endArrow&&view.endArrow!=='none')segments.at(-1).endGuard=14*width(view);
    }
    segmentCount+=segments.length;
    if(segmentCount>LINE_HOP_LIMITS.segments)return new Map();
    lines.push({view,parts,segments});
  }
  const allSegments=lines.flatMap(line=>line.segments);
  let checks=0,hopCount=0;
  for(let index=0;index<lines.length;index++){
    const line=lines[index];if(line.view.lineHop!=='arc')continue;
    for(const segment of line.segments){
      const candidates=[];
      for(let earlier=0;earlier<index;earlier++)for(const under of lines[earlier].segments){
        if(++checks>LINE_HOP_LIMITS.checks)return new Map();
        const hop=crossing(segment,under);if(hop)candidates.push(hop);
      }
      candidates.sort((a,b)=>a.at-b.at||b.radius-a.radius);
      // Coincident crossings share one bridge. Nearby distinct crossings stay
      // ordinary as a whole: one bridge could otherwise intersect its neighbor.
      const groups=[];
      for(const candidate of candidates){
        const last=groups.at(-1),end=candidate.at+candidate.radius+2;
        if(last&&candidate.at-candidate.radius<last.end){last.hops.push(candidate);last.end=Math.max(last.end,end);}
        else groups.push({hops:[candidate],end});
      }
      for(const group of groups){
        const first=group.hops[0],radius=Math.max(...group.hops.map(hop=>hop.radius));
        if(group.hops.some(hop=>Math.abs(hop.at-first.at)>EPS||Math.min(hop.underAt-hop.under.startGuard,hop.under.length-hop.underAt-hop.under.endGuard)<2*radius+2))continue;
        const center=offset(segment,first.at),crossed=new Set(group.hops.map(hop=>hop.under));let crowded=false;
        // Do not introduce a new collision with a nearby leg, including a line
        // painted later. Tight crossing clusters deliberately remain unchanged.
        for(const other of allSegments){
          if(++checks>LINE_HOP_LIMITS.checks)return new Map();
          if(other===segment||crossed.has(other))continue;
          const t=Math.max(0,Math.min(1,((center[0]-other.from[0])*other.dx+(center[1]-other.from[1])*other.dy)/(other.length*other.length)));
          if(Math.hypot(center[0]-other.from[0]-t*other.dx,center[1]-other.from[1]-t*other.dy)<radius+(segment.width+other.width)/2+2){crowded=true;break;}
        }
        if(crowded)continue;
        if(++hopCount>LINE_HOP_LIMITS.hops)return new Map();
        segment.hops.push({at:first.at,radius});
        for(const hop of group.hops)hop.under.cuts.push({at:hop.underAt+hop.side*radius,radius:hop.cutRadius});
      }
    }
  }
  for(const line of lines){
    if(!line.segments.some(segment=>segment.hops.length||segment.cuts.length))continue;
    const byPart=new Map(line.segments.map(segment=>[segment.to,segment])),output=[];
    for(const part of line.parts){
      const segment=part.type==='line'?byPart.get(part.to):null;
      if(segment){
        const cuts=[];
        for(const cut of segment.cuts.sort((a,b)=>a.at-b.at)){
          const start=cut.at-cut.radius,end=cut.at+cut.radius,last=cuts.at(-1);
          if(last&&start<=last.end)last.end=Math.max(last.end,end);else cuts.push({start,end,type:'cut'});
        }
        const events=[...cuts,...segment.hops.map(hop=>({start:hop.at-hop.radius,end:hop.at+hop.radius,type:'hop',radius:hop.radius}))].sort((a,b)=>a.start-b.start);
        for(const event of events){
          const from=offset(segment,event.start),to=offset(segment,event.end);
          output.push({type:'line',to:from},event.type==='cut'?{type:'move',to}:{type:'arc',to,radius:event.radius,sweep:sweep(segment)});
        }
      }
      output.push(part);
    }
    paths.set(String(line.view.id),connectorPartsPath(output));
  }
  return paths;
}
