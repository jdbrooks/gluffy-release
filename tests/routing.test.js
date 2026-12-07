import test from 'node:test';
import assert from 'node:assert/strict';
import {createDocument,addShape,serializeDocument,parseDocument} from '../src/document.js';
import {connectShapes,getConnector,setConnectorOptions,updateAttachedConnectors,refreshAutomaticConnectors,obstacleGeometryKey,moveConnectorPoint} from '../src/connectors.js';
import {moveObjects,resizeObject,rotateObjects} from '../src/operations.js';
import {avoidObstacles,segmentCrossesBox,ROUTING_LIMITS} from '../src/routing.js';
const raw=(d,id)=>d.stage.objects.find(o=>o.id===id);
const points=(d,id)=>getConnector(d,id).points;
function scene(block=true){const d=createDocument(),a=addShape(d,'rect',{x:0,y:100,width:80,height:60}),b=addShape(d,'rect',{x:400,y:100,width:80,height:60}),c=block?addShape(d,'rect',{x:180,y:80,width:100,height:100}):null;const id=connectShapes(d,a,b,{startPort:'right',endPort:'left'});return{d,a,b,c,id};}
function clear(path,box){for(let i=1;i<path.length;i++)assert.equal(segmentCrossesBox(path[i-1],path[i],box),false,JSON.stringify(path));}
function rightAngles(path){assert.ok(path.length>=2);for(let i=1;i<path.length;i++)assert.ok(Math.abs(path[i][0]-path[i-1][0])<1e-6||Math.abs(path[i][1]-path[i-1][1])<1e-6);assert.ok(path.flat().every(Number.isFinite));}
const box=(r,padding=0)=>({left:r.x-padding,right:r.x+r.width+padding,top:r.y-padding,bottom:r.y+r.height+padding});

