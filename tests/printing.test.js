import test from 'node:test';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
import {parseGluffy} from '../src/native-file.js';
import {createDocument,serializeDocument,parseDocument} from '../src/document.js';
import {PAPER_SIZES,DEFAULT_PRINT_SETTINGS,readPrintSettings,validatePrintSettings,setPrintSettings,printLayout,createPrintSheet,scopeSVGIds,appendPageBreaks} from '../src/printing.js';
const settings=patch=>({...DEFAULT_PRINT_SETTINGS,...patch});
const bounds={x:0,y:0,width:1600,height:1000};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} ≈ ${b}`);

test('print preference defaults do not mutate native documents, including invalid imported values',()=>{
 const doc=createDocument();doc.stage.printSettings={future:'native'};doc.stage.gluffy={print:{paper:'remote',margin:NaN,orientation:'diagonal',scale:-1,area:'all',showBreaks:'yes'},unknown:['keep']};
 const before=structuredClone(doc);assert.deepEqual(readPrintSettings(doc),DEFAULT_PRINT_SETTINGS);assert.deepEqual(doc,before);
 assert.deepEqual(readPrintSettings({stage:{gluffy:{print:['a4']}}}),DEFAULT_PRINT_SETTINGS);
});
test('explicit print setup preserves unknown native and extension metadata and round-trips',()=>{
 const doc=createDocument();doc.stage.pageSize='native-value';doc.stage.orientation='native-orientation';doc.stage.gluffy={future:{keep:true},print:{futureVersion:['keep']}};const before=structuredClone(doc);
 setPrintSettings(doc,settings({paper:'legal',mode:'tile',showBreaks:true}));
 assert.deepEqual(doc.stage.gluffy.future,before.stage.gluffy.future);assert.deepEqual(doc.stage.gluffy.print.futureVersion,['keep']);assert.equal(doc.stage.pageSize,'native-value');assert.equal(doc.stage.orientation,'native-orientation');assert.equal(doc.stage.width,before.stage.width);
 assert.deepEqual(parseDocument(serializeDocument(doc)),doc);assert.equal(readPrintSettings(doc).paper,'legal');
});
test('invalid print edits are atomic and malformed metadata stays read-only',()=>{
 for(const patch of [{paper:'constructor'},{paper:'__proto__'},{margin:-1},{margin:51},{margin:NaN},{scale:0},{scale:401},{orientation:'auto'},{mode:'poster'},{area:'selection'},{showBreaks:'true'},{future:'field'}]){
  const doc=createDocument(),before=serializeDocument(doc);assert.throws(()=>setPrintSettings(doc,settings(patch)));assert.equal(serializeDocument(doc),before);
 }
 for(const gluffy of [42,[],{print:'unknown'}]){const doc=createDocument();doc.stage.gluffy=gluffy;const before=structuredClone(doc);assert.throws(()=>setPrintSettings(doc,settings()),/read-only/);assert.deepEqual(doc,before);}
 assert.throws(()=>validatePrintSettings({}));
});
for(const [paper,size]of Object.entries(PAPER_SIZES))for(const orientation of ['portrait','landscape'])test(`${paper} ${orientation} produces physical sheet and margin dimensions`,()=>{
 const result=printLayout(bounds,settings({paper,orientation,margin:12.5})),landscape=orientation==='landscape';
 assert.deepEqual(result.paper,{width:landscape?size.height:size.width,height:landscape?size.width:size.height});near(result.printable.width,result.paper.width-25);near(result.printable.height,result.paper.height-25);assert.equal(result.pages.length,1);
});
test('fit scale preserves aspect ratio and centres content on a single printable sheet',()=>{
 const result=printLayout({x:-50,y:30,width:1000,height:100},settings({paper:'letter',margin:0}));
 near(result.scale,.816);near(result.pages[0].width,1000);near(result.pages[0].x,-50);near(result.pages[0].y+(result.pages[0].height-100)/2,30);assert.equal(result.pages.length,1);
});
test('tile layout uses 96 diagram units per inch and row-major order across negative coordinates',()=>{
 const result=printLayout({x:-100,y:-200,width:1632,height:3168},settings({paper:'letter',margin:0,mode:'tile'}));
 assert.equal(result.columns,2);assert.equal(result.rows,3);assert.equal(result.pages.length,6);
 result.pages.forEach((page,index)=>{near(page.width,816);near(page.height,1056);near(page.x,-100+(index%2)*816);near(page.y,-200+Math.floor(index/2)*1056);assert.equal(page.number,index+1);});
});
test('exact floating point sheet boundaries do not emit blank sheets and partial tiles are retained',()=>{
 const config=settings({paper:'a4',mode:'tile',margin:10,scale:125}),sample=printLayout(bounds,config),w=sample.pages[0].width,h=sample.pages[0].height;
 assert.equal(printLayout({x:0,y:0,width:w*2,height:h*3},config).pages.length,6);
 assert.equal(printLayout({x:0,y:0,width:w*2+.01,height:h*3+.01},config).pages.length,12);
});
test('tile scale and margins change coverage without modifying supplied bounds or settings',()=>{
 const config=settings({mode:'tile',scale:200}),input=structuredClone(bounds),result=printLayout(input,config),normal=printLayout(bounds,settings({mode:'tile'}));
 near(result.pages[0].width,normal.pages[0].width/2);near(result.pages[0].height,normal.pages[0].height/2);assert.deepEqual(input,bounds);assert.deepEqual(config,settings({mode:'tile',scale:200}));
});
test('unsafe dimensions and excessive page counts are refused before allocation',()=>{
 for(const patch of [{width:0},{height:-1},{x:Infinity},{width:NaN},{width:1e8},{x:'1'}])assert.throws(()=>printLayout({...bounds,...patch}),/dimensions/);
 assert.throws(()=>printLayout({...bounds,width:100000,height:100000},settings({mode:'tile',scale:400})),/maximum 100 sheets/);
 assert.equal(printLayout({...bounds,width:100000,height:100000}).pages.length,1);
});
async function dom(run){const win=new Window();try{await run(win.document);}finally{await win.happyDOM.close();}}
const source=doc=>{const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');svg.innerHTML='<defs id="defs"><marker id="arrow"><path d="M0 0L5 5"/></marker></defs><rect x="0" y="0" width="1600" height="1000" fill="white"/><path marker-end="url(#arrow)" d="M10 10L1500 900"/><use href="#arrow"/>';return svg;};
test('print SVGs have independent definition IDs, correct tiles and explicit chosen-area clips',()=>dom(doc=>{
 const original=source(doc),before=original.outerHTML,result=printLayout(bounds,settings({paper:'letter',margin:0,mode:'tile'})),sheet=createPrintSheet(original,result,doc);doc.body.append(original,sheet);
 assert.equal(original.outerHTML,before);assert.equal(sheet.querySelectorAll('section').length,2);assert.match(sheet.querySelector('style').textContent,/size: 215.9mm 279.4mm; margin: 0/);
 const pages=[...sheet.querySelectorAll('section')];assert.equal(pages[0].style.height,'279.4mm');assert.equal(pages[1].getAttribute('aria-label'),'Sheet 2 of 2');
 const svgs=pages.map(page=>page.querySelector('svg'));assert.equal(svgs[0].getAttribute('width'),'215.9mm');near(Number(svgs[1].getAttribute('viewBox').split(' ')[0]),816);
 const ids=[...doc.querySelectorAll('[id]')].map(node=>node.id);assert.equal(new Set(ids).size,ids.length);
 for(const out of svgs){const marker=out.querySelector('marker');assert.equal(out.querySelector('[marker-end]').getAttribute('marker-end'),`url(#${marker.id})`);assert.equal(out.querySelector('use').getAttribute('href'),`#${marker.id}`);const clip=out.querySelector('clipPath');assert.equal(clip.getAttribute('clipPathUnits'),'userSpaceOnUse');assert.equal(clip.querySelector('rect').getAttribute('width'),'1600');assert.equal(out.lastElementChild.getAttribute('clip-path'),`url(#${clip.id})`);}
}));
test('fit SVG centres the full bounds instead of clipping to a viewport',()=>dom(doc=>{
 const result=printLayout({x:-12,y:30,width:200,height:50},settings()),out=createPrintSheet(source(doc),result).querySelector('svg');
 assert.equal(out.getAttribute('viewBox'),'-12 30 200 50');assert.equal(out.getAttribute('preserveAspectRatio'),'xMidYMid meet');
}));
test('scopeSVGIds retains unrecognised references and does not treat local image data as markup',()=>dom(doc=>{
 const svg=source(doc);svg.setAttribute('fill','url(#missing)');const image=doc.createElementNS(svg.namespaceURI,'image');image.setAttribute('href','data:image/png;base64,AAAA');svg.append(image);scopeSVGIds(svg,'preview-');assert.equal(svg.getAttribute('fill'),'url(#missing)');assert.equal(image.getAttribute('href'),'data:image/png;base64,AAAA');
}));
test('page break guides are separately generated, numbered, and cover final partial tiles',()=>dom(doc=>{
 const host=doc.createElementNS('http://www.w3.org/2000/svg','g'),result=printLayout(bounds,settings({paper:'letter',margin:0,mode:'tile'}));appendPageBreaks(host,result);assert.deepEqual([...host.querySelectorAll('text')].map(n=>n.textContent),['Sheet 1','Sheet 2']);assert.equal(host.querySelectorAll('rect').length,2);near(Number(host.querySelectorAll('rect')[1].getAttribute('width')),816);assert.equal(host.querySelector('rect').getAttribute('vector-effect'),'non-scaling-stroke');
}));
test('complex print jobs are refused before cloning artwork per sheet',()=>dom(doc=>{
 const svg=source(doc);for(let i=0;i<1100;i++)svg.append(doc.createElementNS(svg.namespaceURI,'path'));
 const result=printLayout({x:0,y:0,width:8160,height:10560},settings({paper:'letter',margin:0,mode:'tile'}));assert.equal(result.pages.length,100);assert.throws(()=>createPrintSheet(svg,result),/too complex/);assert.equal(doc.querySelector('.print-sheet'),null);
}));
test('public synthetic print fixture retains four predictable Letter sheets with an off-canvas sentinel',async()=>{
 const {readFile}=await import('node:fs/promises'),doc=parseGluffy(await readFile(new URL('../fixtures/print-pagination.gluffy',import.meta.url),'utf8'));
 const result=printLayout({x:0,y:0,width:doc.stage.width,height:doc.stage.height},readPrintSettings(doc));assert.equal(result.pages.length,4);assert.equal(result.columns,2);assert.equal(result.rows,2);assert.ok(doc.stage.objects.some(object=>object.x>doc.stage.width));
});
