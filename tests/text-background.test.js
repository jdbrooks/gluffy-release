import test from 'node:test';
import assert from 'node:assert/strict';
import {createDocument, addShape, addConnector} from '../src/document.js';
import {setObjectStyles, getObjectStyle, duplicateObjects, findObject} from '../src/operations.js';
import {setConnectorLabel} from '../src/connector-labels.js';
import {textLabels, textBackground, writeTextBackground, checkedTextBackground, textBackgroundBounds} from '../src/text-background.js';
import {parseGluffy, serializeGluffy} from '../src/native-file.js';
import {parseRichText, layoutRichText} from '../src/richtext.js';

test('background defaults are transparent and only an explicit edit adds native metadata',()=>{
 const doc=createDocument(),id=addShape(doc,'rect',{text:'Label'}),raw=findObject(doc,id),before=structuredClone(doc),label=textLabels(raw)[0];
 assert.equal(textBackground(raw),'none');writeTextBackground(label,'none');assert.deepEqual(doc,before);
 setObjectStyles(doc,[id],{textBackground:'#ffcc0080'});assert.equal(getObjectStyle(doc,id).textBackground,'#ffcc0080');
 assert.equal(findObject(doc,id).graphic.Shape.fillColor,before.stage.objects[0].graphic.Shape.fillColor);assert.equal(textLabels(findObject(doc,id))[0].graphic.Text.html,label.graphic.Text.html);
 assert.equal(textBackground(parseGluffy(serializeGluffy(doc)).stage.objects[0]),'#ffcc0080');
 const copy=duplicateObjects(doc,[id])[0];assert.equal(textBackground(findObject(doc,copy)),'#ffcc0080');
 setObjectStyles(doc,[id],{textBackground:'transparent'});assert.equal(textBackground(findObject(doc,id)),'none');
});

test('all line labels get selected-object background; one inline label remains independently editable',()=>{
 const doc=createDocument(),a=addShape(doc,'rect'),b=addShape(doc,'rect',{x:400}),id=addConnector(doc,a,b),first=setConnectorLabel(doc,id,{html:'One'}),second=setConnectorLabel(doc,id,{html:'Two',position:.8});
 setObjectStyles(doc,[id],{textBackground:'#ffffff'});assert.deepEqual(textLabels(findObject(doc,id)).map(textBackground),['#ffffff','#ffffff']);
 setConnectorLabel(doc,id,{labelId:second,html:'Two',background:'none'});assert.deepEqual(textLabels(findObject(doc,id)).map(textBackground),['#ffffff','none']);
 assert.equal(textLabels(findObject(doc,id))[0].id,first);
});

test('unsafe backgrounds and locked or conflicting labels fail without changing native data',()=>{
 const doc=createDocument(),id=addShape(doc,'text',{text:'Keep'});
 for(const value of ['url(https://example.com)','red;display:none','#12345','currentColor',null,{},'<script>'])assert.throws(()=>checkedTextBackground(value));
 const before=structuredClone(doc);assert.throws(()=>setObjectStyles(doc,[id],{textBackground:'url(secret)'}));assert.deepEqual(doc,before);
 findObject(doc,id).lockShape=true;const locked=structuredClone(doc);assert.throws(()=>setObjectStyles(doc,[id],{textBackground:'red'}));assert.deepEqual(doc,locked);
 findObject(doc,id).lockShape=false;findObject(doc,id).gluffy={style:'opaque'};const conflict=structuredClone(doc);assert.throws(()=>setObjectStyles(doc,[id],{textBackground:'red'}));assert.deepEqual(doc,conflict);
 assert.equal(textBackground({graphic:{type:'Text',Text:{}},gluffy:{style:{textBackground:'url(secret)'}}}),'none');
});

test('multiline backgrounds follow actual aligned text layout with bounded padding',()=>{
 const layout=layoutRichText(parseRichText('<p>First</p><p>Second line</p>'),{width:180,height:80,align:'center'}),bounds=textBackgroundBounds(layout,10,20);
 assert.ok(bounds.width<180);assert.equal(bounds.height,layout.height+4);assert.equal(textBackgroundBounds({lines:[]},0,0),null);
 assert.ok(bounds.x>=6);assert.ok(bounds.y>=18);
});
