import test from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, serializeDocument, parseDocument, listObjects } from '../src/document.js';
import { libraries, templates, insertLibraryShape, shapePath, getShapeOutline, createTemplate, getTableCells, setTableCell, resizeTable, setSwimlaneTitles, sanitizeSVG, prepareImageFile, insertImageAsset, validImageDataURL, importImageFile, getImageSource, syncLibraryResources, networkStencilShapes, getLibraryCoverage, getChartData, setChartData, getChartLabels, getAssetNotices } from '../src/libraries.js';
import { iconCatalog } from '../src/icon-catalog.js';
import { readFileSync } from 'node:fs';

test('all independent library shapes insert as editable native primitives or original SVGs and produce finite geometry',()=>{
  const ids=new Set(libraries.flatMap(l=>l.shapes).map(s=>s.id)); assert.ok(ids.size>=45);
  for(const id of ids) { const doc=createDocument(),key=insertLibraryShape(doc,id,{x:50,y:60}); const raw=doc.stage.objects.find(o=>o.id===key); assert.equal(raw.gluffy.shapeId,id);assert.notEqual(listObjects(doc)[0].kind,'unsupported'); const outline=getShapeOutline(raw);if(outline.d) assert.doesNotMatch(outline.d,/NaN|Infinity/);assert.deepEqual(parseDocument(serializeDocument(doc)),doc); }
});
test('library mutations preserve own __proto__ JSON data without changing prototype',()=>{
  const doc=parseDocument(JSON.stringify(createDocument()).replace('{','{"__proto__":{"privateUnknown":true},'));
  insertLibraryShape(doc,'server');assert.equal(Object.getPrototypeOf(doc),Object.prototype);assert.ok(Object.hasOwn(doc,'__proto__'));assert.deepEqual(doc.__proto__,{privateUnknown:true});assert.deepEqual(parseDocument(serializeDocument(doc)),doc);
});
test('original artwork uses native SVG resources and updates styles without overwriting unknown resources',()=>{
  const doc=createDocument();doc.embeddedResources.resources.push({id:99,mimeType:'unknown',data:'keep',future:true});const id=insertLibraryShape(doc,'server');const raw=doc.stage.objects.find(o=>o.id===id);assert.equal(raw.graphic.type,'Svg');assert.equal(raw.uid,'gluffy:object/shape.basic.basic_v1.default.svg');const resource=doc.embeddedResources.resources.find(r=>r.id===raw.graphic.Svg.embeddedResourceId);assert.equal(resource.mimeType,'image/svg+xml');assert.match(resource.data,/<path/);raw.graphic.Svg.fillColor='#abcdef';raw.width=200;syncLibraryResources(doc);assert.match(resource.data,/#abcdef/);assert.match(resource.data,/viewBox="0 0 200 150"/);assert.deepEqual(doc.embeddedResources.resources[0],{id:99,mimeType:'unknown',data:'keep',future:true});assert.equal(doc.embeddedResources.resources.length,2);
  const copy=JSON.parse(JSON.stringify(raw));copy.id=999;doc.stage.objects.push(copy);syncLibraryResources(doc);assert.notEqual(raw.graphic.Svg.embeddedResourceId,copy.graphic.Svg.embeddedResourceId);
});
test('known imported flowchart stencil IDs have conservative original outlines',()=>{
  for(const [tid,shapeId] of [['document.flowchart_v1','document'],['start_end.flowchart_v1','terminator'],['rhombus.basic_v1','data']]) { const raw={width:160,height:90,graphic:{type:'Shape',Shape:{tid:`gluffy:stencil/stencil.${tid}`}}};assert.equal(getShapeOutline(raw).d,shapePath(shapeId,160,90)); }
});
test('known network stencils use independent generic outlines without changing native schema',()=>{
  assert.equal(Object.keys(networkStencilShapes).length,15);
  for(const [name,generic] of Object.entries(networkStencilShapes)) {
    const doc=createDocument(),raw={id:1,x:20,y:40,width:130,height:90,graphic:{type:'Shape',Shape:{tid:`gluffy:stencil/stencil.${name}.network_v3`,fillColor:'#abcdef'}},future:{keep:true}};doc.stage.objects.push(raw);const before=serializeDocument(doc);
    assert.equal(getShapeOutline(raw).d,shapePath(generic,130,90));assert.doesNotMatch(getShapeOutline(raw).d,/NaN|Infinity/);assert.equal(serializeDocument(doc),before);
    const generated=createDocument();insertLibraryShape(generated,generic);assert.match(getImageSource(generated.stage.objects[0],generated),/^data:image\/svg\+xml;base64,/);
  }
  assert.equal(getShapeOutline({width:100,height:100,graphic:{type:'Shape',Shape:{tid:'gluffy:stencil/stencil.future_vendor.network_v3'}}}).type,'rect');
});
test('coverage diagnostics expose aggregate counts only and inspect nested native objects',()=>{
  const doc=createDocument(),privateMarker='SYNTHETIC PRIVATE LABEL';doc.stage.objects=[{id:1,graphic:null,children:[{id:2,graphic:{type:'Shape',Shape:{tid:'gluffy:stencil/stencil.telephone_3d.network_v3'}}},{id:3,graphic:{type:'Shape',Shape:{tid:privateMarker}}},{id:4,graphic:{type:'Image',Image:{url:'data:image/png;base64,iVBORw0KGgoAAAAA',fileName:privateMarker}}},{id:5,graphic:{type:'Image',Image:{url:`https://example.test/${privateMarker}`}}}]}];const before=serializeDocument(doc),coverage=getLibraryCoverage(doc);
  assert.deepEqual(coverage,{nativeShapeObjects:2,mappedNativeShapeObjects:1,unmappedNativeShapeObjects:1,librarySvgObjects:0,imageObjects:2,safeImageObjects:1,unrenderableImageObjects:1,groupObjects:1});assert.doesNotMatch(JSON.stringify(coverage),/PRIVATE|https|base64/);assert.equal(serializeDocument(doc),before);
});
test('bounded Lucide catalog carries required notices and only local vector geometry',()=>{
  assert.equal(iconCatalog.length,120);assert.equal(new Set(iconCatalog.map(i=>i.id)).size,120);const cats=libraries.filter(l=>l.id.startsWith('icons-'));assert.equal(cats.length,6);assert.ok(cats.every(l=>l.optional&&l.shapes.length===20));
  const license=readFileSync(new URL('../public/licenses/lucide.txt',import.meta.url),'utf8');assert.match(license,/ISC License/);assert.match(license,/Lucide Icons and Contributors/);assert.match(license,/MIT License/);assert.match(license,/Cole Bemis/);
  assert.deepEqual(getAssetNotices(createDocument()),[]);
  for(const icon of iconCatalog){assert.match(icon.path,/^[MmZzLlHhVvCcSsQqTtAa\d\s.,eE+-]+$/);const doc=createDocument(),id=insertLibraryShape(doc,icon.id),raw=doc.stage.objects.find(o=>o.id===id);assert.equal(raw.graphic.type,'Svg');assert.ok(getShapeOutline(raw).fillNone);assert.doesNotMatch(shapePath(icon.id,130,70),/NaN|Infinity|<|url/);const resource=doc.embeddedResources.resources.find(r=>r.id===raw.graphic.Svg.embeddedResourceId);assert.match(resource.data,/fill="none"/);assert.match(resource.data,/<desc>ISC License/);assert.match(resource.data,/MIT License/);assert.equal(getAssetNotices(doc)[0].license,license);assert.equal(sanitizeSVG(resource.data),resource.data);raw.graphic.Svg.strokeColor='#123456';syncLibraryResources(doc);assert.match(resource.data,/#123456/);assert.ok(getImageSource(raw,doc));}
});
test('chart data edits update geometry and native SVG labels while preserving unknown fields',()=>{
  for(const kind of ['chart-bar','chart-pie']){const doc=createDocument(),id=insertLibraryShape(doc,kind),raw=doc.stage.objects.find(o=>o.id===id);raw.gluffy.future={keep:true};const before=shapePath(raw,raw.width,raw.height);setChartData(doc,id,[{label:'<First>',value:12},{label:'Second',value:6},{label:'Zero',value:0}]);const edited=doc.stage.objects.find(o=>o.id===id);assert.deepEqual(getChartData(edited),[{label:'<First>',value:12},{label:'Second',value:6},{label:'Zero',value:0}]);assert.notEqual(shapePath(edited,edited.width,edited.height),before);assert.deepEqual(edited.gluffy.future,{keep:true});assert.ok(getChartLabels(edited).every(l=>Number.isFinite(l.x)&&Number.isFinite(l.y)));const svg=doc.embeddedResources.resources.find(r=>r.id===edited.graphic.Svg.embeddedResourceId).data;assert.match(svg,/&lt;First&gt;/);assert.deepEqual(parseDocument(serializeDocument(doc)),doc);const snapshot=serializeDocument(doc);for(const values of [[],[{label:'Bad',value:-1}],[{label:'Bad',value:Infinity}],[{label:'Bad',value:1e10}],Array.from({length:17},()=>({label:'Too many',value:1}))])assert.throws(()=>setChartData(doc,id,values));assert.equal(serializeDocument(doc),snapshot);edited.lockShape=true;assert.throws(()=>setChartData(doc,id,[{label:'Locked',value:1}]),/locked/);}
});
test('pie chart zero and single-valued data remain finite and use circular radii',()=>{
  const doc=createDocument(),id=insertLibraryShape(doc,'chart-pie',{width:400,height:200});for(const data of [[{label:'Zero',value:0}],[{label:'Only',value:5}],[{label:'A',value:1},{label:'B',value:3}]]){setChartData(doc,id,data);const raw=doc.stage.objects.find(o=>o.id===id),path=shapePath(raw,400,200);assert.doesNotMatch(path,/NaN|Infinity/);for(const m of path.matchAll(/A([\d.]+) ([\d.]+)/g))assert.equal(m[1],m[2]);}
});
test('templates are independent valid editable documents',()=>{
  for(const template of templates) { const doc=createTemplate(template.id);assert.equal(doc.metadata.title,template.name);assert.deepEqual(parseDocument(serializeDocument(doc)),doc);if(template.id!=='blank') assert.ok(doc.stage.objects.length); }
});
test('library insertion preserves unknown data and refuses locked layers transactionally',()=>{
  const doc=createDocument();doc.future={keep:[1,2,3]};insertLibraryShape(doc,'cloud');assert.deepEqual(doc.future,{keep:[1,2,3]});doc.stage.layers[0].locked=true;const before=serializeDocument(doc);assert.throws(()=>insertLibraryShape(doc,'server'),/unlocked/);assert.equal(serializeDocument(doc),before);assert.throws(()=>insertLibraryShape(doc,'vendor-logo'),/available/);
});
test('table edits preserve data while resizing and enforce locked state',()=>{
  const doc=createDocument(),id=insertLibraryShape(doc,'table');setTableCell(doc,id,1,1,'<safe>');resizeTable(doc,id,5,4);const raw=doc.stage.objects.find(o=>o.id===id);assert.equal(getTableCells(raw).find(c=>c.row===1&&c.column===1).text,'<safe>');assert.equal(getTableCells(raw).length,20);assert.ok(shapePath(raw,400,300).includes('400'));assert.throws(()=>resizeTable(doc,id,31,3),/30/);raw.lockShape=true;assert.throws(()=>setTableCell(doc,id,0,0,'bad'),/locked/);
});
test('swimlanes support editable bounded titles',()=>{
  const doc=createDocument(),id=insertLibraryShape(doc,'swimlane-horizontal');setSwimlaneTitles(doc,id,['Sales','Review','Delivery','Close']);assert.equal(doc.stage.objects[0].gluffy.swimlane.titles.length,4);assert.throws(()=>setSwimlaneTitles(doc,id,[]),/30/);
});
test('SVG sanitizer accepts and reconstructs a safe standalone subset',()=>{
  const svg=sanitizeSVG('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="0" y="0" width="100" height="100" fill="#abc"/><text x="10" y="20">Hello &amp; safe</text></svg>'); assert.match(svg,/Hello &amp; safe/);assert.equal(sanitizeSVG(svg),svg);
});
test('SVG sanitizer rejects scripts, links, external resources, namespaces and malformed XML',()=>{
  for(const body of ['<script>alert(1)</script>','<rect onload="alert(1)"/>','<image href="https://example.com/private"/>','<use href="#x"/>','<rect fill="url(https://example.com)"/>','<foreignObject/>','<style/>','<rect style="fill:red"/>','<rect onclick="bad"/>','<rect x="0"></circle>']) assert.throws(()=>sanitizeSVG(`<svg>${body}</svg>`));
  for(const text of ['<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]><svg/>','<svg><g></svg>','<svg/><svg/>','<svg xmlns="http://evil.test"/>','<svg/><']) assert.throws(()=>sanitizeSVG(text));
});
test('SVG safe attributes cannot introduce CSS URLs or foreign namespaces',()=>{
  const safe='<svg viewBox="0 0 100 100"><g transform="translate(2 3) rotate(10)" opacity="0.5" fill="rgba(20,30,40,0.5)" stroke="none"><path d="M0 0 L50 50 Z" stroke-linejoin="round" stroke-linecap="square" stroke-width="2" fill-rule="evenodd"/><text x="1" y="3" font-family="Arial, sans-serif" font-size="12" font-weight="bold" text-anchor="middle">A &lt; B</text></g></svg>';
  assert.equal(sanitizeSVG(sanitizeSVG(safe)),sanitizeSVG(safe));
  for(const attribute of ['fill="url(#private)"','stroke="url(data:image/svg+xml,evil)"','xmlns:xlink="http://www.w3.org/1999/xlink"','xlink:href="https://evil.test"','transform="translate(1 2);url(evil)"','fill="red; background:url(evil)"']) assert.throws(()=>sanitizeSVG(`<svg><path ${attribute}/></svg>`));
});
test('local images embed safely and preserve unknown resource data',async()=>{
  const doc=createDocument();doc.embeddedResources.future={keep:true};const png=Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64'));const file={name:'image.png',size:png.length,arrayBuffer:async()=>png.buffer};const id=await importImageFile(doc,file,{x:25,y:35});const raw=doc.stage.objects.find(o=>o.id===id);assert.match(getImageSource(raw,doc),/^data:image\/png;base64,/);assert.deepEqual(doc.embeddedResources.future,{keep:true});assert.deepEqual(parseDocument(serializeDocument(doc)),doc);assert.equal(getImageSource({gluffy:{imageData:'https://example.com/image.png'}},doc),null);
});
test('native imported SVG and Image resources render locally without relying on ownership markers',()=>{
  const doc=createDocument();doc.embeddedResources.resources=[null,{id:17,mimeType:'image/svg+xml',data:'<svg viewBox="0 0 10 10"><path d="M0 0 L10 10" stroke="black"/></svg>',x:-2,y:-3,width:14,height:16}];const raw={graphic:{type:'Svg',Svg:{embeddedResourceId:17}}};const before=serializeDocument(doc);assert.match(getImageSource(raw,doc),/^data:image\/svg\+xml;base64,/);assert.equal(serializeDocument(doc),before);
  doc.embeddedResources.resources[1].data='<svg><image href="https://evil.test/image"/></svg>';assert.equal(getImageSource(raw,doc),null);
  const png='data:image/png;base64,iVBORw0KGgoAAAAA';assert.equal(getImageSource({graphic:{type:'Image',Image:{url:png}}},doc),png);assert.equal(getImageSource({graphic:{type:'Image',Image:{url:'https://evil.test/private.png'}}},doc),null);doc.embeddedResources.resources={};assert.equal(getImageSource(raw,doc),null);
});
test('image size, supported signatures and active-layer restrictions cancel insertion atomically',async()=>{
  const doc=createDocument();const before=serializeDocument(doc),file=bytes=>({size:bytes.length,arrayBuffer:async()=>bytes.buffer});await assert.rejects(()=>importImageFile(doc,{size:9*1024*1024,arrayBuffer:async()=>new ArrayBuffer(0)}),/8 MB/);await assert.rejects(()=>importImageFile(doc,{size:1,arrayBuffer:async()=>new ArrayBuffer(9*1024*1024)}),/8 MB/);await assert.rejects(()=>importImageFile(doc,file(new TextEncoder().encode('not an image'))));assert.equal(serializeDocument(doc),before);doc.stage.layers[0].locked=true;await assert.rejects(()=>importImageFile(doc,file(Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64')))),/unlocked/);assert.equal(doc.stage.objects.length,0);
});
test('safe SVG insertion embeds sanitized content, hostile input leaves document unchanged',async()=>{
  const doc=createDocument();const file=text=>({name:'safe.svg',size:text.length,arrayBuffer:async()=>new TextEncoder().encode(text).buffer});const id=await importImageFile(doc,file('<svg viewBox="0 0 10 10"><path d="M0 0 L10 10" stroke="black"/></svg>'));assert.match(getImageSource(doc.stage.objects.find(o=>o.id===id),doc),/^data:image\/svg\+xml;base64,/);const before=serializeDocument(doc);await assert.rejects(()=>importImageFile(doc,file('<svg><script>alert(1)</script></svg>')));assert.equal(serializeDocument(doc),before);
});

const imageFile = bytes => ({name:'Artwork',size:bytes.length,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)});
function headerImage(type,width,height) {
 const bytes=new Uint8Array(type==='jpeg'?13:30),view=new DataView(bytes.buffer);
 if(type==='png'){bytes.set([137,80,78,71,13,10,26,10]);bytes.set(new TextEncoder().encode('IHDR'),12);view.setUint32(16,width);view.setUint32(20,height);}
 if(type==='gif'){bytes.set(new TextEncoder().encode('GIF89a'));view.setUint16(6,width,true);view.setUint16(8,height,true);}
 if(type==='jpeg'){bytes.set([255,216,255,192,0,9,8]);view.setUint16(7,height);view.setUint16(9,width);}
 if(type.startsWith('webp')){bytes.set(new TextEncoder().encode('RIFF'));bytes.set(new TextEncoder().encode('WEBP'),8);bytes.set(new TextEncoder().encode(type==='webp-x'?'VP8X':type==='webp-l'?'VP8L':'VP8 '),12);
  if(type==='webp-x'){for(let i=0;i<3;i++){bytes[24+i]=((width-1)>>(i*8))&255;bytes[27+i]=((height-1)>>(i*8))&255;}}
  else if(type==='webp-l'){const w=width-1,h=height-1;bytes[20]=47;bytes[21]=w&255;bytes[22]=(w>>8)|((h&3)<<6);bytes[23]=(h>>2)&255;bytes[24]=(h>>10)&15;}
  else {bytes.set([157,1,42],23);view.setUint16(26,width,true);view.setUint16(28,height,true);}
 }
 return bytes;
}
test('custom image preparation preserves intrinsic aspect ratio for supported raster variants',async()=>{
 for(const type of ['png','gif','jpeg','webp-x','webp-l','webp']){
  const asset=await prepareImageFile(imageFile(headerImage(type,800,400)));
  assert.equal(asset.width,240,type);assert.equal(asset.height,120,type);assert.equal(validImageDataURL(asset.data,{requireDimensions:true}),true,type);
 }
});
test('strict reusable image validation rejects missing or oversized intrinsic dimensions',async()=>{
 for(const type of ['png','gif','jpeg','webp-x','webp-l','webp']){
  const bytes=headerImage(type,10000,10000),mime=type==='jpeg'?'jpeg':type.startsWith('webp')?'webp':type,data=`data:image/${mime};base64,${Buffer.from(bytes).toString('base64')}`;
  await assert.rejects(()=>prepareImageFile(imageFile(bytes)),/safety limit/,type);
  assert.equal(validImageDataURL(data,{requireDimensions:true}),false,type);
  const doc=createDocument(),before=serializeDocument(doc);assert.throws(()=>insertImageAsset(doc,{name:'Bomb',data,width:10,height:10}),/unsafe/);assert.equal(serializeDocument(doc),before);
 }
 await assert.rejects(()=>prepareImageFile(imageFile(new Uint8Array([137,80,78,71,13,10,26,10]))),/safety limit/);
});
test('reusable SVG copies keep independent embedded resources and reject malicious data at insertion',async()=>{
 const asset=await prepareImageFile(imageFile(new TextEncoder().encode('<svg viewBox="0 0 100 50"><rect width="100" height="50"/></svg>'))),doc=createDocument();
 const first=insertImageAsset(doc,asset),second=insertImageAsset(doc,asset);assert.notEqual(first,second);assert.equal(doc.embeddedResources.resources.length,2);
 const before=serializeDocument(doc);asset.data='https://example.invalid/private.svg';assert.throws(()=>insertImageAsset(doc,asset),/unsafe/);assert.equal(serializeDocument(doc),before);
 assert.throws(()=>insertImageAsset(doc,{...asset,data:'data:image/svg+xml;base64,'+Buffer.from('<svg><script>evil()</script></svg>').toString('base64')}),/unsafe/);
});
