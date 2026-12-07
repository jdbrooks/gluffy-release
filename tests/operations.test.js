import test from 'node:test';
import assert from 'node:assert/strict';
import {createDocument,addShape,addConnector,serializeDocument,parseDocument} from '../src/document.js';
import * as op from '../src/operations.js';
import {connectShapes,getConnector} from '../src/connectors.js';
import {parseRichText} from '../src/richtext.js';

function setup(){const doc=createDocument();const a=addShape(doc,'rect',{x:40,y:60,width:100,height:80,text:'First'}),b=addShape(doc,'ellipse',{x:340,y:180,width:100,height:80,text:'Second'});return {doc,a,b};}
const raw=(d,id)=>op.findObject(d,id);
const view=(d,id)=>op.editableObjects(d).find(o=>o.id===id);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} ≈ ${b}`);
function positionEqual(a,b){for(const k of ['x','y','width','height','rotation'])near(a[k],b[k]);if(a.points)for(let i=0;i<a.points.length;i++){near(a.points[i][0],b.points[i][0]);near(a.points[i][1],b.points[i][1]);}}
function atomic(doc,fn,pattern){const before=structuredClone(doc);assert.throws(fn,pattern);assert.deepEqual(doc,before);}

test('native group and ungroup preserve rotated child world geometry and unknown metadata',()=>{
 const {doc,a,b}=setup();raw(doc,a).rotation=37;raw(doc,a).future={secret:['keep']};const before=[view(doc,a),view(doc,b)];
 const group=op.groupObjects(doc,[a,b]);assert.equal(raw(doc,group).graphic,null);assert.match(raw(doc,group).uid,/default\.group$/);assert.equal(raw(doc,group).children.length,2);
 positionEqual(view(doc,a),before[0]);positionEqual(view(doc,b),before[1]);op.rotateObjects(doc,[group],47);const rotated=[view(doc,a),view(doc,b)];
 assert.deepEqual(op.ungroupObjects(doc,[group]),[a,b]);positionEqual(view(doc,a),rotated[0]);positionEqual(view(doc,b),rotated[1]);assert.deepEqual(raw(doc,a).future,{secret:['keep']});
 assert.deepEqual(parseDocument(serializeDocument(doc)),doc);
});

test('nested native groups maintain absolute child position when moved, rotated and ungrouped',()=>{
 const {doc,a,b}=setup();const c=addShape(doc,'rect',{x:650,y:60,width:60,height:60});const inner=op.groupObjects(doc,[a,b]);const outer=op.groupObjects(doc,[inner,c]);
 op.rotateObjects(doc,[outer],90);const before=view(doc,a);op.moveObjects(doc,[inner],25,-40);const moved=view(doc,a);near(moved.x,before.x+25);near(moved.y,before.y-40);
 const expected=view(doc,a);op.ungroupObjects(doc,[outer]);op.ungroupObjects(doc,[inner]);positionEqual(view(doc,a),expected);
});

test('rotated line endpoints survive native group ungroup',()=>{
 const {doc,a,b}=setup();const line=addConnector(doc,a,b);delete raw(doc,line).constraints;raw(doc,line).rotation=23;const group=op.groupObjects(doc,[a,line]);op.rotateObjects(doc,[group],31);const expected=view(doc,line);op.ungroupObjects(doc,[group]);positionEqual(view(doc,line),{...expected,x:0,y:0,rotation:0});
});

test('locked descendants make group operations atomic; unlocking group preserves child locks',()=>{
 const {doc,a,b}=setup();const g=op.groupObjects(doc,[a,b]);raw(doc,a).lockShape=true;atomic(doc,()=>op.moveObjects(doc,[g],10,10),/locked/);atomic(doc,()=>op.ungroupObjects(doc,[g]),/locked/);
 op.setObjectStyles(doc,[g],{lockShape:true});op.setObjectStyles(doc,[g],{lockShape:false});assert.equal(raw(doc,a).lockShape,true);
});

test('unsupported nested data blocks resizing without altering unknown children',()=>{
 const {doc,a}=setup();raw(doc,a).children.push({id:999,x:2,y:2,width:20,height:20,graphic:{type:'Future',Future:{opaque:true}}});atomic(doc,()=>op.resizeObjects(doc,[a],{x:0,y:0,width:200,height:160}),/unsupported/);
});

test('native group with unsupported descendants is read-only including otherwise recognised children',()=>{
 const {doc,a,b}=setup();const group=op.groupObjects(doc,[a,b]);raw(doc,group).children.push({id:999,x:2,y:2,width:20,height:20,graphic:{type:'Future',Future:{opaque:true}}});assert.equal(view(doc,group).readOnly,true);assert.equal(view(doc,a).readOnly,true);atomic(doc,()=>op.moveObjects(doc,[a],10,10),/unsupported/);atomic(doc,()=>op.moveObjects(doc,[group],10,10),/Unsupported/);
});

test('proportional resize keeps rotated objects; nonuniform shear is refused',()=>{
 const {doc,a}=setup();raw(doc,a).rotation=30;let box=op.getSelectionBounds(doc,[a]);atomic(doc,()=>op.resizeObjects(doc,[a],{...box,width:box.width*2}),/proportional/);
 op.resizeObjects(doc,[a],{x:box.x,y:box.y,width:box.width*2,height:box.height*2});near(raw(doc,a).width,200);near(raw(doc,a).height,160);assert.equal(raw(doc,a).rotation,30);
});

test('nonuniform resize rejects rotated descendants and text edits respect label locks',()=>{
 const {doc,a,b}=setup();raw(doc,a).rotation=45;const group=op.groupObjects(doc,[a,b]),box=op.getSelectionBounds(doc,[group]);atomic(doc,()=>op.resizeObjects(doc,[group],{...box,width:box.width*2}),/proportional/);raw(doc,b).children[0].lockShape=true;atomic(doc,()=>op.setObjectStyles(doc,[b],{text:'Changed'}),/locked/);atomic(doc,()=>op.setObjectRichText(doc,b,'<p>Changed</p>'),/locked/);
});

test('batch duplicate allocates descendant IDs and remaps internal connector endpoints together',()=>{
 const {doc,a,b}=setup();const l=addConnector(doc,a,b);raw(doc,a).opaque={keep:true};const copies=op.duplicateObjects(doc,[a,b,l]);assert.equal(copies.length,3);const copiedLine=raw(doc,copies[2]);assert.equal(copiedLine.constraints.startConstraint.StartPositionConstraint.nodeId,copies[0]);assert.equal(copiedLine.constraints.endConstraint.EndPositionConstraint.nodeId,copies[1]);
 assert.deepEqual(raw(doc,copies[0]).opaque,{keep:true});const ids=[];const walk=objects=>objects.forEach(o=>{ids.push(String(o.id));if(o.children)walk(o.children);});walk(doc.stage.objects);assert.equal(new Set(ids).size,ids.length);
 op.moveObjects(doc,[copies[0]],10,0);assert.equal(copiedLine.constraints.startConstraint.StartPositionConstraint.nodeId,copies[0]);
});

test('a copied connector detaches references to shapes outside its selection',()=>{
 const {doc,a,b}=setup();const l=addConnector(doc,a,b);const [copy]=op.duplicateObjects(doc,[l]);assert.equal(raw(doc,copy).constraints.startConstraint,undefined);assert.equal(raw(doc,copy).constraints.endConstraint,undefined);const before=view(doc,copy).points;op.moveObjects(doc,[a],40,0);assert.deepEqual(view(doc,copy).points,before);
});

test('moving shape reroutes orthogonal connectors and preserves unknown connector data',()=>{
 const {doc,a,b}=setup();const l=connectShapes(doc,a,b,{route:'orthogonal'});raw(doc,l).future={keep:true};op.moveObjects(doc,[a],60,35);const line=getConnector(doc,l);for(let i=1;i<line.points.length;i++)assert.ok(line.points[i-1][0]===line.points[i][0]||line.points[i-1][1]===line.points[i][1]);assert.deepEqual(raw(doc,l).future,{keep:true});
});

test('locked and unsupported dependent connectors block transforms and deletion atomically',()=>{
 const {doc,a,b}=setup();const l=addConnector(doc,a,b);raw(doc,l).lockShape=true;atomic(doc,()=>op.moveObjects(doc,[a],10,0),/locked/);atomic(doc,()=>op.deleteObjects(doc,[a]),/locked/);raw(doc,l).lockShape=false;raw(doc,l).graphic.Line.interpolationType='future-route';atomic(doc,()=>op.moveObjects(doc,[a],10,0),/unsupported/);atomic(doc,()=>op.deleteObjects(doc,[a]),/unsupported/);
});

test('deleting a shape removes its supported attached connectors and keeps unrelated raw objects',()=>{
 const {doc,a,b}=setup();const l=addConnector(doc,a,b),other=structuredClone(raw(doc,b));op.deleteObjects(doc,[a]);assert.equal(doc.stage.objects.some(o=>o.id===l),false);assert.deepEqual(raw(doc,b),other);
});

test('group referenced as connector endpoint must be detached before ungrouping',()=>{
 const {doc,a,b}=setup();const c=addShape(doc,'rect',{x:700,y:100});const l=addConnector(doc,c,a);const g=op.groupObjects(doc,[a,b]);raw(doc,l).constraints.endConstraint.EndPositionConstraint.nodeId=g;atomic(doc,()=>op.ungroupObjects(doc,[g]),/Detach/);
});

test('alignment, distribution, snap and ordering preserve unrelated unsupported JSON',()=>{
 const {doc,a,b}=setup();const c=addShape(doc,'rect',{x:600,y:400,width:50,height:50});const unknown={id:999,x:0,y:0,width:20,height:20,order:100,graphic:{type:'Future',Future:{keep:true}}};doc.stage.objects.push(unknown);const preserved=structuredClone(unknown);
 op.alignObjects(doc,[a,b,c],'top');near(view(doc,a).y,view(doc,b).y);op.distributeObjects(doc,[a,b,c],'horizontal');const v=[a,b,c].map(id=>view(doc,id));near(v[1].x-v[0].x-v[0].width,v[2].x-v[1].x-v[1].width);op.moveObjects(doc,[a],3,3,{snap:10});assert.equal(raw(doc,a).x%10,0);op.orderObjects(doc,[a],'front');assert.ok(raw(doc,a).order>100);assert.deepEqual(raw(doc,999),preserved);
});

test('clipboard supports explicit position, nested group IDs and resource conflict rollback',()=>{
 const {doc,a,b}=setup();const g=op.groupObjects(doc,[a,b]);doc.embeddedResources={resources:[{id:'image',data:'AAA'}]};const payload=op.serializeClipboard(doc,[g]);const target=createDocument();const [copy]=op.pasteObjects(target,payload,{x:20,y:30});const box=op.getSelectionBounds(target,[copy]);near(box.x,20);near(box.y,30);assert.equal(raw(target,copy).children.length,2);
 target.embeddedResources.resources[0].data='OTHER';atomic(target,()=>op.pasteObjects(target,payload),/conflict/);
});

test('layer move, rename, hide, ordering and deletion preserve object contents and enforce locks',()=>{
 const {doc,a}=setup();const original=structuredClone(raw(doc,a)),first=op.listLayers(doc)[0].guid,second=op.addLayer(doc,'Detail');op.moveToLayer(doc,[a],second);op.renameLayer(doc,second,'Details');op.reorderLayer(doc,second,0);assert.equal(op.listLayers(doc)[0].name,'Details');op.setLayerProperties(doc,second,{visible:false});assert.equal(view(doc,a),undefined);op.setLayerProperties(doc,second,{visible:true,locked:true});atomic(doc,()=>op.moveObjects(doc,[a],2,3),/locked/);atomic(doc,()=>op.deleteLayer(doc,second),/Unlock/);op.setLayerProperties(doc,second,{locked:false});op.deleteLayer(doc,second,{moveTo:first});assert.deepEqual(raw(doc,a),original);assert.equal(op.listLayers(doc).length,1);
});

test('style changes use safe native fields and preserve metadata and named colours',()=>{
 const {doc,a,b}=setup();raw(doc,a).graphic.Shape.fillColor='red';raw(doc,a).opaque={keep:true};const other=structuredClone(raw(doc,b)),before=structuredClone(doc);op.setObjectStyles(doc,[a],{});assert.deepEqual(doc,before);assert.equal(op.getObjectStyle(doc,a).fill,'red');
 op.setObjectStyles(doc,[a],{fill:'rgb(1, 2, 3)',fontSize:24,fontWeight:'bold',text:'<script>bad</script>',textPosition:'left'});const r=raw(doc,a);assert.equal(r.graphic.Shape.fillColor,'rgb(1, 2, 3)');assert.match(r.children[0].graphic.Text.html,/&lt;script&gt;/);assert.equal(r.children[0].graphic.Text.hposition,'left');assert.equal(r.children[0].graphic.Text.vposition,'none');assert.deepEqual(r.opaque,{keep:true});assert.deepEqual(raw(doc,b),other);atomic(doc,()=>op.setObjectStyles(doc,[a],{link:'javascript:alert(1)'}),/Unsupported style property/);atomic(doc,()=>op.setObjectStyles(doc,[a],{fill:'url(https://evil)'}),/colour/);
});

test('whole-label font size changes preserve mixed word formatting, links and native label metadata',()=>{
 const {doc,a}=setup(),label=raw(doc,a).children[0];label.graphic.Text.html='<p style="text-align:left"><span style="font-size:12px;color:red;font-weight:bold">Bold</span><span style="font-size:20px;color:blue;font-style:italic"> blue</span><a href="https://example.com"><u> link</u></a></p>';label.graphic.Text.valign='custom-native-value';label.graphic.Text.vendor={keep:true};label.opaque={keep:['metadata']};const before=parseRichText(label.graphic.Text.html).filter(r=>!r.break);
 op.setObjectStyles(doc,[a],{fontSize:28});const updated=raw(doc,a).children[0],after=parseRichText(updated.graphic.Text.html).filter(r=>!r.break);assert.equal(after.length,before.length);for(let i=0;i<after.length;i++)assert.deepEqual(after[i],{...before[i],fontSize:28});assert.equal(updated.graphic.Text.valign,'custom-native-value');assert.deepEqual(updated.graphic.Text.vendor,{keep:true});assert.deepEqual(updated.opaque,{keep:['metadata']});
});

test('changing one typography property preserves other mixed properties and paragraph alignment',()=>{
 const {doc,a}=setup();raw(doc,a).children[0].graphic.Text.html='<p style="text-align:left"><strong><span style="color:red;font-family:Georgia;font-size:12px">First</span></strong><em><span style="color:blue;font-family:Verdana;font-size:20px">Second</span></em></p>';
 op.setObjectStyles(doc,[a],{fontWeight:'normal',textAlign:'right'});let runs=parseRichText(raw(doc,a).children[0].graphic.Text.html).filter(r=>!r.break);assert.deepEqual(runs.map(r=>[r.text,r.bold,r.italic,r.color,r.fontFamily,r.fontSize,r.align]),[['First',false,false,'red','Georgia',12,'right'],['Second',false,true,'blue','Verdana',20,'right']]);
 op.setObjectStyles(doc,[a],{textColor:'#123456'});runs=parseRichText(raw(doc,a).children[0].graphic.Text.html).filter(r=>!r.break);assert.deepEqual(runs.map(r=>[r.color,r.italic,r.fontSize]),[['#123456',false,12],['#123456',true,20]]);
});

test('vertical positioning and plain shape styles preserve original label HTML byte for byte',()=>{
 const {doc,a}=setup();const html='<p data-vendor="retain"><strong>Bold</strong> <span style="color:red">red</span></p>';raw(doc,a).children[0].graphic.Text.html=html;
 op.setObjectStyles(doc,[a],{verticalAlign:'bottom'});let label=raw(doc,a).children[0];assert.equal(label.graphic.Text.html,html);assert.equal(label.graphic.Text.valign,'bottom');
 op.setObjectStyles(doc,[a],{textPosition:'above'});label=raw(doc,a).children[0];assert.equal(label.graphic.Text.html,html);assert.equal(label.graphic.Text.vposition,'above');
 op.setObjectStyles(doc,[a],{fill:'orange',stroke:'#123456'});assert.equal(raw(doc,a).children[0].graphic.Text.html,html);
});

test('explicit whole label replacement remains plain text and intentionally replaces mixed formatting',()=>{
 const {doc,a}=setup();raw(doc,a).children[0].graphic.Text.html='<p><strong>Bold</strong><em>Italic</em></p>';op.setObjectStyles(doc,[a],{text:'New <label>',fontSize:22});const runs=parseRichText(raw(doc,a).children[0].graphic.Text.html).filter(r=>!r.break);assert.equal(runs.length,1);assert.equal(runs[0].text,'New <label>');assert.equal(runs[0].fontSize,22);assert.ok(!raw(doc,a).children[0].graphic.Text.html.includes('<label>'));
});

test('untrusted custom style fields cannot replace projection IDs, raw object or unsafe CSS',()=>{
 const {doc,a}=setup();raw(doc,a).gluffy={style:{id:999,raw:{bad:true},fill:'url(https://evil)',fontFamily:'x;position:fixed',fontSize:99999}};const v=view(doc,a);assert.equal(v.id,a);assert.equal(v.raw,raw(doc,a));assert.equal(v.fill,'#ffffff');assert.equal(v.fontFamily,'Arial');assert.equal(v.fontSize,512);
});

test('projection bounds excessive imported coordinates without mutating raw JSON',()=>{
 const {doc,a,b}=setup(),line=addConnector(doc,a,b);raw(doc,a).x=1e300;raw(doc,a).width=1e300;raw(doc,line).graphic.Line.controlPath[0]=[1e300,-1e300];const before=structuredClone(doc);for(const v of op.editableObjects(doc)){for(const name of ['x','y','width','height','rotation'])assert.ok(Number.isFinite(v[name])&&Math.abs(v[name])<1e9);for(const p of v.points??[])for(const value of p)assert.ok(Number.isFinite(value)&&Math.abs(value)<1e9);}assert.deepEqual(doc,before);
});

test('rich text supports safe per-word markup for nested grouped shape and rejects active content',()=>{
 const {doc,a,b}=setup();op.groupObjects(doc,[a,b]);op.setObjectRichText(doc,a,'<p style="text-align:left"><span style="font-size:20px;color:red">Hello</span> <strong>world</strong><br/>Again</p>');assert.match(raw(doc,a).children[0].graphic.Text.html,/<strong>world<\/strong>/);
 for(const html of ['<img src=x onerror=alert(1)>','<span onclick="bad()">x</span>','<span style="background-image:url(x)">x</span>','<script>x</script>','<p><strong>x</p>'])atomic(doc,()=>op.setObjectRichText(doc,a,html),/Rich text|rich text/);
});

test('page settings preserve unknown stage properties and validate atomically',()=>{
 const {doc}=setup();doc.stage.future={keep:true};op.setPageProperties(doc,{width:900,height:600,gridOn:false,snapToGrid:true,gridSize:20,background:'#ffeecc',orientation:'landscape'});assert.equal(doc.stage.width,900);assert.deepEqual(doc.stage.future,{keep:true});atomic(doc,()=>op.setPageProperties(doc,{width:-1}),/positive/);
});


test('local resize independently changes rotated dimensions, labels and attached endpoints',()=>{
 for(const rotation of [37,90,180]){
  const {doc,a,b}=setup();raw(doc,a).rotation=rotation;raw(doc,a).future={keep:['native']};
  const line=connectShapes(doc,a,b,{route:'straight',startPort:'bottom',endPort:'left'}),before=view(doc,a),label=structuredClone(raw(doc,a).children[0]);
  op.resizeObject(doc,a,{...before,height:200});
  const after=view(doc,a);near(after.width,before.width);near(after.height,200);near(after.x,before.x);near(after.y,before.y);near(after.rotation,rotation);
  near(raw(doc,a).children[0].width,label.width);near(raw(doc,a).children[0].height,label.height*2.5);assert.deepEqual(raw(doc,a).future,{keep:['native']});
  const angle=rotation*Math.PI/180,endpoint=getConnector(doc,line).points[0];near(endpoint[0],after.x+after.width/2-Math.sin(angle)*after.height/2);near(endpoint[1],after.y+after.height/2+Math.cos(angle)*after.height/2);
  assert.deepEqual(parseDocument(serializeDocument(doc)),doc);
 }
});

test('local resize supports nested rotated parents without changing world rotation',()=>{
 const {doc,a,b}=setup(),group=op.groupObjects(doc,[a,b]);op.rotateObjects(doc,[group],37);op.rotateObjects(doc,[a],53);const before=view(doc,a),other=structuredClone(raw(doc,b));
 op.resizeObject(doc,a,{...before,width:210});const after=view(doc,a);near(after.x,before.x);near(after.y,before.y);near(after.width,210);near(after.height,before.height);near(after.rotation,90);assert.deepEqual(raw(doc,b),other);
});

test('local group resize scales aligned descendants in the rotated group frame',()=>{
 const {doc,a,b}=setup(),group=op.groupObjects(doc,[a,b]);op.rotateObjects(doc,[group],37);const before=view(doc,group),child=structuredClone(raw(doc,a));
 op.resizeObject(doc,group,{...before,height:before.height*2});near(raw(doc,a).width,child.width);near(raw(doc,a).height,child.height*2);near(raw(doc,a).y,child.y*2);near(view(doc,group).rotation,37);
});

test('local resize respects aspect locks and refuses unsafe descendants and dependencies atomically',()=>{
 const {doc,a,b}=setup();raw(doc,a).rotation=90;raw(doc,a).lockAspectRatio=true;let before=view(doc,a);op.resizeObject(doc,a,{...before,height:before.height*2});near(raw(doc,a).width,before.width*2);near(raw(doc,a).height,before.height*2);near(raw(doc,a).x,before.x);near(raw(doc,a).y,before.y);
 raw(doc,a).lockAspectRatio=false;before=view(doc,a);raw(doc,a).children[0].rotation=37;atomic(doc,()=>op.resizeObject(doc,a,{...before,height:300}),/proportional/);raw(doc,a).children[0].rotation=0;raw(doc,a).children[0].lockShape=true;atomic(doc,()=>op.resizeObject(doc,a,{...before,height:300}),/locked/);raw(doc,a).children[0].lockShape=false;
 const line=connectShapes(doc,a,b);raw(doc,line).lockShape=true;atomic(doc,()=>op.resizeObject(doc,a,{...before,height:300}),/locked/);raw(doc,line).lockShape=false;raw(doc,a).children.push({id:999,x:2,y:2,width:20,height:20,graphic:{type:'Future',Future:{keep:true}}});atomic(doc,()=>op.resizeObject(doc,a,{...before,height:300}),/unsupported/);
});
