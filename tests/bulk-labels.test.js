import test from 'node:test';
import assert from 'node:assert/strict';
import {createDocument,addShape,addConnector} from '../src/document.js';
import * as op from '../src/operations.js';
import {parseRichText} from '../src/richtext.js';

function setup(){const doc=createDocument(),a=addShape(doc,'rect',{text:'Alpha'}),b=addShape(doc,'rect',{x:300,text:'Beta'});return{doc,a,b};}
const label=(doc,id)=>op.findObject(doc,id).children.find(o=>o.graphic?.type==='Text');
const text=(doc,id)=>parseRichText(label(doc,id).graphic.Text.html).map(r=>r.break?'\n':r.text).join('');
function unchanged(doc,action,match){const before=structuredClone(doc);assert.throws(action,match);assert.deepEqual(doc,before);}

test('text patches refuse implicit multi-object replacement without changing any data',()=>{
 const {doc,a,b}=setup();unchanged(doc,()=>op.setObjectStyles(doc,[a,b],{text:'Overwrite',fill:'red'}),/Replace selected labels/);
 op.setObjectStyles(doc,[a,b],{fontSize:24});assert.equal(text(doc,a),'Alpha');assert.equal(text(doc,b),'Beta');
 op.setObjectStyles(doc,[a],{text:'Single'});assert.equal(text(doc,a),'Single');assert.equal(text(doc,b),'Beta');
});

test('group text replacement is refused even explicitly, while group formatting preserves labels',()=>{
 const {doc,a,b}=setup(),g=op.groupObjects(doc,[a,b]);unchanged(doc,()=>op.setObjectStyles(doc,[g],{text:'Overwrite'}),/individual objects/);unchanged(doc,()=>op.replaceObjectLabels(doc,[g],'Overwrite'),/individual objects/);
 op.setObjectStyles(doc,[g],{fontSize:24});assert.equal(text(doc,a),'Alpha');assert.equal(text(doc,b),'Beta');
 op.replaceObjectLabels(doc,[a,b],'Explicit members');assert.equal(text(doc,a),'Explicit members');assert.equal(text(doc,b),'Explicit members');
});

test('explicit replacement preserves unknown fields, label metadata and unrelated line labels',()=>{
 const {doc,a,b}=setup(),line=addConnector(doc,a,b);op.setObjectStyles(doc,[line],{text:'First line label'});const raw=op.findObject(doc,line);
 const first=label(doc,line);first.future={keep:'label'};raw.future={keep:'line'};op.findObject(doc,a).future={keep:'shape'};
 const second=structuredClone(first);second.id=1001;second.graphic.Text.html='<p>Second line label</p>';raw.children.push(second);const preserved=structuredClone(second),bBefore=structuredClone(op.findObject(doc,b));
 op.replaceObjectLabels(doc,[a,line],'<New>\nLabel');assert.equal(text(doc,a),'<New>\nLabel');assert.equal(text(doc,line),'<New>\nLabel');assert.deepEqual(label(doc,line).future,{keep:'label'});assert.deepEqual(op.findObject(doc,line).future,{keep:'line'});assert.deepEqual(op.findObject(doc,a).future,{keep:'shape'});assert.deepEqual(op.findObject(doc,line).children[1],preserved);assert.deepEqual(op.findObject(doc,b),bBefore);
 op.replaceObjectLabels(doc,[a,line],'');assert.equal(text(doc,a),'');assert.equal(text(doc,line),'');assert.deepEqual(op.findObject(doc,line).children[1],preserved);
});

for(const locked of ['shape','label','layer','ancestor'])test(`explicit batch label replacement respects ${locked} locks atomically`,()=>{
 const {doc,a,b}=setup();if(locked==='shape')op.findObject(doc,b).lockShape=true;
 if(locked==='label')label(doc,b).lockShape=true;
 if(locked==='layer'){const layer=op.addLayer(doc,'Locked');op.moveToLayer(doc,[b],layer);op.setLayerProperties(doc,layer,{locked:true});}
 if(locked==='ancestor'){const c=addShape(doc,'rect',{x:600,text:'Sibling'}),g=op.groupObjects(doc,[b,c]);op.findObject(doc,g).lockShape=true;}
 unchanged(doc,()=>op.replaceObjectLabels(doc,[a,b],'Overwrite'),/locked/);
});

test('explicit batch label replacement refuses unsupported data and invalid text atomically',()=>{
 const {doc,a,b}=setup();unchanged(doc,()=>op.replaceObjectLabels(doc,[a,b],'x'.repeat(100001)),/100,000/);
 op.findObject(doc,b).graphic={type:'Future',Future:{preserve:true}};unchanged(doc,()=>op.replaceObjectLabels(doc,[a,b],'Overwrite'),/Unsupported/);
});
