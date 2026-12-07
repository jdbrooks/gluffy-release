import test from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addShape, serializeDocument } from '../src/document.js';
import { connectorParts, connectorPartsPath, connectorPath, connectShapes, getConnector, setConnectorOptions } from '../src/connectors.js';
import { connectorLabels, connectorLabelPoint, connectorLabelPosition, setConnectorLabel } from '../src/connector-labels.js';
import { parseGluffy, serializeGluffy } from '../src/native-file.js';
import { moveObjects, duplicateObjects } from '../src/operations.js';

const near=(a,b,tolerance=.01)=>assert.ok(Math.abs(a-b)<tolerance,`${a} != ${b}`);
function fixture(){const doc=createDocument(),a=addShape(doc,'rect',{x:0,y:100,width:100,height:60}),b=addShape(doc,'rect',{x:500,y:100,width:100,height:60});return {doc,a,b,id:connectShapes(doc,a,b,{route:'straight',startPort:'right',endPort:'left'})};}

test('line labels use distance along a path, not the middle control point',()=>{
 const view={route:'straight',points:[[0,0],[10,0],[10,90],[200,90]]};
 assert.deepEqual(connectorLabelPoint(view),[55,90]);assert.deepEqual(connectorLabelPoint(view,0),[0,0]);assert.deepEqual(connectorLabelPoint(view,1),[200,90]);
 near(connectorLabelPosition(view,[10,50]),60/290);assert.deepEqual(connectorLabelPoint({points:[[3,4],[3,4]]}),[3,4]);
});
test('rounded line labels follow the rendered circular corner',()=>{
 const view={route:'orthogonal',cornerRadius:10,points:[[0,0],[100,0],[100,100]]},point=connectorLabelPoint(view);
 near(point[0],90+Math.SQRT1_2*10);near(point[1],10-Math.SQRT1_2*10);near(connectorLabelPosition(view,point),.5);
 const reversed={...view,points:[...view.points].reverse()};near(connectorLabelPoint(reversed)[0],point[0]);near(connectorLabelPoint(reversed)[1],point[1]);
});
test('curved label geometry and SVG path share their control points',()=>{
 for(const points of [[[0,0],[100,100]],[[0,0],[20,100],[120,-20],[200,100]]]){
  const view={route:'curved',points};assert.equal(connectorPartsPath(connectorParts(view)),connectorPath(view));assert.deepEqual(connectorLabelPoint(view,0),points[0]);assert.deepEqual(connectorLabelPoint(view,1),points.at(-1));
  for(const position of [.1,.25,.5,.8]){const point=connectorLabelPoint(view,position);assert.ok(point.every(Number.isFinite));near(connectorLabelPosition(view,point),position,.002);}
 }
 const middle=connectorLabelPoint({route:'curved',points:[[0,0],[100,100]]});near(middle[0],50);near(middle[1],50);
});
test('multiple independent labels persist with positions and untouched connector data',()=>{
 const {doc,id}=fixture(),before=structuredClone(getConnector(doc,id).raw);
 const first=setConnectorLabel(doc,id,{position:.2,html:'<b>Yes</b>'}),second=setConnectorLabel(doc,id,{position:.8,html:'<i>No</i>'});
 assert.notEqual(first,second);let labels=connectorLabels(getConnector(doc,id));assert.deepEqual(labels.map(l=>l.text),['Yes','No']);assert.deepEqual(labels.map(l=>l.position),[.2,.8]);
 const raw=getConnector(doc,id).raw;assert.deepEqual({...raw,children:before.children},before);
 const reopened=parseGluffy(serializeGluffy(doc));assert.deepEqual(reopened,doc);
 setConnectorLabel(reopened,id,{labelId:second,html:'<p>Changed</p>'});labels=connectorLabels(getConnector(reopened,id));assert.equal(labels[0].html,connectorLabels(getConnector(doc,id))[0].html);assert.equal(labels[1].text,'Changed');assert.equal(labels[1].position,.8);
});
test('imported labels, unknown fields, native positions and siblings survive exact targeted edits',()=>{
 const {doc,id}=fixture(),raw=getConnector(doc,id).raw;raw.vendor={data:[1,2]};raw.children=[{id:100,x:12,y:34,width:77,height:23,rotation:15,graphic:{type:'Text',Text:{html:'<p>Imported</p>',linePosition:{vendor:1}}},gluffyConnectorLabel:{position:.3,unknown:'keep'},vendor:{opaque:true}},{id:101,graphic:{type:'Vendor',Vendor:{keep:true}}}];const before=structuredClone(doc);
 setConnectorLabel(doc,id,{labelId:100,html:'<p>Edited</p>'});const expected=getConnector(before,id).raw;expected.children[0].graphic.Text.html=getConnector(doc,id).raw.children[0].graphic.Text.html;assert.deepEqual(doc,before);
});
test('unsafe imported HTML remains inert and new HTML is sanitized without external resources',()=>{
 const {doc,id}=fixture();setConnectorLabel(doc,id,{html:'<script>alert(1)</script><img src="https://example.com/a"><b onclick="evil()">Safe</b><a href="javascript:evil()">link</a>'});const label=connectorLabels(getConnector(doc,id))[0];assert.equal(label.text,'Safelink');assert.doesNotMatch(label.html,/script|img|onclick|javascript|https:/);assert.match(label.html,/font-weight:bold/);
});
test('empty new labels are a true no-op; clearing an existing label preserves its identity and metadata',()=>{
 const {doc,id}=fixture(),before=serializeDocument(doc);assert.equal(setConnectorLabel(doc,id,{html:'<p><br></p>'}),null);assert.equal(serializeDocument(doc),before);
 const labelId=setConnectorLabel(doc,id,{html:'Label',position:.7});getConnector(doc,id).raw.children[0].vendor={keep:true};setConnectorLabel(doc,id,{labelId,html:''});const label=connectorLabels(getConnector(doc,id))[0];assert.equal(label.id,labelId);assert.equal(label.text,'');assert.equal(label.position,.7);assert.deepEqual(label.raw.vendor,{keep:true});
});
for(const mode of ['connector','layer','label','unsupported','missing'])test(`label editing refuses ${mode} atomically`,()=>{
 const {doc,id}=fixture(),labelId=setConnectorLabel(doc,id,{html:'Keep'}),raw=getConnector(doc,id).raw;
 if(mode==='connector')raw.lockShape=true;if(mode==='layer')doc.stage.layers[0].locked=true;if(mode==='label')raw.children[0].lockShape=true;if(mode==='unsupported')raw.graphic.Line.interpolationType='vendor';const before=serializeDocument(doc);
 assert.throws(()=>setConnectorLabel(doc,id,{labelId:mode==='missing'?999:labelId,html:'Overwrite'}),/locked|read-only|no longer/);assert.equal(serializeDocument(doc),before);
});
test('invalid label positions do not change the document',()=>{
 const {doc,id}=fixture(),before=serializeDocument(doc);for(const position of [-1,1.1,NaN,Infinity,'0.5',null])assert.throws(()=>setConnectorLabel(doc,id,{position,html:'Bad'}),/position/);assert.equal(serializeDocument(doc),before);
});
test('path anchors follow endpoint movement and route changes without rewriting labels',()=>{
 const {doc,b,id}=fixture();setConnectorLabel(doc,id,{position:.3,html:'Follow'});const before=structuredClone(connectorLabels(getConnector(doc,id))[0].raw),point=connectorLabelPoint(getConnector(doc,id),.3);
 moveObjects(doc,[b],100,200);setConnectorOptions(doc,id,{route:'orthogonal'});const updated=getConnector(doc,id);assert.notDeepEqual(connectorLabelPoint(updated,.3),point);assert.deepEqual(connectorLabels(updated)[0].raw,before);
});
test('duplicate connector allocates independent label identities and keeps anchor metadata',()=>{
 const {doc,id}=fixture();const labelId=setConnectorLabel(doc,id,{html:'Duplicate',position:.7}),[copyId]=duplicateObjects(doc,[id]);const copied=connectorLabels(getConnector(doc,copyId))[0];assert.notEqual(copied.id,labelId);assert.equal(copied.position,.7);assert.equal(copied.text,'Duplicate');
});

