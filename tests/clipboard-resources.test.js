import test from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addShape, parseDocument, serializeDocument } from '../src/document.js';
import { serializeClipboard, pasteObjects, findObject, groupObjects } from '../src/operations.js';
import { insertLibraryShape, getImageSource } from '../src/libraries.js';

const copiedResource = (doc, raw) => doc.embeddedResources.resources.find(resource => String(resource.id) === String(raw.graphic.Svg.embeddedResourceId));
const saved = doc => serializeDocument(doc);
function atomic(doc, action, pattern) { const before=saved(doc);assert.throws(action,pattern);assert.equal(saved(doc),before); }
function resourceDoc(name) { const doc=createDocument(),id=insertLibraryShape(doc,name);return {doc,id}; }

test('cross-document SVG ID conflicts remap only pasted references and preserve raw unknown resource fields',()=>{
  const source=resourceDoc('server'),target=resourceDoc('cloud');
  assert.equal(findObject(source.doc,source.id).graphic.Svg.embeddedResourceId,0);assert.equal(findObject(target.doc,target.id).graphic.Svg.embeddedResourceId,0);
  source.doc.embeddedResources.resources[0].future={unknown:['keep',false]};source.doc.embeddedResources.resources[0].vendor='original';
  const originalSource=saved(source.doc),originalTargetResource=structuredClone(target.doc.embeddedResources.resources[0]);
  const [id]=pasteObjects(target.doc,serializeClipboard(source.doc,[source.id]));
  const pasted=findObject(target.doc,id),resource=copiedResource(target.doc,pasted);
  assert.equal(typeof resource.id,'number');assert.notEqual(resource.id,0);assert.equal(pasted.graphic.Svg.embeddedResourceId,resource.id);
  assert.deepEqual({...resource,id:0},source.doc.embeddedResources.resources[0]);assert.deepEqual(target.doc.embeddedResources.resources[0],originalTargetResource);
  assert.equal(saved(source.doc),originalSource);assert.equal(getImageSource(pasted,target.doc),getImageSource(findObject(source.doc,source.id),source.doc));
  assert.deepEqual(parseDocument(saved(target.doc)),target.doc);
});

test('equivalent resources reuse destination IDs across ordering differences and repeated paste',()=>{
  const source=resourceDoc('server'),target=createDocument(),asset=source.doc.embeddedResources.resources[0];
  target.embeddedResources.resources=[Object.fromEntries(Object.entries({...asset,id:17}).reverse())];target.embeddedResources.index=18;
  const payload=serializeClipboard(source.doc,[source.id]);
  for(let i=0;i<3;i++){const [id]=pasteObjects(target,payload);assert.equal(findObject(target,id).graphic.Svg.embeddedResourceId,17);}
  assert.equal(target.embeddedResources.resources.length,1);assert.equal(target.embeddedResources.index,18);
  const other=resourceDoc('cloud');pasteObjects(other.doc,payload);const first=other.doc.embeddedResources.resources.length;
  pasteObjects(other.doc,payload);assert.equal(other.doc.embeddedResources.resources.length,first);
});

test('all nested references to a shared resource remap together through native groups',()=>{
  const source=resourceDoc('server'),second=insertLibraryShape(source.doc,'server'),target=resourceDoc('cloud');
  findObject(source.doc,second).graphic.Svg.embeddedResourceId=0;
  const third=addShape(source.doc,'rect',{text:'Other'}),inner=groupObjects(source.doc,[source.id,second]),outer=groupObjects(source.doc,[inner,third]);
  const [copy]=pasteObjects(target.doc,serializeClipboard(source.doc,[outer]));
  const group=findObject(target.doc,copy),children=group.children.find(raw=>raw.uid?.endsWith('.group')).children;
  assert.equal(children.length,2);assert.equal(children[0].graphic.Svg.embeddedResourceId,children[1].graphic.Svg.embeddedResourceId);
  assert.notEqual(children[0].graphic.Svg.embeddedResourceId,0);assert.ok(copiedResource(target.doc,children[0]));
  assert.equal(target.doc.embeddedResources.resources.length,2);
});