test('automatic orthogonal route clears a blocking shape with padding and native anchors',()=>{
 const {d,a,b,c,id}=scene();const p=points(d,id);rightAngles(p);clear(p,box(raw(d,c),12));assert.deepEqual(p[0],[80,130]);assert.deepEqual(p.at(-1),[400,130]);
 assert.equal(getConnector(d,id).startNodeId,a);assert.equal(getConnector(d,id).endNodeId,b);assert.equal(raw(d,id).graphic.Line.interpolationType,'orthogonal');
});
test('multiple obstructions produce deterministic routes without modifying obstacles',()=>{
 const {d,a,b,c,id}=scene();raw(d,c).y=30;raw(d,c).height=180;const extra=addShape(d,'rect',{x:300,y:180,width:50,height:100});
 const originals=[structuredClone(raw(d,c)),structuredClone(raw(d,extra))];refreshAutomaticConnectors(d);const first=points(d,id);clear(first,box(raw(d,c),12));clear(first,box(raw(d,extra),12));
 for(let i=0;i<5;i++){refreshAutomaticConnectors(d);assert.deepEqual(points(d,id),first);}assert.deepEqual([raw(d,c),raw(d,extra)],originals);
});
test('moving an unrelated obstacle onto and off the line reroutes automatically',()=>{
 const {d,c,id}=scene();moveObjects(d,[c],0,250);const straight=points(d,id);assert.ok(straight.every(p=>p[1]===130));moveObjects(d,[c],0,-250);assert.notDeepEqual(points(d,id),straight);clear(points(d,id),box(raw(d,c),12));
});
test('obstacle resize and rotation update paths without moving attached endpoints',()=>{
 const {d,c,id}=scene();const endpoints=[points(d,id)[0],points(d,id).at(-1)];resizeObject(d,c,{x:160,y:60,width:140,height:140});clear(points(d,id),box(raw(d,c),12));rotateObjects(d,[c],45);rightAngles(points(d,id));assert.deepEqual([points(d,id)[0],points(d,id).at(-1)],endpoints);
 const r=raw(d,c),extent=(r.width+r.height)/Math.sqrt(2),center=[r.x+r.width/2,r.y+r.height/2];clear(points(d,id),{left:center[0]-extent/2,top:center[1]-extent/2,right:center[0]+extent/2,bottom:center[1]+extent/2});
});
test('moving endpoints still avoids obstacles and preserves native extensions',()=>{
 const {d,a,c,id}=scene();raw(d,id).vendor={opaque:true};raw(d,id).graphic.Line.vendor={unknown:['keep']};moveObjects(d,[a],0,-30);rightAngles(points(d,id));clear(points(d,id),box(raw(d,c),12));assert.deepEqual(raw(d,id).vendor,{opaque:true});assert.deepEqual(raw(d,id).graphic.Line.vendor,{unknown:['keep']});
});
test('rotated endpoints escape their conservative bounds before turning',()=>{
 const {d,a,b,c,id}=scene();raw(d,a).rotation=45;raw(d,b).rotation=-30;updateAttachedConnectors(d,[a,b]);rightAngles(points(d,id));clear(points(d,id),box(raw(d,c),12));const p=points(d,id);assert.ok(p[1][0]>p[0][0]);assert.ok(p.at(-2)[0]<p.at(-1)[0]);
});
test('hidden objects and hidden layers are not routing obstacles',()=>{
 const {d,c,id}=scene();raw(d,c).hidden=true;refreshAutomaticConnectors(d);assert.ok(points(d,id).every(p=>p[1]===130));raw(d,c).hidden=false;raw(d,c).layerId='hidden';d.stage.layers.push({guid:'hidden',visible:false});refreshAutomaticConnectors(d);assert.ok(points(d,id).every(p=>p[1]===130));d.stage.layers.at(-1).visible=true;refreshAutomaticConnectors(d);clear(points(d,id),box(raw(d,c),12));
});
test('locked unrelated shapes still obstruct routes, while locked lines remain unchanged',()=>{
 const {d,c,id}=scene();raw(d,c).lockShape=true;refreshAutomaticConnectors(d);clear(points(d,id),box(raw(d,c),12));raw(d,id).lockShape=true;const before=structuredClone(raw(d,id));raw(d,c).y=400;refreshAutomaticConnectors(d);assert.deepEqual(raw(d,id),before);
});
test('manual routes and native imported bends stay byte-for-byte unchanged on obstacle moves',()=>{
 for(const imported of [false,true]){const {d,c,id}=scene();if(imported)delete raw(d,id).gluffyConnector;else setConnectorOptions(d,id,{manual:true});const before=structuredClone(raw(d,id));moveObjects(d,[c],0,20);assert.deepEqual(raw(d,id),before);}
});
test('dragging a generated bend switches to manual; explicit automatic routing resets it',()=>{
 const {d,c,id}=scene();moveConnectorPoint(d,id,1,120,220);assert.equal(getConnector(d,id).manual,true);const manual=structuredClone(raw(d,id));moveObjects(d,[c],0,20);assert.deepEqual(raw(d,id),manual);setConnectorOptions(d,id,{route:'orthogonal',manual:false});assert.equal(getConnector(d,id).manual,false);clear(points(d,id),box(raw(d,c),12));
});
test('straight and curved connectors do not opt into obstacle routing',()=>{
 for(const route of ['straight','curved']){const {d,c,id}=scene();setConnectorOptions(d,id,{route});const before=structuredClone(raw(d,id));moveObjects(d,[c],0,20);assert.deepEqual(raw(d,id),before);}
});
test('generated routes and unknown native fields survive exact native JSON round-trip',()=>{
 const {d,id}=scene();raw(d,id).vendor={unknown:[1,2,3]};const saved=serializeDocument(d),reopened=parseDocument(saved);assert.equal(serializeDocument(reopened),saved);assert.deepEqual(points(reopened,id),points(d,id));assert.equal(getConnector(reopened,id).manual,false);
});
test('stale or malformed unrelated auto lines never block scene editing or partially mutate',()=>{
 for(const corrupt of [line=>line.constraints.startConstraint.StartPositionConstraint.nodeId=99999,line=>line.gluffyConnector.startPort={px:99,py:0},line=>line.constraints='bad']){
  const {d,c,id}=scene();corrupt(raw(d,id));const before=structuredClone(raw(d,id));assert.doesNotThrow(()=>moveObjects(d,[c],0,20));assert.deepEqual(raw(d,id),before);
 }
});
test('native two-point orthogonal routes remain automatic across repeated endpoint moves',()=>{
 const {d,a,id}=scene(false);delete raw(d,id).gluffyConnector;raw(d,id).graphic.Line.controlPath=[[0,0],[320,0]];updateAttachedConnectors(d,[a]);assert.equal(raw(d,id).gluffyConnector.manual,false);moveObjects(d,[a],0,50);assert.equal(getConnector(d,id).manual,false);rightAngles(points(d,id));
});
test('group children obstruct in world coordinates and hidden ancestors hide their obstacles',()=>{
 const {d,c,id}=scene();const obstacle=raw(d,c);d.stage.objects=d.stage.objects.filter(o=>o!==obstacle);obstacle.x=10;obstacle.y=10;d.stage.objects.push({id:999,x:170,y:70,width:120,height:120,uid:'gluffy:object/shape.basic.basic_v1.default.group',children:[obstacle]});refreshAutomaticConnectors(d);clear(points(d,id),{left:180,top:80,right:280,bottom:180});d.stage.objects.at(-1).hidden=true;refreshAutomaticConnectors(d);assert.ok(points(d,id).every(p=>p[1]===130));
});
test('large empty supported group containers do not trap connectors between their children',()=>{
 const {d,a,b,id}=scene(false);const children=d.stage.objects.filter(o=>o.id===a||o.id===b);d.stage.objects=d.stage.objects.filter(o=>!children.includes(o));d.stage.objects.push({id:999,x:0,y:0,width:1000,height:1000,uid:'gluffy:object/shape.basic.basic_v1.default.group',children});refreshAutomaticConnectors(d);assert.ok(points(d,id).every(p=>p[1]===130));
});
test('groups used as endpoints exclude their children and route to the group boundary',()=>{
 const {d,a,c}=scene();const child=raw(d,a);d.stage.objects=d.stage.objects.filter(o=>o!==child);d.stage.objects.push({id:999,x:0,y:70,width:120,height:120,uid:'gluffy:object/shape.basic.basic_v1.default.group',children:[{...child,x:10,y:10,children:[]}]});const b=d.stage.objects.find(o=>o.id!==c&&o.graphic?.type==='Shape');const id=connectShapes(d,999,b.id,{startPort:'right',endPort:'left'});assert.deepEqual(points(d,id)[0],[120,130]);clear(points(d,id),box(raw(d,c),12));
});
test('geometry signature detects transforms, visibility and automatic clearance but ignores colors and path points',()=>{
 const {d,c,id}=scene();const k=obstacleGeometryKey(d);raw(d,c).graphic.Shape.strokeColor='#000';raw(d,id).graphic.Line.controlPath.push([5,6]);assert.equal(obstacleGeometryKey(d),k);raw(d,id).graphic.Line.strokeWidth=20;assert.notEqual(obstacleGeometryKey(d),k);raw(d,id).graphic.Line.strokeWidth=2;raw(d,id).graphic.Line.cornerRadius=16;assert.notEqual(obstacleGeometryKey(d),k);raw(d,id).graphic.Line.cornerRadius=null;raw(d,c).x++;assert.notEqual(obstacleGeometryKey(d),k);raw(d,c).x--;raw(d,c).hidden=true;assert.notEqual(obstacleGeometryKey(d),k);
});
test('blocked endpoint exits fall back to finite legacy geometry without altering obstacles',()=>{
 const {d,a,b,id}=scene(false);addShape(d,'rect',{x:70,y:90,width:50,height:80});setConnectorOptions(d,id,{route:'orthogonal'});rightAngles(points(d,id));assert.deepEqual(points(d,id)[0],[80,130]);assert.deepEqual(points(d,id).at(-1),[400,130]);
});
test('bounded router returns null when local density or shared work budget is exhausted',()=>{
 const args={a:[0,0],b:[400,0],dirA:[1,0],dirB:[-1,0],fallback:[[0,0],[24,0],[376,0],[400,0]],boxes:[{left:100,right:300,top:-30,bottom:30}]};assert.equal(avoidObstacles({...args,budget:{remaining:0}}),null);
 const boxes=Array.from({length:ROUTING_LIMITS.obstacles+1},(_,i)=>({left:100+i/10,right:110+i/10,top:-30,bottom:30}));assert.equal(avoidObstacles({...args,boxes}),null);
});
test('large distant scenes keep simple clear routes without building an unbounded grid',()=>{
 const args={a:[0,0],b:[400,0],dirA:[1,0],dirB:[-1,0],fallback:[[0,0],[24,0],[376,0],[400,0]],boxes:Array.from({length:2000},(_,i)=>({left:i*10,right:i*10+5,top:1000,bottom:1005}))};const budget={remaining:ROUTING_LIMITS.batchChecks};assert.deepEqual(avoidObstacles({...args,budget}),args.fallback);assert.ok(budget.remaining>900000);
});
test('unresolvable wide walls return fallback instead of searching outside a bounded corridor',()=>{
 const args={a:[0,0],b:[400,0],dirA:[1,0],dirB:[-1,0],fallback:[[0,0],[24,0],[376,0],[400,0]],boxes:[{left:100,right:200,top:-1000,bottom:1000}]};assert.equal(avoidObstacles(args),null);
});
test('deterministic generated obstacle scenes either return safe orthogonal routes or bounded fallback',()=>{
 let seed=417;const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/2**32;};
 for(let run=0;run<80;run++){
  const boxes=Array.from({length:8},()=>{const x=60+random()*260,y=-80+random()*160;return{left:x,right:x+10+random()*35,top:y,bottom:y+10+random()*35};});
  const args={a:[0,0],b:[400,0],dirA:[1,0],dirB:[-1,0],fallback:[[0,0],[24,0],[376,0],[400,0]],boxes};const budget={remaining:ROUTING_LIMITS.batchChecks},result=avoidObstacles({...args,budget});assert.ok(budget.remaining>=ROUTING_LIMITS.batchChecks-ROUTING_LIMITS.checks-3);
  if(result){rightAngles(result);assert.deepEqual(result[0],args.a);assert.deepEqual(result.at(-1),args.b);for(const r of boxes)clear(result,r);assert.deepEqual(avoidObstacles(args),result);}
 }
});

