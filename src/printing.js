/** Browser-local print geometry. One diagram unit is one CSS px at 100% (96 px/in). */
export const PAPER_SIZES = Object.freeze({
  letter: Object.freeze({ label: 'US Letter', width: 215.9, height: 279.4 }),
  legal: Object.freeze({ label: 'US Legal', width: 215.9, height: 355.6 }),
  tabloid: Object.freeze({ label: 'Tabloid', width: 279.4, height: 431.8 }),
  a3: Object.freeze({ label: 'A3', width: 297, height: 420 }),
  a4: Object.freeze({ label: 'A4', width: 210, height: 297 }),
});
export const DEFAULT_PRINT_SETTINGS = Object.freeze({paper:'a4',orientation:'portrait',margin:10,mode:'fit',scale:100,area:'diagram',showBreaks:false});
export const MAX_PRINT_PAGES = 100;
const PX_PER_MM = 96 / 25.4;
const record = value => value && typeof value === 'object' && !Array.isArray(value);
const known = Object.keys(DEFAULT_PRINT_SETTINGS);
function valid(key, value) {
  if(key==='paper')return Object.hasOwn(PAPER_SIZES,value);
  if(key==='orientation')return ['portrait','landscape'].includes(value);
  if(key==='mode')return ['fit','tile'].includes(value);
  if(key==='area')return ['diagram','page'].includes(value);
  if(key==='showBreaks')return typeof value==='boolean';
  return typeof value==='number'&&Number.isFinite(value)&&(key==='margin'?value>=0&&value<=50:value>=10&&value<=400);
}
/** Reading imported preferences must never rewrite or normalise raw native data. */
export function readPrintSettings(doc) {
  const source=doc?.stage?.gluffy?.print,settings={...DEFAULT_PRINT_SETTINGS};
  if(record(source))for(const key of known)if(Object.hasOwn(source,key)&&valid(key,source[key]))settings[key]=source[key];
  return settings;
}
export function validatePrintSettings(settings) {
  if(!record(settings)||Object.keys(settings).some(key=>!known.includes(key)))throw new Error('Unsupported print setting.');
  for(const key of known)if(!valid(key,settings[key]))throw new Error(`Invalid print ${key}. Choose a valid paper, orientation, margin (0–50 mm) and scale (10–400%).`);
  return {...settings};
}
/** Validate everything before changing only our extension. Preserve native and future fields. */
export function setPrintSettings(doc, settings) {
  const next=validatePrintSettings(settings),stage=doc?.stage;
  if(!record(stage))throw new Error('The document has no printable stage.');
  if(stage.gluffy!=null&&!record(stage.gluffy)||stage.gluffy?.print!=null&&!record(stage.gluffy.print))throw new Error('Unrecognised print metadata is preserved read-only.');
  stage.gluffy={...stage.gluffy,print:{...stage.gluffy?.print,...next}};
}
export function printLayout(bounds, settings=DEFAULT_PRINT_SETTINGS) {
  const config=validatePrintSettings(settings);
  if(!record(bounds)||!['x','y','width','height'].every(key=>typeof bounds[key]==='number'&&Number.isFinite(bounds[key])&&Math.abs(bounds[key])<=1e7)||bounds.width<=0||bounds.height<=0)throw new Error('The print area has invalid dimensions.');
  const paper=PAPER_SIZES[config.paper],landscape=config.orientation==='landscape';
  const width=landscape?paper.height:paper.width,height=landscape?paper.width:paper.height;
  const printableWidth=width-2*config.margin,printableHeight=height-2*config.margin;
  const scale=config.mode==='fit'?Math.min(printableWidth*PX_PER_MM/bounds.width,printableHeight*PX_PER_MM/bounds.height):config.scale/100;
  const tileWidth=printableWidth*PX_PER_MM/scale,tileHeight=printableHeight*PX_PER_MM/scale;
  // Tiny floating-point error at an exact boundary must not create a blank sheet.
  const columns=config.mode==='fit'?1:Math.max(1,Math.ceil(bounds.width/tileWidth-1e-9));
  const rows=config.mode==='fit'?1:Math.max(1,Math.ceil(bounds.height/tileHeight-1e-9));
  if(rows*columns>MAX_PRINT_PAGES)throw new Error(`This layout needs ${rows*columns} sheets. Use Fit to one sheet, reduce the scale or choose larger paper (maximum ${MAX_PRINT_PAGES} sheets).`);
  const pages=[];
  for(let row=0;row<rows;row++)for(let column=0;column<columns;column++)pages.push({number:pages.length+1,row,column,x:bounds.x+column*tileWidth-(config.mode==='fit'?(tileWidth-bounds.width)/2:0),y:bounds.y+row*tileHeight-(config.mode==='fit'?(tileHeight-bounds.height)/2:0),width:tileWidth,height:tileHeight});
  return {settings:config,bounds:{...bounds},paper:{width,height},printable:{width:printableWidth,height:printableHeight},scale,columns,rows,pages};
}
const SVG='http://www.w3.org/2000/svg';
function svgElement(doc,name,attrs) {const node=doc.createElementNS(SVG,name);for(const[key,value]of Object.entries(attrs))node.setAttribute(key,String(value));return node;}
let serial=0;
/** Scope cloned definitions so the on-screen canvas and other sheets cannot steal markers. */
export function scopeSVGIds(root, prefix) {
  const nodes=[root,...root.querySelectorAll('*')],ids=new Map();
  for(const node of nodes)if(node.id){ids.set(node.id,`${prefix}${node.id}`);node.id=`${prefix}${node.id}`;}
  for(const node of nodes)for(const attr of [...node.attributes]){
    let value=attr.value.replace(/url\(#([^\s)]+)\)/g,(match,id)=>ids.has(id)?`url(#${ids.get(id)})`:match);
    if(['href','xlink:href'].includes(attr.name)&&value.startsWith('#')&&ids.has(value.slice(1)))value=`#${ids.get(value.slice(1))}`;
    if(value!==attr.value)node.setAttribute(attr.name,value);
  }
  return root;
}
/** Source is the editor's safe SVG projection, never imported raw SVG/HTML. */
export function createPrintSheet(source, layout, doc=source.ownerDocument) {
  if((source.querySelectorAll('*').length+8)*layout.pages.length>100000)throw new Error('This print output is too complex. Use Fit to one sheet, reduce the scale or choose larger paper.');
  const root=doc.createElement('div');root.className='print-sheet';
  const style=doc.createElement('style');style.textContent=`@media print { @page { size: ${layout.paper.width}mm ${layout.paper.height}mm; margin: 0; } }`;root.append(style);
  const prefix=`gluffy-print-${++serial}-`;
  for(const page of layout.pages){
    const section=doc.createElement('section');section.className='print-page';section.setAttribute('aria-label',`Sheet ${page.number} of ${layout.pages.length}`);
    section.style.width=`${layout.paper.width}mm`;section.style.height=`${layout.paper.height}mm`;section.style.padding=`${layout.settings.margin}mm`;
    const out=scopeSVGIds(source.cloneNode(true),`${prefix}${page.number}-`);
    out.setAttribute('width',`${layout.printable.width}mm`);out.setAttribute('height',`${layout.printable.height}mm`);
    out.setAttribute('viewBox',layout.settings.mode==='fit'?`${layout.bounds.x} ${layout.bounds.y} ${layout.bounds.width} ${layout.bounds.height}`:`${page.x} ${page.y} ${page.width} ${page.height}`);
    out.setAttribute('preserveAspectRatio',layout.settings.mode==='fit'?'xMidYMid meet':'xMinYMin meet');
    out.setAttribute('overflow','hidden');
    // The final partial tile must not reveal shapes beyond the chosen canvas area.
    const defs=svgElement(doc,'defs',{}),clip=svgElement(doc,'clipPath',{id:`${prefix}${page.number}-area`,clipPathUnits:'userSpaceOnUse'});
    clip.append(svgElement(doc,'rect',layout.bounds));defs.append(clip);
    const content=svgElement(doc,'g',{'clip-path':`url(#${clip.id})`});
    for(const child of [...out.children])if(!['defs','desc','title'].includes(child.localName))content.append(child);
    out.append(defs,content);section.append(out);root.append(section);
  }
  return root;
}
/** Dashed boundaries are editing aids and are never included in exported/printed artwork. */
export function appendPageBreaks(host, layout) {
  const doc=host.ownerDocument;
  for(const page of layout.pages){
    const bounds=page;
    host.append(svgElement(doc,'rect',{x:bounds.x,y:bounds.y,width:bounds.width,height:bounds.height,fill:'none',stroke:'#956c28','stroke-width':1.2,'stroke-dasharray':'8 5','vector-effect':'non-scaling-stroke'}));
    const label=svgElement(doc,'text',{x:bounds.x+8,y:bounds.y+20,fill:'#73501c','font-size':16,'font-family':'Arial','paint-order':'stroke',stroke:'#fff','stroke-width':3,'stroke-linejoin':'round'});label.textContent=`Sheet ${page.number}`;host.append(label);
  }
}
