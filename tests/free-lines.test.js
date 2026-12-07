import test from 'node:test';
import assert from 'node:assert/strict';
import {createDocument,addShape,serializeDocument,parseDocument,updateObject} from '../src/document.js';
import {createConnector,getConnector,portPosition,updateAttachedConnectors} from '../src/connectors.js';
for(const attached of [0,1,2])test(`createConnector supports ${attached} attached endpoints and round trips`,()=>{
 const doc=createDocument(),a=addShape(doc,'rect',{x:100,y:100}),b=addShape(doc,'rect',{x:400,y:300});
 const start=attached?{nodeId:a,port:'right'}:{point:[10,20]},end=attached===2?{nodeId:b,port:'left'}:{point:[600,450]},id=createConnector(doc,start,end),c=getConnector(doc,id);
 assert.equal(c.startNodeId,attached?a:undefined);assert.equal(c.endNodeId,attached===2?b:undefined);assert.deepEqual(c.points[0],attached?portPosition(doc,a,'right'):[10,20]);assert.deepEqual(c.points.at(-1),attached===2?portPosition(doc,b,'left'):[600,450]);
 assert.deepEqual(getConnector(parseDocument(serializeDocument(doc)),id),c);
 updateObject(doc,a,{x:150});updateAttachedConnectors(doc,[a]);assert.deepEqual(getConnector(doc,id).points[0],attached?portPosition(doc,a,'right'):[10,20]);assert.deepEqual(getConnector(doc,id).points.at(-1),c.points.at(-1));
});
test('invalid free endpoints and locked/hidden active layers leave document unchanged',()=>{
 const doc=createDocument();for(const point of [[NaN,0],[0,Infinity],[],[1e9,0]]){const before=serializeDocument(doc);assert.throws(()=>createConnector(doc,{point},{point:[100,100]}));assert.equal(serializeDocument(doc),before);}
 for(const property of ['locked','visible']){doc.stage.layers[0][property]=property==='locked';const before=serializeDocument(doc);assert.throws(()=>createConnector(doc,{point:[0,0]},{point:[100,100]}),/visible, unlocked/);assert.equal(serializeDocument(doc),before);doc.stage.layers[0][property]=property==='visible';}
});
