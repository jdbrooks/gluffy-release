import test from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, parseDocument, serializeDocument } from '../src/document.js';
import { connectorPath, connectorParts, connectorPartsPath, getConnector, setConnectorOptions } from '../src/connectors.js';
import { lineHopPaths, LINE_HOP_LIMITS } from '../src/line-hops.js';

const view=(id,points,options={})=>({id,points,route:'straight',stroke:'#334455',strokeWidth:2,lineHop:'arc',...options});
const vertical=(id,x,options={})=>view(id,[[x,-100],[x,100]],options);
const horizontal=(id,y=0,options={})=>view(id,[[-100,y],[100,y]],options);
const arcCount=path=>(path?.match(/ A /g)||[]).length;
function fixture(){
  const doc=createDocument();
  doc.stage.objects=[{id:1,x:0,y:0,width:200,height:1,rotation:0,order:1,layerId:doc.stage.layers[0].guid,
    uid:'gluffy:object/shape.basic.basic_v1.default.line',graphic:{type:'Line',Line:{controlPath:[[-100,0,'opaque'],[0,0],[100,0]],interpolationType:'linear',strokeWidth:2,startArrow:0,endArrow:0,hopType:99,vendor:{keep:true}}},gluffyConnector:{manual:true,unknown:['keep']},vendor:{opaque:true}}];
  return doc;
}

