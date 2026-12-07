import { writeFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import { createDocument, addShape } from '../src/document.js';
import { serializeGluffy } from '../src/native-file.js';
import { insertLibraryShape, importImageFile, syncLibraryResources, resizeTable, setTableCell, setSwimlaneTitles } from '../src/libraries.js';
import { groupObjects, rotateObjects, setObjectStyles } from '../src/operations.js';
import { connectShapes } from '../src/connectors.js';
import { setRichText } from '../src/richtext.js';

// Independently authored test artwork. Contains no user diagrams or vendor assets.
const doc = createDocument();
doc.stage.width = 1800; doc.stage.height = 1800;
doc.metadata.title = 'Gluffy synthetic acceptance check';
addShape(doc, 'text', { x: 40, y: 20, width: 1400, height: 50, text: 'Synthetic acceptance diagram — inspect shapes, groups, images, text and routes' });
const items = ['process', 'document', 'database', 'uml-actor', 'cloud', 'server', 'computer', 'router', 'table', 'swimlane-horizontal', 'telephone', 'printer'];
for (const [index, item] of items.entries()) {
  const id = insertLibraryShape(doc, item, { x: 50 + (index % 4) * 390, y: 100 + Math.floor(index / 4) * 240, width: 280, height: 160, text: item });
  if (item === 'table') { resizeTable(doc, id, 3, 3); setTableCell(doc, id, 0, 0, 'Feature'); setTableCell(doc, id, 1, 0, 'Original table'); }
  if (item === 'swimlane-horizontal') setSwimlaneTitles(doc, id, ['Intake', 'Review', 'Complete']);
  if (item === 'process') setRichText(doc, id, '<p style="text-align:center"><span style="font-size:18px;color:#0b6b65">Plain </span><strong>bold</strong><span style="color:#b53e55;font-size:22px"> red </span><em>italic</em><br/><u>underlined</u></p>');
}
const a = addShape(doc, 'rect', { x: 60, y: 860, width: 170, height: 90, text: 'Group child A' });
const b = addShape(doc, 'ellipse', { x: 290, y: 860, width: 170, height: 90, text: 'Group child B' });
const group = groupObjects(doc, [a, b]); rotateObjects(doc, [group], 10);
for (const [index, route] of ['straight', 'orthogonal', 'curved'].entries()) {
  const y = 1020 + index * 115;
  const source = addShape(doc, 'rect', { x: 60, y, width: 180, height: 65, text: route });
  const target = addShape(doc, 'ellipse', { x: 620, y: y + 20, width: 180, height: 65, text: 'Connected target' });
  connectShapes(doc, source, target, { route, endArrow: index === 0 ? 'triangle' : index === 1 ? 'diamond' : 'open' });
}
// An original 4×4 blue PNG, encoded from pixels rather than copied artwork.
function crc32(bytes) { let crc=0xffffffff; for (const byte of bytes) { crc ^= byte; for (let bit=0; bit<8; bit++) crc=(crc>>>1)^((crc&1)?0xedb88320:0); } return (crc^0xffffffff)>>>0; }
function chunk(type, data) { const tag=Buffer.from(type), length=Buffer.alloc(4), checksum=Buffer.alloc(4);length.writeUInt32BE(data.length);checksum.writeUInt32BE(crc32(Buffer.concat([tag,data])));return Buffer.concat([length,tag,data,checksum]); }
const header=Buffer.alloc(13);header.writeUInt32BE(4,0);header.writeUInt32BE(4,4);header[8]=8;header[9]=6;
const scanlines=Buffer.concat(Array.from({length:4},()=>Buffer.from([0,...Array.from({length:4},()=>[34,105,180,255]).flat()])));
const png=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(scanlines)),chunk('IEND',Buffer.alloc(0))]);
await importImageFile(doc,{name:'original-blue-pixels.png',size:png.length,arrayBuffer:async()=>png.buffer.slice(png.byteOffset,png.byteOffset+png.byteLength)},{x:1050,y:850,width:160,height:120});
insertLibraryShape(doc,'icon-network',{x:1320,y:850,width:160,height:120,text:'ISC-licensed icon'});
insertLibraryShape(doc,'bpmn-message',{x:1540,y:850,width:120,height:120,text:'BPMN message'});
insertLibraryShape(doc,'chart-bar',{x:970,y:1100,width:310,height:230});
insertLibraryShape(doc,'chart-pie',{x:1350,y:1100,width:310,height:230});
insertLibraryShape(doc,'wire-window',{x:1000,y:1450,width:600,height:240,text:'Original wireframe window'});
setObjectStyles(doc,[a],{fill:'#d8eeee',stroke:'#20786e',fontSize:18});
syncLibraryResources(doc);
// Retain the historical synthetic fixture document version; the native envelope is v2.
doc.version='1.3';
await writeFile(new URL('../fixtures/acceptance.gluffy',import.meta.url),serializeGluffy(doc));
console.log('Generated fixtures/acceptance.gluffy from original synthetic content.');