test('drag label along and away from line preserves its link and updates only anchor metadata',async()=>{
 const {moveConnectorLabel,connectorLabelLocation}=await import('../src/connector-labels.js'),{doc,id}=fixture(),labelId=setConnectorLabel(doc,id,{html:'Move me',position:.2});const before=structuredClone(doc),raw=getConnector(doc,id).raw,child=raw.children[0];child.vendor={keep:true};child.gluffyConnectorLabel.future={keep:'anchor'};child.gluffyConnectorLabel.offset={x:0,y:0,future:'offset'};const original=structuredClone(doc);
 moveConnectorLabel(doc,id,labelId,[400,80]);const label=connectorLabels(getConnector(doc,id))[0];near(label.position,.75);near(label.offsetY,-50);near(label.offsetX,0);assert.deepEqual(connectorLabelLocation(getConnector(doc,id),label),[400,80]);const expected=getConnector(original,id).raw.children[0];expected.gluffyConnectorLabel={...expected.gluffyConnectorLabel,position:.75,offset:{x:0,y:-50,future:'offset'}};assert.deepEqual(doc,original);assert.deepEqual(parseGluffy(serializeGluffy(doc)),doc);
});
test('moving or rerouting connector keeps offset label linked without changing its saved text or position metadata',async()=>{
 const {moveConnectorLabel,connectorLabelLocation}=await import('../src/connector-labels.js'),{doc,id,b}=fixture(),labelId=setConnectorLabel(doc,id,{html:'Follow'});moveConnectorLabel(doc,id,labelId,[300,190]);const original=structuredClone(connectorLabels(getConnector(doc,id))[0].raw);moveObjects(doc,[b],120,160);setConnectorOptions(doc,id,{route:'curved'});const view=getConnector(doc,id),label=connectorLabels(view)[0],anchor=connectorLabelPoint(view,label.position),location=connectorLabelLocation(view,label);near(location[0],anchor[0]);near(location[1],anchor[1]+60);assert.deepEqual(label.raw,original);
});
test('label offset projection uses finite bounded numbers without rewriting malformed imported fields',async()=>{
 const {connectorLabelLocation}=await import('../src/connector-labels.js'),{doc,id}=fixture();setConnectorLabel(doc,id,{html:'Keep'});getConnector(doc,id).raw.children[0].gluffyConnectorLabel.offset={x:'vendor',y:Infinity};const view=getConnector(doc,id),label=connectorLabels(view)[0];assert.equal(label.offsetX,0);assert.equal(label.offsetY,0);assert.deepEqual(connectorLabelLocation(view,label),connectorLabelPoint(view,.5));assert.deepEqual(view.raw.children[0].gluffyConnectorLabel.offset,{x:'vendor',y:Infinity});
});
test('same-position move is an exact no-op and multiple labels remain independent',async()=>{
 const {moveConnectorLabel,connectorLabelLocation}=await import('../src/connector-labels.js'),{doc,id}=fixture(),first=setConnectorLabel(doc,id,{html:'One'}),second=setConnectorLabel(doc,id,{html:'Two',position:.8}),before=serializeDocument(doc);moveConnectorLabel(doc,id,first,connectorLabelLocation(getConnector(doc,id),connectorLabels(getConnector(doc,id))[0]));assert.equal(serializeDocument(doc),before);const secondBefore=structuredClone(connectorLabels(getConnector(doc,id))[1]);moveConnectorLabel(doc,id,first,[250,50]);assert.deepEqual(connectorLabels(getConnector(doc,id))[1],secondBefore);assert.equal(secondBefore.id,second);
});
for(const mode of ['connector','layer','label','hidden','hidden-layer','unknown-interpolation','unknown-metadata','unknown-offset','missing'])test(`label movement refuses ${mode} without losing data`,async()=>{
 const {moveConnectorLabel}=await import('../src/connector-labels.js'),{doc,id}=fixture(),labelId=setConnectorLabel(doc,id,{html:'Keep'}),raw=getConnector(doc,id).raw,label=raw.children[0];
 if(mode==='connector')raw.lockShape=true;if(mode==='layer')doc.stage.layers[0].locked=true;if(mode==='label')label.lockShape=true;if(mode==='hidden')label.hidden=true;if(mode==='hidden-layer'){label.layerId='hidden';doc.stage.layers.push({guid:'hidden',visible:false});}if(mode==='unknown-interpolation')raw.graphic.Line.interpolationType='vendor';if(mode==='unknown-metadata')label.gluffyConnectorLabel='opaque';if(mode==='unknown-offset')label.gluffyConnectorLabel.offset=['opaque'];const before=serializeDocument(doc);assert.throws(()=>moveConnectorLabel(doc,id,mode==='missing'?999:labelId,[250,80]));assert.equal(serializeDocument(doc),before);
});
test('invalid movement is atomic including extreme coordinate and offset ranges',async()=>{
 const {moveConnectorLabel}=await import('../src/connector-labels.js'),{doc,id}=fixture(),labelId=setConnectorLabel(doc,id,{html:'Keep'}),before=serializeDocument(doc);for(const point of [[NaN,1],[Infinity,0],['3',2],[1e8,2],[1],null])assert.throws(()=>moveConnectorLabel(doc,id,labelId,point));assert.equal(serializeDocument(doc),before);
});
test('duplicated and serialized labels keep independent offset metadata',async()=>{
 const {moveConnectorLabel,connectorLabelLocation}=await import('../src/connector-labels.js'),{doc,id}=fixture(),labelId=setConnectorLabel(doc,id,{html:'Copy'});moveConnectorLabel(doc,id,labelId,[250,200]);const [copyId]=duplicateObjects(doc,[id]);const label=connectorLabels(getConnector(doc,copyId))[0];assert.notEqual(label.id,labelId);assert.equal(label.offsetY,70);assert.deepEqual(parseGluffy(serializeGluffy(doc)),doc);
});
