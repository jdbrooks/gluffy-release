import test from 'node:test';
import assert from 'node:assert/strict';
import {createDocument,addShape,updateObject,serializeDocument,parseDocument} from '../src/document.js';
import {connectShapes,getConnector,getPorts,portPosition,connectorPath,setConnectorOptions,reconnectConnector,detachConnectorEndpoint,moveConnectorPoint,addConnectorPoint,removeConnectorPoint,updateAttachedConnectors} from '../src/connectors.js';

function diagram(options={}){
  const doc=createDocument();
  const a=addShape(doc,'rect',{x:40,y:50,width:100,height:60,text:'Source'});
  const b=addShape(doc,'rect',{x:400,y:250,width:100,height:60,text:'Target'});
  const c=addShape(doc,'ellipse',{x:650,y:80,width:120,height:80,text:'Other'});
  const id=connectShapes(doc,a,b,options);
  return {doc,a,b,c,id};
}
const raw=(doc,id)=>doc.stage.objects.find(o=>String(o.id)===String(id));
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
function orthogonal(points){for(let i=1;i<points.length;i++)assert.ok(Math.abs(points[i][0]-points[i-1][0])<1e-6||Math.abs(points[i][1]-points[i-1][1])<1e-6,`Diagonal: ${JSON.stringify(points[i-1])} → ${JSON.stringify(points[i])}`);}