test('explicit option defaults off, changes only extension metadata and survives save/reopen',()=>{
  const doc=fixture(),before=structuredClone(doc);
  assert.equal(getConnector(doc,1).lineHop,'none');setConnectorOptions(doc,1,{lineHop:'arc'});
  before.stage.objects[0].gluffyConnector.lineHop='arc';assert.deepEqual(doc,before);
  const reopened=parseDocument(serializeDocument(doc));assert.deepEqual(reopened,doc);assert.equal(getConnector(reopened,1).lineHop,'arc');
  setConnectorOptions(doc,1,{lineHop:'none'});before.stage.objects[0].gluffyConnector.lineHop='none';assert.deepEqual(doc,before);
});
test('unknown imported hop metadata and native hop fields stay inert and preserved',()=>{
  for(const choice of ['vendor',true,{},[],null]){
    const doc=fixture();doc.stage.objects[0].gluffyConnector.lineHop=choice;const before=serializeDocument(doc);
    assert.equal(getConnector(doc,1).lineHop,'none');assert.equal(serializeDocument(doc),before);
  }
});
test('invalid hop edits are atomic and honor lock and unsupported-interpolation guards',()=>{
  for(const option of ['gap',1,true,{},[]]){
    const doc=fixture(),before=serializeDocument(doc);assert.throws(()=>setConnectorOptions(doc,1,{stroke:'#ff0000',lineHop:option}),/line hop/);assert.equal(serializeDocument(doc),before);
  }
  for(const mode of ['object','layer','interpolation']){
    const doc=fixture();if(mode==='object')doc.stage.objects[0].lockShape=true;else if(mode==='layer')doc.stage.layers[0].locked=true;else doc.stage.objects[0].graphic.Line.interpolationType='vendor';
    const before=serializeDocument(doc);assert.throws(()=>setConnectorOptions(doc,1,{lineHop:'arc'}),/locked|read-only/);assert.equal(serializeDocument(doc),before);
  }
});
test('only the front opted-in connector hops, without changing projections or path data',()=>{
  const views=[vertical(1,0),horizontal(2)],before=structuredClone(views),paths=lineHopPaths(views);
  assert.equal(paths.size,2);assert.equal(paths.get('1'),'M 0 -100 L 0 -10 M 0 -2 L 0 100');assert.equal(paths.get('2'),'M -100 0 L -6 0 A 6 6 0 0 1 6 0 L 100 0');assert.deepEqual(views,before);
  assert.equal(connectorPath(views[1]),'M -100 0 L 100 0');
  assert.equal(lineHopPaths([vertical(1,0),horizontal(2,0,{lineHop:'none'})]).size,0);
  assert.equal(lineHopPaths([horizontal(2),vertical(1,0)]).has('1'),true);
});
test('reversed and rotated segments get finite jumps with unchanged endpoints',()=>{
  for(const reversed of [false,true])for(const angle of [0,.4,Math.PI/2,Math.PI]){
    const rotate=([x,y])=>[x*Math.cos(angle)-y*Math.sin(angle),x*Math.sin(angle)+y*Math.cos(angle)];
    const a=vertical(1,0),b=horizontal(2);a.points=a.points.map(rotate);b.points=b.points.map(rotate);if(reversed)b.points.reverse();
    const path=lineHopPaths([a,b]).get('2');assert.equal(arcCount(path),1);assert.ok(path.startsWith(`M ${b.points[0][0]} ${b.points[0][1]}`));assert.ok(path.endsWith(` L ${b.points[1][0]} ${b.points[1][1]}`));assert.doesNotMatch(path,/NaN|Infinity/);
  }
});
test('rounded routes share exact corner geometry and only their straight legs hop',()=>{
  const a=view(1,[[50,-100],[50,100]]),b=view(2,[[0,0],[100,0],[100,100]],{route:'orthogonal',cornerRadius:12});
  const path=lineHopPaths([a,b]).get('2');assert.equal(arcCount(path),2);assert.match(path,/ L 88 0 A 12 12 0 0 1 100 12 L 100 100$/);assert.ok(Math.abs(Number(path.split(' L ')[1].split(' ')[0])-44)<1e-8);
  assert.equal(connectorPartsPath(connectorParts(b)),connectorPath(b));
  assert.equal(lineHopPaths([vertical(1,95),b]).size,0,'No invented crossing inside the rounded turn');
});
test('multiple crossings are ordered, and nearby or coincident jumps never overlap',()=>{
  const path=lineHopPaths([vertical(1,45),vertical(2,-40),vertical(3,-40),vertical(4,-35),horizontal(5)]).get('5');
  assert.equal(arcCount(path),1);assert.equal(path,'M -100 0 L 39 0 A 6 6 0 0 1 51 0 L 100 0');
  const coincident=lineHopPaths([vertical(1,0),vertical(2,0),horizontal(3)]);assert.equal(arcCount(coincident.get('3')),1);assert.equal(coincident.get('1'),coincident.get('2'));
});
test('no endpoint joins, overlaps, near-corner contacts, arrow collisions or shallow crossings',()=>{
  for(const a of [view(1,[[0,0],[0,100]]),view(1,[[-50,0],[50,0]]),vertical(1,96),view(1,[[-100,-10],[100,10]]),vertical(1,80)]){
    const b=horizontal(2,0,{endArrow:'triangle'});assert.equal(lineHopPaths([a,b]).size,0);
  }
});
test('a previously hopped section is not treated as an unchanged under-line',()=>{
  const a=vertical(1,0),b=horizontal(2),c=view(3,[[-100,-100],[100,100]]);
  const paths=lineHopPaths([a,b,c]);assert.equal(arcCount(paths.get('2')),0);assert.equal(arcCount(paths.get('3')),1,'Only the front line bridges coincident crossings');
});
test('curved, unknown, malformed, invisible and oversized lines are excluded safely',()=>{
  const variants=[{route:'curved'},{approximate:true},{outOfRange:true},{raw:{graphic:{Line:{interpolationType:'vendor'}}}},{strokeWidth:0},{stroke:'none'},{stroke:'transparent'},{stroke:'rgba(0,0,0,0)'},{stroke:'hsla(0,0%,0%,0)'},{stroke:'#00000000'},{stroke:'#fff0'},{points:[[0,Infinity],[0,100]]},{points:Array.from({length:513},(_,i)=>[0,i-100])}];
  for(const patch of variants){const a=vertical(1,0,patch);assert.equal(lineHopPaths([a,horizontal(2)]).size,0);}
  const thick=[vertical(1,0,{strokeWidth:50}),horizontal(2,0,{strokeWidth:50})];assert.equal(lineHopPaths(thick).size,0);
  assert.equal(lineHopPaths([null,horizontal(2)]).size,0);
});
test('locked lines retain their saved visual choice without allowing edits',()=>{
  assert.equal(lineHopPaths([vertical(1,0,{readOnly:true}),horizontal(2,0,{readOnly:true})]).size,2);
});
test('scene size, segment, check and hop limits all fall back to ordinary paths',()=>{
  assert.equal(lineHopPaths(Array.from({length:LINE_HOP_LIMITS.lines+1},(_,i)=>vertical(i,i))).size,0);
  const points=Array.from({length:512},(_,i)=>[i,i%2]);assert.equal(lineHopPaths(Array.from({length:10},(_,i)=>view(i,points))).size,0);
  assert.equal(lineHopPaths(Array.from({length:750},(_,i)=>vertical(i,i))).size,0,'Pair-check budget');
  const many=Array.from({length:513},(_,i)=>view(i,[[i*20,-100],[i*20,100]],{lineHop:'none'}));many.push(view(600,[[-100,0],[11000,0]]));assert.equal(lineHopPaths(many).size,0,'Hop budget');
});
test('many deterministic synthetic scenes preserve input and emit only finite bounded arcs',()=>{
  for(let seed=0;seed<80;seed++){
    const views=[vertical(1,(seed%7)*10-30),horizontal(2,seed-40,{strokeWidth:seed%7+1})],before=structuredClone(views);
    const first=lineHopPaths(views);assert.deepEqual(first,lineHopPaths(views));assert.deepEqual(views,before);
    for(const path of first.values()){assert.doesNotMatch(path,/NaN|Infinity|undefined/);for(const match of path.matchAll(/ A ([\d.]+)/g))assert.ok(Number(match[1])<=LINE_HOP_LIMITS.maxRadius);}
  }
});

