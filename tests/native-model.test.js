import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { importFixtureCases } from './fixture-cases.js';
import { createDocument, addShape, parseDocument, serializeDocument } from '../src/document.js';
import { parseGliffy, legacyDocumentCopy } from '../src/gliffy.js';
import { parseGluffy, serializeGluffy } from '../src/native-file.js';
import { libraries, templates, insertLibraryShape, createTemplate } from '../src/libraries.js';
import { serializeClipboard, pasteObjects, duplicateObjects } from '../src/operations.js';
import { createWorkspace, MemoryStore } from '../src/workspace.js';

test('all native constructors and editing snapshots remain native before and after saving',()=>{
 for(const template of templates){const doc=createTemplate(template.id);assert.doesNotMatch(serializeDocument(doc),/gliffy/i,template.id);assert.deepEqual(parseGluffy(serializeGluffy(doc)),doc);}
 const doc=createDocument();for(const shape of new Set(libraries.flatMap(library=>library.shapes.map(shape=>shape.id))))insertLibraryShape(doc,shape);
 assert.doesNotMatch(serializeDocument(doc),/gliffy/i);assert.equal(doc.version,'1');assert.deepEqual(parseDocument(serializeDocument(doc)),doc);
});

test('complete imported payloads remain reversible while native identifiers stay active',async()=>{
 for(const {name,source} of await importFixtureCases()){
  const original=JSON.parse(source),native=parseGliffy(source),snapshot=serializeDocument(native);
  let reopened=native;for(let n=0;n<3;n++)reopened=parseGluffy(serializeGluffy(reopened));
  assert.deepEqual(legacyDocumentCopy(reopened),original,name);assert.equal(serializeDocument(reopened),snapshot,name);assert.equal(serializeDocument(native),snapshot,'The input is unchanged');
 }
});

test('native active-document parser refuses legacy markers and malformed literal escapes',()=>{
 const source=createDocument();addShape(source,'rect');
 for(const value of ['com.gliffy.shape.basic.basic_v1.default.rectangle','gluffy:literal/not-escaped']){
  const doc=structuredClone(source);doc.stage.objects[0].uid=value;assert.throws(()=>parseDocument(JSON.stringify(doc)),/legacy structural|invalid literal/);assert.throws(()=>serializeDocument(doc),/legacy structural|invalid literal/);
 }
});

test('native copy duplicate and persisted document draft revision records contain native identities',async()=>{
 const doc=createDocument(),id=addShape(doc,'rect');duplicateObjects(doc,[id]);pasteObjects(doc,serializeClipboard(doc,[id]));
 assert.doesNotMatch(serializeDocument(doc),/gliffy/i);
 const store=new MemoryStore(),workspace=createWorkspace({store});await workspace.saveDocument(doc,{id:'native'});await workspace.saveWorkingCopy(doc,{id:'draft'});
 for(const table of ['documents','drafts','revisions'])for(const record of await store.all(table)){assert.doesNotMatch(record.json,/gliffy/i);assert.equal(JSON.parse(record.json).version,2);assert.deepEqual(parseGluffy(record.json),doc);}
});

test('general editing modules depend on the native model, not legacy import APIs',async()=>{
 for(const name of ['editor','operations','connectors','libraries','richtext','mindmap','web-links']){
  const source=await readFile(new URL('../src/'+name+'.js',import.meta.url),'utf8');assert.doesNotMatch(source,/from ['"]\.\/gliffy\.js['"]|parseGliffy|serializeGliffy|com\.gliffy\./,name);
 }
});