test('orthogonal connections use native constraints and right-angle segments',()=>{
  const {doc,a,b,id}=diagram();const view=getConnector(doc,id);
  assert.equal(view.route,'orthogonal');assert.equal(view.startNodeId,a);assert.equal(view.endNodeId,b);
  assert.equal(view.startArrow,'none');assert.equal(view.endArrow,'triangle');assert.equal(view.readOnly,false);
  orthogonal(view.points);assert.ok(view.points.length>=4);
  const reopened=parseDocument(serializeDocument(doc));assert.deepEqual(getConnector(reopened,id).points,view.points);
});
test('straight and curved routes generate safe usable SVG paths',()=>{
  const {doc,id}=diagram({route:'straight'});
  assert.equal(getConnector(doc,id).points.length,2);assert.match(connectorPath(getConnector(doc,id)),/^M [-\d.]+ [-\d.]+ L /);
  setConnectorOptions(doc,id,{route:'curved'});
  assert.match(connectorPath(getConnector(doc,id)),/ C /);
  assert.equal(raw(doc,id).graphic.Line.interpolationType,'quadratic');
  assert.equal(raw(doc,id).gluffyConnector.route,'curved');
  assert.throws(()=>connectorPath({route:'straight',points:[[0,0],[Infinity,1]]}),/finite/);
});
test('attachment ports follow rotated shape geometry',()=>{
  const {doc,a,id}=diagram({startPort:'right',endPort:'left'});
  raw(doc,a).rotation=90;updateAttachedConnectors(doc,[a]);
  const p=getConnector(doc,id).points[0];near(p[0],90);near(p[1],130);
  const right=getPorts(doc,a).find(p=>p.name==='right');near(right.x,90);near(right.y,130);
  orthogonal(getConnector(doc,id).points);
});
test('shape movement reroutes attached orthogonal connections without modifying unrelated metadata',()=>{
  const {doc,a,id}=diagram();raw(doc,id).vendor={opaque:['keep']};raw(doc,id).graphic.Line.vendor={keep:true};
  updateObject(doc,a,{x:80,y:70});updateAttachedConnectors(doc,[a]);
  const view=getConnector(doc,id);orthogonal(view.points);
  const location=portPosition(doc,a,view.startPort,view.points.at(-1));near(view.points[0][0],location[0]);near(view.points[0][1],location[1]);
  assert.deepEqual(raw(doc,id).vendor,{opaque:['keep']});assert.deepEqual(raw(doc,id).graphic.Line.vendor,{keep:true});
});
test('explicit reconnect updates only the selected native constraint',()=>{
  const {doc,a,c,id}=diagram({route:'straight'});
  raw(doc,id).constraints.endConstraint.vendor='keep';raw(doc,id).constraints.endConstraint.EndPositionConstraint.vendor=3;
  reconnectConnector(doc,id,'end',c,'top');
  const view=getConnector(doc,id);assert.equal(view.startNodeId,a);assert.equal(view.endNodeId,c);
  assert.deepEqual(view.points.at(-1),portPosition(doc,c,'top'));
  assert.equal(raw(doc,id).constraints.endConstraint.vendor,'keep');assert.equal(raw(doc,id).constraints.endConstraint.EndPositionConstraint.vendor,3);
});
test('attached endpoints require explicit detach or reconnect before a free drag',()=>{
  const {doc,id}=diagram({route:'straight'});const before=serializeDocument(doc);
  assert.throws(()=>moveConnectorPoint(doc,id,0,5,6),/Detach or reconnect/);assert.equal(serializeDocument(doc),before);
  detachConnectorEndpoint(doc,id,'start');moveConnectorPoint(doc,id,0,5,6);
  assert.equal(getConnector(doc,id).startNodeId,undefined);assert.deepEqual(getConnector(doc,id).points[0],[5,6]);
});
test('manual bends remain editable and preserve fixed outer endpoints',()=>{
  const {doc,id}=diagram({route:'straight'}),original=getConnector(doc,id).points;
  addConnectorPoint(doc,id,1,250,20);assert.equal(getConnector(doc,id).points.length,3);
  moveConnectorPoint(doc,id,1,260,40);assert.deepEqual(getConnector(doc,id).points[1],[260,40]);
  assert.deepEqual(getConnector(doc,id).points[0],original[0]);assert.deepEqual(getConnector(doc,id).points.at(-1),original.at(-1));
  removeConnectorPoint(doc,id,1);assert.equal(getConnector(doc,id).points.length,2);
  assert.throws(()=>removeConnectorPoint(doc,id,0),/interior/);
});
test('orthogonal bend dragging maintains right-angle segments',()=>{
  const {doc,id}=diagram();const view=getConnector(doc,id);
  moveConnectorPoint(doc,id,2,view.points[2][0]+30,view.points[2][1]+20);orthogonal(getConnector(doc,id).points);
  addConnectorPoint(doc,id,2,220,140);orthogonal(getConnector(doc,id).points);
  removeConnectorPoint(doc,id,2);orthogonal(getConnector(doc,id).points);
});
test('manual route follows moved endpoints without discarding its interior edits',()=>{
  const {doc,a,id}=diagram({route:'straight'});addConnectorPoint(doc,id,1,240,15);
  updateObject(doc,a,{x:70});updateAttachedConnectors(doc,[a]);
  assert.deepEqual(getConnector(doc,id).points[1],[240,15]);
});
test('route, ports, arrows, dash and line width survive native save/reopen',()=>{
  const {doc,id}=diagram();setConnectorOptions(doc,id,{route:'curved',startArrow:'circle',endArrow:'crow',dash:'dot',stroke:'#112233',strokeWidth:3,startPort:'bottom'});
  const view=getConnector(parseDocument(serializeDocument(doc)),id);
  assert.equal(view.route,'curved');assert.equal(view.startArrow,'circle');assert.equal(view.endArrow,'crow');assert.equal(view.dashArray,'2 4');assert.equal(view.stroke,'#112233');assert.equal(view.strokeWidth,3);
  assert.equal(raw(doc,id).graphic.Line.startArrow,15);assert.equal(raw(doc,id).graphic.Line.endArrow,14);
});
test('style-only edits do not reroute an imported control path',()=>{
  const {doc,id}=diagram({route:'straight'});delete raw(doc,id).gluffyConnector;
  raw(doc,id).graphic.Line.controlPath=[[0,0],[70,-30],[170,100],[300,190]];
  const before=structuredClone(raw(doc,id).graphic.Line.controlPath);
  setConnectorOptions(doc,id,{stroke:'#ff0000',dash:'dash'});
  assert.deepEqual(raw(doc,id).graphic.Line.controlPath,before);
});
test('native imported bends survive styling and later endpoint movement',()=>{
  const {doc,a,id}=diagram({route:'straight'});delete raw(doc,id).gluffyConnector;
  raw(doc,id).graphic.Line.controlPath=[[0,0],[70,-30],[170,100],[300,190]];
  const interior=getConnector(doc,id).points.slice(1,-1);
  setConnectorOptions(doc,id,{stroke:'#ff0000'});updateObject(doc,a,{x:65});updateAttachedConnectors(doc,[a]);
  assert.deepEqual(getConnector(doc,id).points.slice(1,-1),interior);
});
test('locked connector and locked layers reject operations transactionally',()=>{
  const {doc,a,id}=diagram();raw(doc,id).lockShape=true;
  for(const action of [()=>setConnectorOptions(doc,id,{route:'straight'}),()=>detachConnectorEndpoint(doc,id,'start'),()=>updateAttachedConnectors(doc,[a])]){
    const before=serializeDocument(doc);assert.throws(action,/locked/);assert.equal(serializeDocument(doc),before);
  }
  raw(doc,id).lockShape=false;doc.stage.layers[0].locked=true;
  assert.equal(getConnector(doc,id).readOnly,true);assert.throws(()=>setConnectorOptions(doc,id,{endArrow:'none'}),/locked/);
});
test('invalid edits leave the entire document unchanged',()=>{
  const {doc,a,id}=diagram();
  for(const action of [()=>setConnectorOptions(doc,id,{route:'evil'}),()=>setConnectorOptions(doc,id,{stroke:'url(https://example.com)'}),()=>setConnectorOptions(doc,id,{strokeWidth:-2}),()=>setConnectorOptions(doc,id,{startPort:{px:10,py:0}}),()=>connectShapes(doc,a,a),()=>reconnectConnector(doc,id,'start',9999)]){
    const before=serializeDocument(doc);assert.throws(action);assert.equal(serializeDocument(doc),before);
  }
});
test('unknown interpolation and native arrow enums are preserved without invented meaning',()=>{
  const {doc,id}=diagram({route:'straight'});delete raw(doc,id).gluffyConnector;raw(doc,id).graphic.Line.interpolationType='vendor-spline';raw(doc,id).graphic.Line.endArrow=100;
  const before=serializeDocument(doc),view=getConnector(doc,id);
  assert.equal(view.readOnly,true);assert.equal(view.endArrow,'unknown');assert.equal(view.approximate,true);
  assert.throws(()=>setConnectorOptions(doc,id,{stroke:'#ffffff'}),/interpolation/);assert.equal(serializeDocument(doc),before);
  assert.equal(getConnector(doc,doc.stage.objects[0].id),null);assert.equal(getConnector(doc,'missing'),null);
});
test('ports compose nested group translations and rotations',()=>{
  const doc=createDocument(),id=addShape(doc,'rect',{x:10,y:20,width:40,height:20});
  const child=doc.stage.objects.pop();doc.stage.objects.push({id:100,x:100,y:100,width:100,height:100,rotation:90,graphic:null,uid:'gluffy:object/shape.basic.basic_v1.default.group',children:[child]});
  const p=getPorts(doc,id).find(p=>p.name==='top');near(p.x,180);near(p.y,130);
});
test('unknown nested groups are read-only even when their line geometry is recognisable',()=>{
  const {doc,id}=diagram();const line=raw(doc,id);doc.stage.objects=doc.stage.objects.filter(o=>o!==line);doc.stage.objects.push({id:1000,x:0,y:0,graphic:{type:'ForeignGroup'},children:[line]});
  assert.equal(getConnector(doc,id).readOnly,true);assert.throws(()=>setConnectorOptions(doc,id,{route:'straight'}),/unsupported imported group/);
});
test('connector transactions preserve unknown own __proto__ fields without changing prototypes',()=>{
  const {doc,id}=diagram();Object.defineProperty(doc,'__proto__',{value:{vendor:'opaque'},enumerable:true,configurable:true,writable:true});
  const prototype=Object.getPrototypeOf(doc);setConnectorOptions(doc,id,{stroke:'#112233'});
  assert.equal(Object.getPrototypeOf(doc),prototype);assert.ok(Object.hasOwn(doc,'__proto__'));assert.deepEqual(doc.__proto__,{vendor:'opaque'});
  assert.deepEqual(JSON.parse(serializeDocument(doc)).__proto__,{vendor:'opaque'});
});
test('render projections never expose imported URL paints or unbounded coordinates',()=>{
  const {doc,id}=diagram();raw(doc,id).graphic.Line.strokeColor='url(https://example.com/x)';raw(doc,id).graphic.Line.controlPath[1]=[2e7,1e7];
  const original=serializeDocument(doc),view=getConnector(doc,id);
  assert.equal(view.stroke,'#64748b');assert.equal(view.readOnly,true);assert.equal(view.outOfRange,true);assert.ok(view.points.every(p=>p.every(n=>Math.abs(n)<=1e7)));assert.match(connectorPath(view),/^M /);assert.equal(serializeDocument(doc),original);
});
test('native arrow enums retain fill, size and relationship meaning',()=>{
  const {doc,id}=diagram();delete raw(doc,id).gluffyConnector;
  const line=raw(doc,id).graphic.Line;
  for(const [native,name]of[[0,'none'],[1,'open'],[2,'triangle'],[5,'diamond'],[7,'diamond'],[9,'er-zero-many'],[14,'crow'],[15,'circle'],[16,'bar'],[19,'open-async']]){
    line.endArrow=native;const view=getConnector(doc,id);assert.equal(view.endArrow,name);assert.equal(view.endArrowStyle.nativeId,native);
  }
  line.endArrow=3;assert.deepEqual(getConnector(doc,id).endArrowStyle,{nativeId:3,shape:'triangle',filled:false,size:6});
  line.endArrow=4;assert.equal(getConnector(doc,id).endArrowStyle.size,10);
  setConnectorOptions(doc,id,{startArrow:'open',endArrow:'diamond'});assert.equal(raw(doc,id).graphic.Line.startArrow,1);assert.equal(raw(doc,id).graphic.Line.endArrow,7);
  setConnectorOptions(doc,id,{endArrow:5});assert.equal(raw(doc,id).graphic.Line.endArrow,5);assert.equal(getConnector(doc,id).endArrowStyle.filled,false);
});
test('native orthogonal and quadratic interpolations have explicit safe projections',()=>{
  const {doc,id}=diagram();delete raw(doc,id).gluffyConnector;const line=raw(doc,id).graphic.Line;line.ortho=false;
  line.interpolationType='orthogonal';assert.equal(getConnector(doc,id).route,'orthogonal');assert.equal(getConnector(doc,id).readOnly,false);assert.equal(getConnector(doc,id).approximate,false);
  line.interpolationType='quadratic';assert.equal(getConnector(doc,id).route,'curved');assert.equal(getConnector(doc,id).readOnly,false);assert.equal(getConnector(doc,id).approximate,true);
  line.interpolationType='bezier';assert.equal(getConnector(doc,id).readOnly,true);
});
test('unknown Group graphics and unofficial group markers cannot grant edit access',()=>{
  for(const group of [{graphic:{type:'Group',Group:{}}},{graphic:{type:'Group',Group:{}},gluffyGroup:true},{graphic:null,gluffy:{group:true}}]){
    const {doc,id}=diagram();const line=raw(doc,id);doc.stage.objects=doc.stage.objects.filter(o=>o!==line);doc.stage.objects.push({id:1000,x:0,y:0,children:[line],...group});
    assert.equal(getConnector(doc,id).readOnly,true);assert.throws(()=>setConnectorOptions(doc,id,{stroke:'#123456'}),/unsupported imported group/);
  }
});