test('clipboard filters unrelated known SVG assets while preserving source and opaque records',()=>{
  const source=resourceDoc('server');insertLibraryShape(source.doc,'cloud');source.doc.embeddedResources.resources.push({id:90,mimeType:'vendor/custom',data:'opaque',future:{keep:true}});
  source.doc.embeddedResources.future={container:'keep'};const before=saved(source.doc),payload=JSON.parse(serializeClipboard(source.doc,[source.id]));
  assert.equal(payload.embeddedResources.resources.length,2);assert.equal(payload.embeddedResources.resources.filter(resource=>resource.mimeType==='image/svg+xml').length,1);assert.deepEqual(payload.embeddedResources.future,{container:'keep'});assert.equal(saved(source.doc),before);
  const target=createDocument();pasteObjects(target,payload);assert.deepEqual(target.embeddedResources.resources.find(resource=>resource.id===90),source.doc.embeddedResources.resources[2]);assert.deepEqual(target.embeddedResources.future,{container:'keep'});
  const basic=addShape(source.doc,'rect');const basicPayload=JSON.parse(serializeClipboard(source.doc,[basic]));assert.equal(basicPayload.embeddedResources.resources.filter(resource=>resource.mimeType==='image/svg+xml').length,0);
});

test('fresh numeric SVG IDs cannot collide with source entries that have not been merged yet',()=>{
  const source=resourceDoc('server'),target=resourceDoc('cloud');source.doc.embeddedResources.resources.push({id:1,data:'unknown preserved'});
  const [id]=pasteObjects(target.doc,serializeClipboard(source.doc,[source.id]));assert.equal(findObject(target.doc,id).graphic.Svg.embeddedResourceId,2);assert.equal(target.doc.embeddedResources.resources.find(resource=>resource.id===1).data,'unknown preserved');
});

test('native raster data URLs paste independently without copying unrelated SVG resources',()=>{
  const source=resourceDoc('server'),id=addShape(source.doc,'rect'),raw=findObject(source.doc,id),data='data:image/png;base64,iVBORw0KGgoAAAAA';
  raw.children=[];raw.graphic={type:'Image',Image:{url:data}};const target=resourceDoc('cloud'),before=structuredClone(target.doc.embeddedResources);
  const [copy]=pasteObjects(target.doc,serializeClipboard(source.doc,[id]));assert.equal(findObject(target.doc,copy).graphic.Image.url,data);assert.deepEqual(target.doc.embeddedResources,before);
});

test('legacy local image maps remap collisions, reuse equal data and preserve prototype-like keys safely',()=>{
  const source=createDocument(),id=addShape(source,'rect'),raw=findObject(source,id),data='data:image/png;base64,iVBORw0KGgoAAAAA';
  raw.children=[];raw.graphic={type:'Image',Image:{}};raw.gluffy={image:true,imageResource:'__proto__'};
  source.embeddedResources.gluffyImages=JSON.parse('{"__proto__":{"data":"'+data+'","future":{"keep":true}}}');
  source.embeddedResources=JSON.parse(JSON.stringify(source.embeddedResources).replace('{','{"__proto__":{"unknown":"keep"},'));
  const target=createDocument();target.embeddedResources.gluffyImages=JSON.parse('{"__proto__":{"data":"different"}}');
  const payload=serializeClipboard(source,[id]),[copy]=pasteObjects(target,payload),pasted=findObject(target,copy);
  assert.notEqual(pasted.gluffy.imageResource,'__proto__');assert.equal(getImageSource(pasted,target),data);assert.deepEqual(target.embeddedResources.gluffyImages.__proto__,{data:'different'});
  assert.equal(Object.getPrototypeOf(target),Object.prototype);assert.equal(Object.getPrototypeOf(target.embeddedResources),Object.prototype);assert.equal(Object.getPrototypeOf(target.embeddedResources.gluffyImages),Object.prototype);assert.ok(Object.hasOwn(target.embeddedResources,'__proto__'));assert.deepEqual(target.embeddedResources.__proto__,{unknown:'keep'});assert.equal({}.unknown,undefined);
  const size=Object.keys(target.embeddedResources.gluffyImages).length;pasteObjects(target,payload);assert.equal(Object.keys(target.embeddedResources.gluffyImages).length,size);
});

