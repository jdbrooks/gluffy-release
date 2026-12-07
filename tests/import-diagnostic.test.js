import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, copyFile, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { legacyDocumentCopy } from '../src/gliffy.js';
import { parseGluffy } from '../src/native-file.js';
const execute=promisify(execFile);

test('local import diagnostic compares original source fields after native model edits',async()=>{
 const root=await mkdtemp(join(tmpdir(),'gluffy-import-diagnostic-')),source=join(root,'source'),output=join(root,'output');
 try{
  await mkdir(source);await copyFile(new URL('../fixtures/imports/sample.gliffy',import.meta.url),join(source,'sample.gliffy'));
  await execute(process.execPath,[new URL('../scripts/check-private-imports.mjs',import.meta.url).pathname,source,output]);
  const report=JSON.parse(await readFile(join(output,'report.json'),'utf8'));assert.equal(report.length,1);assert.equal(report[0].noOpStructurallyEqual,true);assert.equal(report[0].textChangedPaths,1);
  const original=await readFile(join(source,'sample.gliffy'),'utf8');
  assert.deepEqual(legacyDocumentCopy(parseGluffy(await readFile(join(output,'sample-01.noop.gluffy'),'utf8'))),JSON.parse(original));
  parseGluffy(await readFile(join(output,'sample-01.edited.gluffy'),'utf8'));
  assert.deepEqual((await readdir(output)).sort(),['report.json','sample-01.edited.gluffy','sample-01.noop.gluffy']);
  assert.equal(original,await readFile(new URL('../fixtures/imports/sample.gliffy',import.meta.url),'utf8'),'Source import bytes remain unchanged');
  assert.equal(report[0].nativeVersion,2);
 }finally{await rm(root,{recursive:true,force:true});}
});