test('group connections allow supported shape labels but still reject locked or unsupported descendants atomically',async()=>{
 const {groupObjects}=await import('../src/operations.js');const doc=createDocument(),a=addShape(doc,'rect',{x:40,y:50,text:'Label A'}),b=addShape(doc,'ellipse',{x:200,y:50,text:'Label B'}),target=addShape(doc,'rect',{x:600,y:50,text:'Target'}),group=groupObjects(doc,[a,b]);const before=structuredClone(raw(doc,group));const id=connectShapes(doc,group,target,{startPort:'right',endPort:'left'});assert.equal(getConnector(doc,id).startNodeId,group);assert.deepEqual(raw(doc,group),before);
 const label=raw(doc,group).children[0].children[0];label.lockShape=true;let saved=serializeDocument(doc);assert.throws(()=>connectShapes(doc,group,target),/locked/);assert.equal(serializeDocument(doc),saved);label.lockShape=false;
 raw(doc,group).children.push({id:999,x:0,y:0,width:20,height:20,graphic:{type:'Mystery'},children:[]});saved=serializeDocument(doc);assert.throws(()=>connectShapes(doc,group,target),/unsupported/);assert.equal(serializeDocument(doc),saved);
});

test('twelve perimeter ports and a center preserve the original cardinal coordinates',()=>{
 const doc=createDocument(),id=addShape(doc,'rect',{x:100,y:200,width:200,height:80});const before=serializeDocument(doc),ports=getPorts(doc,id);
 assert.equal(ports.length,13);assert.equal(new Set(ports.map(p=>p.name)).size,13);
 for(const [name,expected]of Object.entries({top:[200,200],right:[300,240],bottom:[200,280],left:[100,240],center:[200,240],'top-left':[150,200],'right-bottom':[300,260],'bottom-right':[250,280],'left-top':[100,220]}))assert.deepEqual(portPosition(doc,id,name),expected);
 assert.equal(serializeDocument(doc),before,'Listing ports must never migrate or rewrite diagrams');
});

