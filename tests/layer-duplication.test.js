import test from 'node:test';
import assert from 'node:assert/strict';
import {createDocument,addShape,addConnector,serializeDocument,parseDocument} from '../src/document.js';
import {duplicateLayer,setLayerProperties,addLayer,deleteLayer} from '../src/operations.js';

test('layer duplication creates independent native IDs and retains internal connections and unknown metadata',()=>{
  const doc=createDocument(),source=doc.stage.layers[0];source.future={keep:true};
  const a=addShape(doc,'rect',{x:100,y:100,text:'A'}),b=addShape(doc,'ellipse',{x:400,y:100,text:'B'});addConnector(doc,a,b);
  const originals=structuredClone(doc.stage.objects),guid=duplicateLayer(doc,source.guid,'Copied layer');
  assert.deepEqual(doc.stage.objects.slice(0,3),originals);
  const copied=doc.stage.objects.filter(object=>object.layerId===guid);
  assert.equal(copied.length,3);assert.deepEqual(doc.stage.layers.find(layer=>layer.guid===guid).future,{keep:true});
  const ids=new Set(copied.map(object=>object.id));const line=copied.find(object=>object.graphic?.type==='Line');
  assert.ok(ids.has(line.constraints.startConstraint.StartPositionConstraint.nodeId));assert.ok(ids.has(line.constraints.endConstraint.EndPositionConstraint.nodeId));
  assert.equal(copied[0].x,originals[0].x);assert.equal(copied[0].y,originals[0].y);serializeDocument(doc);
});

test('empty layers duplicate; locked sources fail without changing the document',()=>{
  const doc=createDocument(),id=doc.stage.layers[0].guid;duplicateLayer(doc,id);assert.equal(doc.stage.layers.length,2);
  setLayerProperties(doc,id,{locked:true});const before=serializeDocument(doc);assert.throws(()=>duplicateLayer(doc,id),/Unlock/);assert.equal(serializeDocument(doc),before);
});

test('layer deletion moves objects while retaining inert imported action metadata',()=>{
  const doc=createDocument(),target=addLayer(doc,'Interactive target'),id=addShape(doc,'rect',{text:'Toggle'});doc.stage.objects.find(object=>object.id===id).gluffy={layerActions:[{type:'toggle',layerId:target}]};const metadata=structuredClone(doc.stage.objects.find(object=>object.id===id).gluffy);deleteLayer(doc,target);assert.equal(doc.stage.layers.some(layer=>layer.guid===target),false);assert.deepEqual(doc.stage.objects.find(object=>object.id===id).gluffy,metadata);assert.notEqual(doc.stage.objects.find(object=>object.id===id).layerId,target);serializeDocument(doc);
});

test('malformed and duplicate layer records fail before becoming live editor state',()=>{
  for(const layers of [{oops:true},[null],[{guid:'same'},{guid:'same'}]]) {const doc=createDocument();doc.stage.layers=layers;assert.throws(()=>parseDocument(JSON.stringify(doc)),/layer/i);}
});