test('malformed or ambiguous resource payloads and unsupported metadata conflicts fail atomically',()=>{
  const source=resourceDoc('server'),target=resourceDoc('cloud'),payload=JSON.parse(serializeClipboard(source.doc,[source.id]));
  const missing=structuredClone(payload);missing.embeddedResources.resources=[];atomic(target.doc,()=>pasteObjects(target.doc,missing),/missing/);
  const duplicate=structuredClone(payload);duplicate.embeddedResources.resources.push({...duplicate.embeddedResources.resources[0],id:'0'});atomic(target.doc,()=>pasteObjects(target.doc,duplicate),/duplicate/);
  const malformed=structuredClone(payload);malformed.embeddedResources.resources='invalid';atomic(target.doc,()=>pasteObjects(target.doc,malformed),/unsupported structure/);
  const nullId=structuredClone(payload);nullId.objects[0].graphic.Svg.embeddedResourceId=null;atomic(target.doc,()=>pasteObjects(target.doc,nullId),/missing/);
  const legacy=structuredClone(payload);legacy.objects[0].graphic={type:'Image',Image:{}};legacy.objects[0].gluffy={image:true,imageResource:'missing'};atomic(target.doc,()=>pasteObjects(target.doc,legacy),/legacy image resource is missing/);
  const unknown=structuredClone(payload);unknown.embeddedResources.future={incoming:true};target.doc.embeddedResources.future={existing:true};atomic(target.doc,()=>pasteObjects(target.doc,unknown),/unknown resource metadata/);
  const invalid=structuredClone(payload);invalid.objects[0].children='invalid';atomic(target.doc,()=>pasteObjects(target.doc,invalid),/children/);
});

test('external clipboard v2 uses native object IDs and pastes unchanged while preserving source document',()=>{
  const source=resourceDoc('server'),before=saved(source.doc),payload=serializeClipboard(source.doc,[source.id]),parsed=JSON.parse(payload);
  assert.equal(parsed.version,2);assert.equal(parsed.sourceReferencesPreserved,false);assert.doesNotMatch(payload,/gliffy/i);
  assert.match(parsed.objects[0].uid,/^gluffy:object\//);
  const target=createDocument(),[id]=pasteObjects(target,payload,{offset:0}),pasted=findObject(target,id);
  assert.equal(pasted.uid,findObject(source.doc,source.id).uid);assert.equal(pasted.graphic.type,'Svg');assert.ok(copiedResource(target,pasted));assert.equal(saved(source.doc),before);
});

test('native clipboard v2 retains source text and explicitly refuses obsolete selections',()=>{
  const source=createDocument(),id=addShape(source,'rect',{text:'Gliffy named in original label'}),raw=findObject(source,id);
  const payload=serializeClipboard(source,[id]),target=createDocument();
  const obsolete=JSON.parse(payload);obsolete.version=1;
  atomic(target,()=>pasteObjects(target,obsolete),/Gluffy selection/);
  const [pasted]=pasteObjects(target,payload,{offset:0});
  assert.equal(findObject(target,pasted).uid,raw.uid);assert.deepEqual(findObject(target,pasted).graphic,raw.graphic);
  const next=JSON.parse(serializeClipboard(target,[pasted]));assert.equal(next.version,2);assert.equal(next.sourceReferencesPreserved,true);assert.match(next.objects[0].children[0].graphic.Text.html,/Gliffy/);
});

test('native clipboard rejects malformed IDs, future versions, duplicate fields and precision loss atomically',()=>{
  const source=resourceDoc('server'),payload=JSON.parse(serializeClipboard(source.doc,[source.id])),target=createDocument();
  const future=structuredClone(payload);future.version=3;atomic(target,()=>pasteObjects(target,future),/Gluffy selection/);
  const invalid=structuredClone(payload);invalid.objects[0].uid='gluffy:literal/not-a-literal';atomic(target,()=>pasteObjects(target,invalid),/invalid literal/);
  const legacy=structuredClone(payload);legacy.objects[0].uid='com.gliffy.shape.basic.basic_v1.default.svg';atomic(target,()=>pasteObjects(target,legacy),/legacy structural/);
  const json=JSON.stringify(payload);atomic(target,()=>pasteObjects(target,json.replace('"version":2','"version":2,"version":1')),/duplicate JSON/);
  atomic(target,()=>pasteObjects(target,json.replace('"version":2','"version":2,"unknown":9007199254740993')),/number/);
});