test('synthetic native fixture validates and renders four bridges without changing its payload',async()=>{
  const {readFile}=await import('node:fs/promises'),{parseGluffy,serializeGluffy}=await import('../src/native-file.js');
  const source=await readFile(new URL('../fixtures/connector-hops.gluffy',import.meta.url),'utf8');assert.equal(JSON.parse(source).version,2);assert.doesNotMatch(source,/gliffy/i);
  const doc=parseGluffy(source),before=serializeGluffy(doc);
  const views=doc.stage.objects.filter(o=>o.graphic?.type==='Line').map(o=>getConnector(doc,o.id));
  const paths=lineHopPaths(views);assert.equal([...paths.values()].reduce((sum,path)=>sum+arcCount(path),0),5,'Four bridges plus one existing rounded corner');assert.equal(serializeGluffy(doc),before);
});

test('hop edits preserve native v2 identifiers, imported paths and opaque fields across reopen',async()=>{
  const {parseGluffy,serializeGluffy}=await import('../src/native-file.js');
  const doc=fixture(),original=structuredClone(doc.stage.objects[0]);setConnectorOptions(doc,1,{lineHop:'arc'});
  const saved=serializeGluffy(doc),native=JSON.parse(saved),line=native.document.stage.objects[0];
  assert.equal(native.version,2);assert.equal(native.document.contentType,'application/vnd.gluffy+json');assert.equal(line.uid,'gluffy:object/shape.basic.basic_v1.default.line');assert.deepEqual(line.graphic,original.graphic);assert.deepEqual(line.vendor,original.vendor);assert.equal(line.gluffyConnector.lineHop,'arc');
  const reopened=parseGluffy(saved);assert.deepEqual(reopened,doc);assert.equal(getConnector(reopened,1).lineHop,'arc');setConnectorOptions(reopened,1,{lineHop:'none'});
  const next=JSON.parse(serializeGluffy(reopened));assert.equal(next.version,2);assert.equal(next.document.stage.objects[0].uid,line.uid);assert.deepEqual(next.document.stage.objects[0].graphic,original.graphic);assert.equal(next.document.stage.objects[0].gluffyConnector.lineHop,'none');
});