for(const kind of ['ellipse','diamond'])test(`additional ${kind} ports lie on the outline and keep normalized constraints after resize and rotation`,()=>{
 const doc=createDocument(),id=addShape(doc,kind,{x:100,y:200,width:200,height:80}),other=addShape(doc,'rect',{x:500,y:500});
 for(const p of getPorts(doc,id).filter(p=>p.name!=='center')){const dx=2*p.px-1,dy=2*p.py-1;near(kind==='ellipse'?dx*dx+dy*dy:Math.abs(dx)+Math.abs(dy),1);}
 const line=connectShapes(doc,id,other,{startPort:'right-top',endPort:'left-bottom',route:'straight'}),original=structuredClone(raw(doc,line).constraints.startConstraint);
 updateObject(doc,id,{x:200,y:300,width:320,height:160,rotation:45});updateAttachedConnectors(doc,[id]);
 getConnector(doc,line).points[0].forEach((value,i)=>near(value,portPosition(doc,id,'right-top')[i]));assert.deepEqual(raw(doc,line).constraints.startConstraint,original);
 const saved=parseDocument(serializeDocument(doc));assert.deepEqual(getConnector(saved,line).points,getConnector(doc,line).points);assert.equal(getConnector(saved,line).startPort,'right-top');
});

test('orthogonal quarter-point routes leave a wide rectangle through the selected side',()=>{
 const doc=createDocument(),a=addShape(doc,'rect',{x:100,y:200,width:400,height:80}),b=addShape(doc,'rect',{x:600,y:20});const line=connectShapes(doc,a,b,{startPort:'top-left',endPort:'bottom-right'}),points=getConnector(doc,line).points;
 assert.equal(points[0][0],points[1][0]);assert.ok(points[1][1]<points[0][1]);
});

