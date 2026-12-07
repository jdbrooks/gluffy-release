import test from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addShape, parseDocument, serializeDocument } from '../src/document.js';
import { connectShapes, getConnector, connectorPath, setConnectorOptions, updateAttachedConnectors } from '../src/connectors.js';
import { getObjectStyle, setObjectStyles, groupObjects } from '../src/operations.js';

const path=(points,radius=12,route='orthogonal')=>connectorPath({points,cornerRadius:radius,route});
function fixture(){
  const doc=createDocument(),a=addShape(doc,'rect',{x:0,y:0}),b=addShape(doc,'rect',{x:400,y:250});
  const id=connectShapes(doc,a,b),raw=doc.stage.objects.find(o=>o.id===id);
  delete raw.gluffyConnector;
  raw.graphic.Line.controlPath=[[0,0,'keep'],[100,0],[100,100]];
  raw.graphic.Line.vendor={unknown:['preserved']};
  return {doc,a,b,id,raw};
}

test('rounded right-angle paths preserve endpoints and both turn directions',()=>{
  assert.equal(path([[0,0],[100,0],[100,100]]),'M 0 0 L 88 0 A 12 12 0 0 1 100 12 L 100 100');
  assert.equal(path([[0,100],[100,100],[100,0]]),'M 0 100 L 88 100 A 12 12 0 0 0 100 88 L 100 0');
});

test('large radius is limited to half adjoining segments without overlapping corners',()=>{
  assert.equal(path([[0,0],[100,0],[100,10],[200,10]],1000),'M 0 0 L 95 0 A 5 5 0 0 1 100 5 L 100 5 A 5 5 0 0 0 105 10 L 200 10');
});

test('redundant collinear and duplicate points do not shrink or corrupt rounded corners',()=>{
  assert.equal(path([[0,0],[0,0],[50,0],[95,0],[100,0],[100,0],[100,100]]),path([[0,0],[100,0],[100,100]]));
  assert.equal(path([[3,4],[3,4],[3,4]]),'M 3 4');
});

test('reversals and non-right-angle bends remain unrounded',()=>{
  assert.equal(path([[0,0],[100,0],[20,0]]),'M 0 0 L 100 0 L 20 0');
  assert.equal(path([[0,0],[100,0],[150,50]]),'M 0 0 L 100 0 L 150 50');
});

test('rotated orthogonal geometry rounds perpendicular turns in world coordinates',()=>{
  const a=Math.PI/6,c=Math.cos(a),s=Math.sin(a),rotate=([x,y])=>[x*c-y*s,x*s+y*c];
  const points=[[0,0],[100,0],[100,100]].map(rotate),result=path(points);
  assert.match(result,/ A 12 12 0 0 1 /);
  assert.ok(result.endsWith(` L ${points[2][0]} ${points[2][1]}`));
  const {doc,a:source,b:target,id}=fixture(),group=groupObjects(doc,[source,target,id]);
  doc.stage.objects.find(o=>o.id===group).rotation=30;
  setConnectorOptions(doc,id,{cornerRadius:12});
  assert.match(connectorPath(getConnector(doc,id)),/ A 12 12 /);
});

test('sharp, straight and curved routes retain their original path generation',()=>{
  const points=[[0,0],[100,0],[100,100]];
  assert.equal(path(points,0),'M 0 0 L 100 0 L 100 100');
  assert.equal(path(points,12,'straight'),path(points,0,'straight'));
  assert.equal(path(points,12,'curved'),path(points,0,'curved'));
  assert.equal(path([[0,0],[100,0]],12),'M 0 0 L 100 0');
});

test('radius projections safely bound imported data without mutating it',()=>{
  const {doc,id,raw}=fixture();
  for(const [value,expected]of [[null,0],[-1,0],['12',0],[{},0],[1e6,1000],[12.25,12.25]]){
    raw.graphic.Line.cornerRadius=value;
    const before=serializeDocument(doc),view=getConnector(doc,id);
    assert.equal(view.cornerRadius,expected);assert.equal(getObjectStyle(doc,id).cornerRadius,expected);
    assert.doesNotMatch(connectorPath(view),/NaN|Infinity|undefined/);
    assert.equal(serializeDocument(doc),before);
  }
  delete raw.graphic.Line.cornerRadius;assert.equal(getConnector(doc,id).cornerRadius,0);
  for(const value of [NaN,Infinity,-Infinity,'url(https://invalid.example/)'])assert.equal(path([[0,0],[100,0],[100,100]],value),'M 0 0 L 100 0 L 100 100');
});

test('radius editing changes only its native field and preserves imported bends and extensions',()=>{
  const {doc,id}=fixture(),expected=structuredClone(doc);
  expected.stage.objects.find(o=>o.id===id).graphic.Line.cornerRadius=12.5;
  setConnectorOptions(doc,id,{cornerRadius:12.5});assert.deepEqual(doc,expected);
  const reopened=parseDocument(serializeDocument(doc));assert.deepEqual(reopened,expected);
  assert.equal(getConnector(reopened,id).cornerRadius,12.5);
  assert.match(connectorPath(getConnector(reopened,id)),/ A 12.5 12.5 /);
});

test('invalid radius edits fail atomically including other requested edits',()=>{
  const {doc,id}=fixture();
  for(const cornerRadius of [-1,1001,NaN,Infinity,'12',{},true]){
    const before=serializeDocument(doc);
    assert.throws(()=>setConnectorOptions(doc,id,{stroke:'#123456',cornerRadius}),/corner radius/);
    assert.equal(serializeDocument(doc),before);
  }
});

test('radius cannot bypass connector and layer locks or unsupported interpolation',()=>{
  for(const mode of ['object','layer','interpolation']){
    const {doc,id,raw}=fixture();
    if(mode==='object')raw.lockShape=true;
    else if(mode==='layer')doc.stage.layers[0].locked=true;
    else raw.graphic.Line.interpolationType='vendor-curve';
    const before=serializeDocument(doc);assert.throws(()=>setConnectorOptions(doc,id,{cornerRadius:12}),/locked|read-only/);assert.equal(serializeDocument(doc),before);
  }
});

test('radius survives rerouting, route changes and style copy projections',()=>{
  const {doc,a,id}=fixture();
  setObjectStyles(doc,[id],{cornerRadius:4});setConnectorOptions(doc,id,{cornerRadius:18});
  assert.equal(getObjectStyle(doc,id).cornerRadius,18);
  doc.stage.objects.find(o=>o.id===a).x+=50;updateAttachedConnectors(doc,[a]);
  assert.equal(getConnector(doc,id).cornerRadius,18);
  setConnectorOptions(doc,id,{route:'straight'});assert.equal(getConnector(doc,id).cornerRadius,18);assert.doesNotMatch(connectorPath(getConnector(doc,id)),/ A /);
  setConnectorOptions(doc,id,{route:'orthogonal'});assert.match(connectorPath(getConnector(doc,id)),/ A /);
});