test('scene preparation budget bounds early-blocked automatic line copies',()=>{
 const d=createDocument();d.stage.objects=Array.from({length:400},(_,i)=>({id:i+1,x:0,y:0,width:100,height:100,graphic:{type:'Shape',Shape:{}}}));
 for(let i=0;i<2000;i++)d.stage.objects.push({id:10000+i,x:0,y:0,graphic:{type:'Line',Line:{interpolationType:'orthogonal',controlPath:[[50,50],[200,50]]}},gluffyConnector:{route:'orthogonal',manual:false}});
 const original=globalThis.structuredClone;let copies=0;globalThis.structuredClone=value=>{copies++;return original(value);};try{refreshAutomaticConnectors(d);}finally{globalThis.structuredClone=original;}assert.ok(copies<=Math.ceil(ROUTING_LIMITS.batchChecks/(400*3))+1,`Only bounded preparation is allowed, copied ${copies}`);
});
test('invalid coordinates, directions and one-point fallback are refused by the pure router',()=>{
 const args={a:[0,0],b:[400,0],dirA:[1,0],dirB:[-1,0],fallback:[[0,0],[400,0]],boxes:[]};
 for(const invalid of [{a:[Infinity,0]},{b:[2e7,0]},{dirA:[1,1]},{dirB:[0,0]},{fallback:[[0,0]]}])assert.equal(avoidObstacles({...args,...invalid}),null);
});
test('unknown bounded objects act as obstacles without their data being changed',()=>{
 const {d,c,id}=scene();raw(d,c).graphic={type:'VendorShape',VendorShape:{opaque:'kept'}};const before=structuredClone(raw(d,c));setConnectorOptions(d,id,{route:'orthogonal'});clear(points(d,id),box(raw(d,c),12));assert.deepEqual(raw(d,c),before);
});
test('rounded automatic routes reserve radius and line-width clearance on an explicit style edit',()=>{
 const {d,c,id}=scene();setConnectorOptions(d,id,{cornerRadius:16,strokeWidth:8});clear(points(d,id),box(raw(d,c),12+4+16));assert.equal(raw(d,id).graphic.Line.cornerRadius,16);assert.equal(raw(d,id).graphic.Line.strokeWidth,8);
});

test('rounded routes reserve endpoint radius so later corners cannot cut back into their own shape',()=>{
 const d=createDocument(),a=addShape(d,'rect',{x:0,y:0,width:100,height:200}),b=addShape(d,'rect',{x:-400,y:0,width:100,height:200});
 const id=connectShapes(d,a,b,{startPort:'center',endPort:'left'});setConnectorOptions(d,id,{cornerRadius:100});const p=points(d,id);rightAngles(p);
 // Radius-expanded endpoint bounds also extend the finite search corridor.
 // Only the first escape segment may traverse the source's inflated box.
 for(let i=2;i<p.length;i++)assert.equal(segmentCrossesBox(p[i-1],p[i],{left:-112,right:212,top:-112,bottom:312}),false);
 assert.ok(p.some(point=>point[1]<=-112||point[1]>=312));
});