function assertNoOrthogonalTails(points){
 for(let i=1;i<points.length-1;i++){
  const a=points[i-1],b=points[i],c=points[i+1];
  for(const axis of [0,1])if(a[1-axis]===b[1-axis]&&b[1-axis]===c[1-axis])assert.ok((b[axis]-a[axis])*(c[axis]-b[axis])>=0,`Backtracking tail: ${JSON.stringify([a,b,c])}`);
 }
}
test('orthogonal bend drags trim overshooting tails in both directions without moving endpoints',()=>{
 for(const [index,x,y]of[[2,300,400],[3,100,400],[2,300,-100],[3,500,-100]]){
  const {doc,a,b,id}=diagram({startPort:'right',endPort:'left'}),before=getConnector(doc,id);
  moveConnectorPoint(doc,id,index,x,y);const after=getConnector(doc,id);
  orthogonal(after.points);assertNoOrthogonalTails(after.points);assert.deepEqual(after.points[0],before.points[0]);assert.deepEqual(after.points.at(-1),before.points.at(-1));assert.equal(after.startNodeId,a);assert.equal(after.endNodeId,b);
 }
});
test('screenshot-shaped route loses only its two tails and retains the large manual detour',()=>{
 const doc=createDocument(),a=addShape(doc,'rect',{x:485,y:396,width:145,height:144}),b=addShape(doc,'rect',{x:903,y:578,width:205,height:108}),id=connectShapes(doc,a,b,{startPort:'right',endPort:'left'}),line=raw(doc,id);
 const points=[[630,468],[761,468],[761,690],[595,690],[704,690],[704,1010],[1049,1010],[1049,882],[797,882],[903,882],[903,632]];
 line.graphic.Line.controlPath=points.map(([x,y])=>[x-line.x,y-line.y]);line.gluffyConnector.manual=true;line.vendor={keep:true};line.graphic.Line.vendor={opaque:[1,2]};
 moveConnectorPoint(doc,id,6,1049,1010);
 const expected=points.filter((_,i)=>i!==3&&i!==8),after=getConnector(doc,id);
 assert.deepEqual(after.points,expected);assertNoOrthogonalTails(after.points);assert.deepEqual(raw(doc,id).vendor,{keep:true});assert.deepEqual(raw(doc,id).graphic.Line.vendor,{opaque:[1,2]});assert.equal(after.startNodeId,a);assert.equal(after.endNodeId,b);assert.equal(after.manual,true);
 assert.deepEqual(getConnector(parseDocument(serializeDocument(doc)),id).points,expected);
});
test('collapsed endpoint overshoots retain the exact free endpoint',()=>{
 const {doc,id}=diagram({route:'straight'});detachConnectorEndpoint(doc,id,'start');detachConnectorEndpoint(doc,id,'end');const line=raw(doc,id);
 line.graphic.Line.controlPath=[[0,0],[100,0],[200,0]];line.graphic.Line.interpolationType='orthogonal';line.gluffyConnector.route='orthogonal';line.gluffyConnector.manual=true;
 const origin=getConnector(doc,id).points[0];moveConnectorPoint(doc,id,2,origin[0]+50,origin[1]);const after=getConnector(doc,id);
 assert.deepEqual(after.points,[origin,[origin[0]+50,origin[1]]]);assert.equal(after.endNodeId,undefined);
});
test('existing imported overshoots are untouched by reading, styling or unrelated obstacle movement',()=>{
 const {doc,id,c}=diagram({route:'orthogonal'}),line=raw(doc,id);delete line.gluffyConnector;line.graphic.Line.controlPath=[[0,0],[100,0],[100,200],[100,100],[260,100],[260,200]];const points=structuredClone(line.graphic.Line.controlPath);
 const before=serializeDocument(doc);getConnector(doc,id);connectorPath(getConnector(doc,id));assert.equal(serializeDocument(doc),before);
 setConnectorOptions(doc,id,{stroke:'#123456'});updateObject(doc,c,{x:700});updateAttachedConnectors(doc,[c]);assert.deepEqual(raw(doc,id).graphic.Line.controlPath,points);
});
test('straight and curved manual backtracking geometry is not rewritten',()=>{
 for(const route of ['straight','curved']){
  const {doc,id}=diagram({route}),line=raw(doc,id);line.graphic.Line.controlPath=[[0,0],[100,0],[50,0],[260,200]];line.gluffyConnector.manual=true;
  const points=getConnector(doc,id).points;moveConnectorPoint(doc,id,1,...points[1]);assert.deepEqual(getConnector(doc,id).points,points);
 }
});

test('cascading collinear tails collapse without creating a shortcut across a real corner',()=>{
 const {doc,id}=diagram({startPort:'right',endPort:'left'}),line=raw(doc,id),points=[[140,80],[200,80],[300,80],[180,80],[240,80],[240,280],[400,280]];
 line.graphic.Line.controlPath=points.map(([x,y])=>[x-line.x,y-line.y]);line.gluffyConnector.manual=true;const constraints=structuredClone(line.constraints);
 moveConnectorPoint(doc,id,5,240,280);const after=getConnector(doc,id).points;
 assert.deepEqual(after,[[140,80],[180,80],[240,80],[240,280],[400,280]]);assert.deepEqual(raw(doc,id).constraints,constraints);assertNoOrthogonalTails(after);
});
