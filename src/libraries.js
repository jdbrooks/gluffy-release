import { createDocument, addShape, addConnector, serializeDocument } from './document.js';
import { iconCatalog, iconLicense } from './icon-catalog.js';

// All geometry in this module is independently authored. No vendor icons or logos.
const shape = (id, name, kind = 'rect', width = 170, height = 90) => ({ id, name, kind, width, height });
const basicShape = (...args) => ({ ...shape(...args), text: '', preserveAspectRatio: true });
export const libraries = [
  { id: 'basic', name: 'Basic shapes', shapes: [
    basicShape('basic-square', 'Square', 'rect', 120, 120),
    basicShape('basic-rectangle', 'Rectangle', 'rect', 170, 90),
    basicShape('basic-circle', 'Circle', 'ellipse', 120, 120),
    basicShape('basic-ellipse', 'Ellipse', 'ellipse', 170, 90),
    basicShape('basic-rounded-rectangle', 'Rounded rectangle', 'rect', 170, 90),
    basicShape('basic-diamond', 'Diamond', 'diamond', 120, 120),
    basicShape('basic-triangle', 'Triangle', 'rect', 140, 120),
  ] },
  { id: 'flowchart', name: 'Flowchart', shapes: [shape('process', 'Process'), shape('terminator', 'Start / End', 'ellipse'), shape('decision', 'Decision', 'diamond', 160, 120), shape('subprocess', 'Subprocess'), shape('document', 'Document'), shape('multidocument', 'Multiple documents'), shape('data', 'Data / Input'), shape('database', 'Database', 'rect', 140, 110), shape('delay', 'Delay'), shape('manual-input', 'Manual input'), shape('preparation', 'Preparation'), shape('off-page', 'Off-page reference', 'rect', 120, 100), shape('on-page', 'On-page reference', 'ellipse', 70, 70), shape('stored-data', 'Stored data'), shape('note', 'Note')] },
  { id: 'uml', name: 'Software / UML', shapes: [shape('uml-class', 'Class', 'rect', 210, 150), shape('uml-interface', 'Interface', 'rect', 190, 110), shape('uml-actor', 'Actor', 'rect', 80, 150), shape('uml-component', 'Component'), shape('uml-package', 'Package', 'rect', 200, 120), shape('use-case', 'Use case', 'ellipse'), shape('uml-state', 'State'), shape('uml-start', 'Initial state', 'ellipse', 45, 45), shape('uml-end', 'Final state', 'ellipse', 50, 50)] },
  { id: 'data', name: 'Data / ER', shapes: [shape('entity', 'Entity', 'rect', 200, 140), shape('weak-entity', 'Weak entity'), shape('relationship', 'Relationship', 'diamond', 150, 100), shape('attribute', 'Attribute', 'ellipse', 140, 70), shape('database', 'Database', 'rect', 140, 110), shape('table', 'Table', 'rect', 240, 150)] },
  { id: 'network', name: 'Network', shapes: [shape('cloud', 'Cloud', 'rect', 180, 110), shape('server', 'Server', 'rect', 100, 150), shape('computer', 'Computer', 'rect', 160, 120), shape('router', 'Router', 'rect', 140, 80), shape('switch', 'Switch', 'rect', 180, 70), shape('firewall', 'Firewall', 'rect', 160, 100), shape('mobile', 'Mobile device', 'rect', 75, 135), shape('storage', 'Storage', 'rect', 150, 100), shape('wireless-modem', 'Wireless modem', 'rect', 150, 110), shape('modem', 'Modem', 'rect', 150, 80), shape('rack-server', 'Rack server', 'rect', 180, 65), shape('rack', 'Equipment rack', 'rect', 130, 210), shape('telephone', 'Telephone', 'rect', 140, 110), shape('printer', 'Printer', 'rect', 150, 130), shape('copier', 'Copier', 'rect', 140, 180), shape('comm-link', 'Communication link', 'rect', 170, 80)] },
  { id: 'organisation', name: 'Organisation', shapes: [shape('person-card', 'Person / Role', 'rect', 190, 100), shape('team-card', 'Team', 'rect', 220, 130), shape('org-unit', 'Organisation unit', 'rect', 210, 110)] },
  { id: 'containers', name: 'Tables / Swimlanes', shapes: [shape('table', 'Table', 'rect', 300, 180), shape('swimlane-horizontal', 'Horizontal swimlanes', 'rect', 600, 300), shape('swimlane-vertical', 'Vertical swimlanes', 'rect', 600, 300)] },
  { id: 'floorplan', name: 'Floor plan', shapes: [shape('room', 'Room', 'rect', 300, 240), shape('door', 'Door', 'rect', 100, 100), shape('window', 'Window', 'rect', 150, 35), shape('desk', 'Desk', 'rect', 150, 90), shape('round-table', 'Round table', 'ellipse', 110, 110), shape('chair', 'Chair', 'rect', 65, 75), shape('stairs', 'Stairs', 'rect', 130, 170)] },
  { id: 'mindmap', name: 'Mind map', shapes: [shape('mindmap-central', 'Central idea', 'ellipse', 210, 110), shape('mindmap-topic', 'Topic'), shape('mindmap-note', 'Supporting idea', 'rect', 180, 80)] },
  { id: 'bpmn', name: 'BPMN', shapes: [shape('bpmn-start','Start event','ellipse',70,70),shape('bpmn-intermediate','Intermediate event','ellipse',70,70),shape('bpmn-end','End event','ellipse',70,70),shape('bpmn-message','Message event','ellipse',75,75),shape('bpmn-timer','Timer event','ellipse',75,75),shape('bpmn-task','Task','rect',180,100),shape('bpmn-subprocess','Collapsed subprocess','rect',180,110),shape('bpmn-exclusive','Exclusive gateway','diamond',100,100),shape('bpmn-parallel','Parallel gateway','diamond',100,100),shape('bpmn-pool','Pool','rect',600,220)] },
  { id: 'wireframe', name: 'Wireframe', shapes: [shape('wire-window','Window','rect',380,260),shape('wire-panel','Panel','rect',260,180),shape('wire-button','Button','rect',140,50),shape('wire-input','Text input','rect',240,50),shape('wire-checkbox','Checkbox','rect',160,44),shape('wire-radio','Radio option','rect',160,44),shape('wire-select','Dropdown','rect',240,50),shape('wire-tabs','Tabs','rect',300,160),shape('wire-list','List','rect',240,180),shape('wire-progress','Progress','rect',260,35),shape('wire-toggle','Toggle','rect',90,44),shape('wire-avatar','Avatar','ellipse',90,90)] },
  { id:'charts',name:'Charts',shapes:[shape('chart-bar','Bar chart','rect',360,240),shape('chart-pie','Pie chart','rect',320,260)] },
];
for(const category of new Set(iconCatalog.map(i=>i.category))) libraries.push({id:'icons-'+category.toLowerCase().replace(/\s+/g,'-'),name:'Lucide / '+category,optional:true,shapes:iconCatalog.filter(i=>i.category===category).map(i=>({...shape(i.id,i.name,'rect',72,72),tags:i.tags,fillNone:true}))});
const icons = new Map(iconCatalog.map(i=>[i.id,i]));
const definitions = new Map(libraries.flatMap(l => l.shapes).map(s => [s.id, s]));
// Stencil identifiers observed in public native exports, not guessed names.
const nativeStencils = {
  process: ['gluffy:stencil/stencil.rectangle.basic_v1', 'gluffy:object/shape.basic.basic_v1.default.rectangle'],
  terminator: ['gluffy:stencil/stencil.start_end.flowchart_v1', 'gluffy:object/shape.flowchart.flowchart_v1.default.start_end'],
  document: ['gluffy:stencil/stencil.document.flowchart_v1', 'gluffy:object/shape.flowchart.flowchart_v1.default.document'],
  data: ['gluffy:stencil/stencil.rhombus.basic_v1', 'gluffy:object/shape.flowchart.flowchart_v1.default.input_output'],
  decision: ['gluffy:stencil/stencil.diamond.basic_v1', 'gluffy:object/shape.flowchart.flowchart_v1.default.decision'],
  'on-page': ['gluffy:stencil/stencil.ellipse.basic_v1', 'gluffy:object/shape.flowchart.flowchart_v1.default.connector'],
};
const stencilShapes = new Map(Object.entries(nativeStencils).map(([id,[tid]])=>[tid,id]));
// Exact native stencil IDs only. These map to original generic drawings, not vendor assets.
export const networkStencilShapes = Object.freeze({
  comm_link:'comm-link', switch_3d:'switch', wireless_modem_3d:'wireless-modem',
  rack_server_1u_3d:'rack-server', hub_3d:'switch', multi_u_server_3d:'server',
  cloud:'cloud', modem_3d:'modem', rack_2d:'rack', workstation_lcd_3d:'computer',
  telephone_3d:'telephone', printer_3d:'printer', copier_3d:'copier', router_3d:'router', firewall_3d:'firewall',
});
for(const [native,id] of Object.entries(networkStencilShapes)) stencilShapes.set(`gluffy:stencil/stencil.${native}.network_v3`,id);
function shapeIdOf(raw) { return definitions.has(raw?.gluffy?.shapeId) ? raw.gluffy.shapeId : stencilShapes.get(raw?.graphic?.Shape?.tid); }
export const templates = [
  { id: 'blank', name: 'Blank diagram', description: 'Start with an empty page.' },
  { id: 'flowchart', name: 'Decision flowchart', description: 'A process with a decision and two outcomes.' },
  { id: 'network', name: 'Small network', description: 'A generic network of clients, router, server and storage.' },
  { id: 'uml', name: 'Class diagram', description: 'Three editable UML-style class cards.' },
  { id: 'organisation', name: 'Organisation chart', description: 'A team lead and three functional roles.' },
  { id: 'swimlane', name: 'Swimlane process', description: 'A three-lane process starter.' },
  { id: 'mindmap', name: 'Mind map', description: 'A central idea with four branches.' },
  { id: 'erd', name: 'Entity relationship', description: 'Customers, orders and items as editable entity cards.' },
  { id: 'floorplan', name: 'Room layout', description: 'A generic room with a door, window and furniture.' },
  { id: 'table', name: 'Comparison table', description: 'An editable table with three columns.' },
  {id:'bpmn',name:'BPMN process',description:'Events, a task and a gateway inside a participant pool.'},
  {id:'wireframe',name:'Form wireframe',description:'A simple window with editable labels and common controls.'},
  {id:'charts',name:'Charts',description:'Bar and pie charts with editable local data.'},
];

const clone = value => JSON.parse(JSON.stringify(value));
function locate(doc, id) {
  const stack = [...doc.stage.objects];
  while (stack.length) { const object = stack.pop(); if (String(object.id) === String(id)) return object; if (Array.isArray(object.children)) stack.push(...object.children); }
  throw new Error('The selected shape no longer exists.');
}
function ensureUnlocked(doc, raw) {
  if (raw.lockShape || doc.stage.layers?.some(l => l.guid === raw.layerId && l.locked)) throw new Error('This object is locked.');
  function ancestors(objects,locked=false) { for(const object of objects) { if(object===raw&&locked) throw new Error('This object belongs to a locked group.'); if(Array.isArray(object.children)) ancestors(object.children,locked||!!object.lockShape); } }
  ancestors(doc.stage.objects);
}
function commitDocument(doc, next) { syncLibraryResources(next); serializeDocument(next); for (const key of Object.keys(doc)) delete doc[key]; for (const key of Object.keys(next)) Object.defineProperty(doc,key,{value:next[key],enumerable:true,writable:true,configurable:true}); }
export function insertLibraryShape(doc, shapeId, props = {}) {
  const definition = definitions.get(shapeId);
  if (!definition) throw new Error('Choose an available library shape.');
  const next = clone(doc);
  const activeLayer = next.stage.layers?.find(l => l.active) || next.stage.layers?.[0];
  if (activeLayer?.locked || activeLayer?.visible === false) throw new Error('Choose a visible, unlocked layer before adding shapes.');
  const id = addShape(next, definition.kind, { width: definition.width, height: definition.height, text: definition.text ?? (icons.has(shapeId) ? '' : definition.name), ...(icons.has(shapeId)?{fill:'none'}:{}), ...props });
  const raw = locate(next, id);
  raw.gluffy = { ...(raw.gluffy || {}), shapeId };
  if (shapeId === 'basic-square' || shapeId === 'basic-rectangle') raw.graphic.Shape.cornerRadius = 0;
  if (shapeId === 'table') raw.gluffy.table = { rows: 3, columns: 3, cells: [['Column 1', 'Column 2', 'Column 3'], ['Value', 'Value', 'Value'], ['Value', 'Value', 'Value']] };
  if (shapeId.startsWith('swimlane-')) raw.gluffy.swimlane = { orientation: shapeId.endsWith('vertical') ? 'vertical' : 'horizontal', titles: ['Lane 1', 'Lane 2', 'Lane 3'] };
  if (raw.gluffy.table || raw.gluffy.swimlane) raw.children=[];
  if (shapeId === 'uml-class') raw.gluffy.sections = ['ClassName', '+ attribute: Type', '+ operation(): Type'];
  if (shapeId === 'entity') raw.gluffy.sections = ['Entity', 'PK id', 'attribute'];
  if (shapeId.startsWith('chart-')) {raw.gluffy.chart={type:shapeId==='chart-pie'?'pie':'bar',data:[{label:'A',value:30},{label:'B',value:50},{label:'C',value:20}]};raw.children=[];}
  if(icons.has(shapeId)) {raw.gluffy.icon={catalog:'lucide-static',version:'1.68.0',id:shapeId.slice(5)};raw.children=[];}
  if (nativeStencils[shapeId]) {
    raw.graphic.Shape.tid=nativeStencils[shapeId][0]; raw.uid=nativeStencils[shapeId][1];
  } else if (['rect','ellipse','diamond'].includes(definition.kind)&&!pathFor(shapeId,raw.width,raw.height,raw)) {
    // Shapes without custom paths use the established native primitive schema.
  } else {
    raw.uid='gluffy:object/shape.basic.basic_v1.default.svg';
    raw.graphic={type:'Svg',Svg:{...raw.graphic.Shape,embeddedResourceId:undefined}};
    delete raw.graphic.Svg.tid;
  }
  commitDocument(doc, next);
  return id;
}

function scaleIconPath(path,w,h) {
  const tokens=path.match(/[MmZzLlHhVvCcSsQqTtAa]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi)||[];
  let command='',index=0;
  return tokens.map(token=>{if(/^[a-z]$/i.test(token)){command=token.toUpperCase();index=0;return token;}const value=Number(token),part=index++,factor=command==='H'?w/24:command==='V'?h/24:command==='A'?([0,5].includes(part%7)?w/24:[1,6].includes(part%7)?h/24:1):(part%2?h:w)/24;return String(Number((value*factor).toFixed(4)));}).join(' ');
}
function pathFor(id, w, h, raw) {
  const n = value => Number(value.toFixed(3));
  const p = (x, y) => `${n(x * w / 100)} ${n(y * h / 100)}`;
  const polygon = points => `M${points.map(([x, y]) => p(x, y)).join(' L')} Z`;
  const box = `M0 0 H${w} V${h} H0 Z`;
  const line = (a,b,c,d) => `M${p(a,b)} L${p(c,d)}`;
  const ellipse=(cx,cy,rx,ry)=>`M${p(cx+rx,cy)} A${p(rx,ry)} 0 1 0 ${p(cx-rx,cy)} A${p(rx,ry)} 0 1 0 ${p(cx+rx,cy)} Z`;
  const rounded=`M${p(8,0)} H${n(w*.92)} Q${p(100,0)} ${p(100,10)} V${n(h*.9)} Q${p(100,100)} ${p(92,100)} H${n(w*.08)} Q${p(0,100)} ${p(0,90)} V${n(h*.1)} Q0 0 ${p(8,0)} Z`;
  if(icons.has(id))return scaleIconPath(icons.get(id).path,w,h);
  switch (id) {
    case 'basic-rounded-rectangle': return rounded;
    case 'basic-triangle': return polygon([[50,0],[100,100],[0,100]]);
    case 'process': case 'org-unit': case 'mindmap-topic': case 'mindmap-note': return box;
    case 'decision': case 'relationship': return polygon([[50,0],[100,50],[50,100],[0,50]]);
    case 'terminator': case 'uml-state': return `M${p(20,0)} H${n(w*.8)} A${p(20,50)} 0 0 1 ${p(80,100)} H${n(w*.2)} A${p(20,50)} 0 0 1 ${p(20,0)} Z`;
    case 'subprocess': return `${box} ${line(8,0,8,100)} ${line(92,0,92,100)}`;
    case 'document': return `M0 0 H${w} V${n(h*.85)} C${p(65,65)} ${p(35,110)} ${p(0,85)} Z`;
    case 'multidocument': return `M${p(8,0)} H${w} V${n(h*.75)} M${p(4,5)} H${n(w*.96)} V${n(h*.8)} M0 ${n(h*.1)} H${n(w*.92)} V${n(h*.87)} C${p(60,70)} ${p(30,110)} ${p(0,90)} Z`;
    case 'data': return polygon([[18,0],[100,0],[82,100],[0,100]]);
    case 'manual-input': return polygon([[0,20],[100,0],[100,100],[0,100]]);
    case 'preparation': return polygon([[18,0],[82,0],[100,50],[82,100],[18,100],[0,50]]);
    case 'off-page': return polygon([[0,0],[100,0],[100,70],[50,100],[0,70]]);
    case 'delay': return `M0 0 H${n(w*.5)} A${p(50,50)} 0 0 1 ${p(50,100)} H0 Z`;
    case 'stored-data': return `M${p(18,0)} H${w} C${p(75,20)} ${p(75,80)} ${p(100,100)} H${n(w*.18)} C${p(-6,80)} ${p(-6,20)} ${p(18,0)} Z`;
    case 'database': case 'storage': return `M0 ${n(h*.15)} A${p(50,15)} 0 0 1 ${p(100,15)} V${n(h*.85)} A${p(50,15)} 0 0 1 ${p(0,85)} Z M0 ${n(h*.15)} A${p(50,15)} 0 0 0 ${p(100,15)} ${id === 'storage' ? `M0 ${n(h*.43)} A${p(50,15)} 0 0 0 ${p(100,43)}` : ''}`;
    case 'note': return `${polygon([[0,0],[75,0],[100,25],[100,100],[0,100]])} M${p(75,0)} V${n(h*.25)} H${w}`;
    case 'uml-class': case 'entity': return `${box} ${line(0,28,100,28)} ${line(0,63,100,63)}`;
    case 'weak-entity': return `${box} M${p(5,8)} H${n(w*.95)} V${n(h*.92)} H${n(w*.05)} Z`;
    case 'uml-interface': return `${box} ${line(0,35,100,35)}`;
    case 'uml-component': return `${box} M${p(0,20)} H${n(w*.17)} V${n(h*.4)} H0 Z M${p(0,60)} H${n(w*.17)} V${n(h*.8)} H0 Z`;
    case 'uml-package': return `M0 ${n(h*.18)} V0 H${n(w*.4)} V${n(h*.18)} H${w} V${h} H0 Z M0 ${n(h*.18)} H${n(w*.4)}`;
    case 'uml-actor': return `M${p(50,25)} a${p(12,12)} 0 1 0 0 ${n(-h*.24)} a${p(12,12)} 0 1 0 0 ${n(h*.24)} ${line(50,25,50,65)} ${line(15,38,85,38)} M${p(20,100)} L${p(50,65)} L${p(80,100)}`;
    case 'uml-end': return `M${p(50,0)} A${p(50,50)} 0 1 1 ${p(49.999,0)} Z M${p(50,15)} A${p(35,35)} 0 1 0 ${p(49.999,15)} Z`;
    case 'cloud': return `M${p(20,85)} C${p(-8,85)} ${p(-7,40)} ${p(15,40)} C${p(5,5)} ${p(45,-2)} ${p(55,22)} C${p(78,-5)} ${p(105,20)} ${p(91,44)} C${p(115,62)} ${p(100,92)} ${p(80,85)} Z`;
    case 'server': return `${box} ${line(0,25,100,25)} ${line(0,50,100,50)} ${line(0,75,100,75)} ${line(12,12,30,12)} ${line(12,38,30,38)} ${line(12,63,30,63)} ${line(12,88,30,88)}`;
    case 'computer': return `M0 0 H${w} V${n(h*.72)} H0 Z M${p(42,72)} V${n(h*.92)} H${n(w*.2)} V${h} H${n(w*.8)} V${n(h*.92)} H${n(w*.58)} V${n(h*.72)}`;
    case 'mobile': return `M${p(10,0)} H${n(w*.9)} Q${p(100,0)} ${p(100,8)} V${n(h*.92)} Q${p(100,100)} ${p(90,100)} H${n(w*.1)} Q${p(0,100)} ${p(0,92)} V${n(h*.08)} Q0 0 ${p(10,0)} Z ${line(0,12,100,12)} ${line(0,85,100,85)} ${line(40,93,60,93)}`;
    case 'router': return `${polygon([[10,10],[90,10],[100,35],[100,90],[0,90],[0,35]])} ${line(0,35,100,35)} ${line(15,65,38,65)} ${line(62,65,85,65)} M${p(32,55)} L${p(42,65)} L${p(32,75)} M${p(68,55)} L${p(58,65)} L${p(68,75)}`;
    case 'switch': return `${box} ${Array.from({length:6},(_,i)=>`M${p(7+i*15,35)} H${n(w*(.17+i*.15))} V${n(h*.7)} H${n(w*(.07+i*.15))} Z`).join(' ')}`;
    case 'modem': return `${polygon([[8,15],[92,15],[100,35],[100,85],[0,85],[0,35]])} ${line(0,35,100,35)} ${line(12,60,20,60)} ${line(30,60,38,60)} ${line(48,60,56,60)} ${line(70,60,88,60)}`;
    case 'wireless-modem': return `${polygon([[0,55],[100,55],[100,95],[0,95]])} ${line(0,72,100,72)} ${line(15,85,25,85)} ${line(40,85,50,85)} M${p(77,55)} V${n(h*.12)} M${p(65,28)} Q${p(55,12)} ${p(65,0)} M${p(89,28)} Q${p(99,12)} ${p(89,0)}`;
    case 'rack-server': return `${box} ${line(9,0,9,100)} ${line(91,0,91,100)} ${line(18,35,60,35)} ${line(18,65,60,65)} M${p(75,35)} H${n(w*.83)} V${n(h*.65)} H${n(w*.75)} Z`;
    case 'rack': return `${box} ${line(10,0,10,100)} ${line(90,0,90,100)} ${Array.from({length:6},(_,i)=>`M${p(15,7+i*15)} H${n(w*.85)} V${n(h*(.17+i*.15))} H${n(w*.15)} Z`).join(' ')}`;
    case 'telephone': return `${polygon([[10,35],[90,35],[100,95],[0,95]])} M${p(10,15)} Q${p(50,-5)} ${p(90,15)} V${n(h*.4)} H${n(w*.7)} V${n(h*.28)} Q${p(50,20)} ${p(30,28)} V${n(h*.4)} H${n(w*.1)} Z ${[0,1,2].map(r=>[0,1,2].map(c=>line(38+c*12,52+r*13,43+c*12,52+r*13)).join(' ')).join(' ')}`;
    case 'printer': return `M${p(20,32)} V0 H${n(w*.8)} V${n(h*.32)} M0 ${n(h*.32)} H${w} V${n(h*.76)} H${n(w*.8)} M${p(20,76)} H0 V${n(h*.32)} M${p(20,65)} H${n(w*.8)} V${h} H${n(w*.2)} Z ${line(30,78,70,78)} ${line(30,89,70,89)} ${line(78,44,88,44)}`;
    case 'copier': return `${polygon([[10,18],[90,18],[100,33],[100,95],[0,95],[0,33]])} M${p(10,18)} V${n(h*.05)} H${n(w*.9)} V${n(h*.18)} ${line(0,33,100,33)} M${p(15,45)} H${n(w*.85)} V${n(h*.65)} H${n(w*.15)} Z ${line(0,76,100,76)} ${line(30,85,70,85)} ${line(10,95,10,100)} ${line(90,95,90,100)}`;
    case 'comm-link': return polygon([[0,40],[38,40],[30,5],[100,60],[62,60],[70,95]]);
    case 'bpmn-start': return ellipse(50,50,48,48);
    case 'bpmn-intermediate': return `${ellipse(50,50,48,48)} ${ellipse(50,50,40,40)}`;
    case 'bpmn-end': return `${ellipse(50,50,48,48)} ${ellipse(50,50,43,43)}`;
    case 'bpmn-message': return `${ellipse(50,50,48,48)} ${polygon([[20,33],[80,33],[80,67],[20,67]])} M${p(20,33)} L${p(50,53)} L${p(80,33)}`;
    case 'bpmn-timer': return `${ellipse(50,50,48,48)} ${ellipse(50,50,35,35)} M${p(50,25)} V${n(h*.5)} L${p(68,60)} ${line(50,15,50,21)} ${line(50,79,50,85)} ${line(15,50,21,50)} ${line(79,50,85,50)}`;
    case 'bpmn-task': return rounded;
    case 'bpmn-subprocess': return `${rounded} M${p(44,78)} H${n(w*.56)} V${n(h*.96)} H${n(w*.44)} Z ${line(50,82,50,92)} ${line(47,87,53,87)}`;
    case 'bpmn-exclusive': return `${polygon([[50,0],[100,50],[50,100],[0,50]])} ${line(35,35,65,65)} ${line(65,35,35,65)}`;
    case 'bpmn-parallel': return `${polygon([[50,0],[100,50],[50,100],[0,50]])} ${line(50,28,50,72)} ${line(28,50,72,50)}`;
    case 'bpmn-pool': return `${box} ${line(8,0,8,100)}`;
    case 'wire-window': return `${box} ${line(0,12,100,12)} ${ellipse(4,6,1,1.5)} ${ellipse(8,6,1,1.5)} ${ellipse(12,6,1,1.5)}`;
    case 'wire-panel': return `${box} ${line(0,18,100,18)}`;
    case 'wire-button': return rounded;
    case 'wire-input': return `${box} ${line(7,25,7,75)}`;
    case 'wire-checkbox': return `M${p(0,12)} H${n(w*.2)} V${n(h*.88)} H0 Z M${p(3,50)} L${p(8,70)} L${p(17,30)}`;
    case 'wire-radio': return `${ellipse(10,50,9,35)} ${ellipse(10,50,4,16)}`;
    case 'wire-select': return `${box} ${line(82,0,82,100)} M${p(87,40)} L${p(91,65)} L${p(95,40)}`;
    case 'wire-tabs': return `M0 ${n(h*.18)} V0 H${n(w*.3)} V${n(h*.18)} H${w} V${h} H0 Z M${p(30,18)} H0 M${p(33,0)} H${n(w*.63)} V${n(h*.18)} M${p(66,0)} H${w} V${n(h*.18)}`;
    case 'wire-list': return `${box} ${[25,50,75].map(y=>line(0,y,100,y)).join(' ')} ${[12.5,37.5,62.5,87.5].map(y=>`${ellipse(7,y,1.5,2)} ${line(15,y,85,y)}`).join(' ')}`;
    case 'wire-progress': return `${box} M${p(2,15)} H${n(w*.6)} V${n(h*.85)} H${n(w*.02)} Z`;
    case 'wire-toggle': return `${rounded} ${ellipse(73,50,20,40)}`;
    case 'wire-avatar': return `${ellipse(50,50,48,48)} ${ellipse(50,35,15,15)} M${p(20,85)} Q${p(50,43)} ${p(80,85)}`;
    case 'chart-bar': {const data=getChartData(raw),max=Math.max(1,...data.map(d=>d.value));return `${line(10,5,10,82)} ${line(10,82,98,82)} ${data.map((d,i)=>{const x=15+i*80/data.length,bw=60/data.length,y=82-d.value/max*68;return polygon([[x,82],[x,y],[x+bw,y],[x+bw,82]]);}).join(' ')}`;}
    case 'chart-pie': {const data=getChartData(raw),total=data.reduce((sum,d)=>sum+d.value,0),cx=w*.36,cy=h*.43,r=Math.min(w*.34,h*.36),full=`M${n(cx+r)} ${n(cy)} A${n(r)} ${n(r)} 0 1 0 ${n(cx-r)} ${n(cy)} A${n(r)} ${n(r)} 0 1 0 ${n(cx+r)} ${n(cy)} Z`;if(!total)return full;let angle=-Math.PI/2;return data.filter(d=>d.value>0).map(d=>{const start=angle,delta=d.value/total*Math.PI*2;angle+=delta;if(delta>=Math.PI*2-.000001)return full;const a=[cx+r*Math.cos(start),cy+r*Math.sin(start)],b=[cx+r*Math.cos(angle),cy+r*Math.sin(angle)];return `M${n(cx)} ${n(cy)} L${a.map(n).join(' ')} A${n(r)} ${n(r)} 0 ${delta>Math.PI?1:0} 1 ${b.map(n).join(' ')} Z`;}).join(' ');}
    case 'firewall': return `${box} ${line(0,33,100,33)} ${line(0,66,100,66)} ${line(25,0,25,33)} ${line(75,0,75,33)} ${line(50,33,50,66)} ${line(25,66,25,100)} ${line(75,66,75,100)}`;
    case 'person-card': return `${box} M${p(20,18)} a${p(8,12)} 0 1 0 0 ${n(h*.24)} a${p(8,12)} 0 1 0 0 ${n(-h*.24)} M${p(7,70)} Q${p(20,40)} ${p(33,70)} ${line(43,35,88,35)} ${line(43,60,80,60)}`;
    case 'team-card': return `${box} ${line(0,30,100,30)} ${line(15,55,85,55)} ${line(15,75,70,75)}`;
    case 'room': return `${box} M${p(3,4)} H${n(w*.97)} V${n(h*.96)} H${n(w*.03)} Z`;
    case 'door': return `M0 0 V${h} H${w} M0 0 A${p(100,100)} 0 0 1 ${p(100,100)}`;
    case 'window': return `${box} ${line(0,50,100,50)} ${line(50,0,50,100)}`;
    case 'desk': return `${box} M${p(8,10)} H${n(w*.92)} V${n(h*.9)} H${n(w*.08)} Z`;
    case 'chair': return `M${p(10,0)} H${n(w*.9)} V${n(h*.4)} H${w} V${n(h*.9)} H0 V${n(h*.4)} H${n(w*.1)} Z ${line(0,40,100,40)}`;
    case 'stairs': return `${box} ${Array.from({length:8},(_,i)=>line(0,(i+1)*100/9,100,(i+1)*100/9)).join(' ')} M${p(50,90)} V${n(h*.1)} M${p(35,25)} L${p(50,10)} L${p(65,25)}`;
    case 'table': { const rows=boundedCount(raw?.gluffy?.table?.rows), cols=boundedCount(raw?.gluffy?.table?.columns); return `${box} ${Array.from({length:rows-1},(_,i)=>line(0,(i+1)*100/rows,100,(i+1)*100/rows)).join(' ')} ${Array.from({length:cols-1},(_,i)=>line((i+1)*100/cols,0,(i+1)*100/cols,100)).join(' ')}`; }
    case 'swimlane-horizontal': { const count=boundedCount(raw?.gluffy?.swimlane?.titles?.length); return `${box} ${line(12,0,12,100)} ${Array.from({length:count-1},(_,i)=>line(0,(i+1)*100/count,100,(i+1)*100/count)).join(' ')}`; }
    case 'swimlane-vertical': { const count=boundedCount(raw?.gluffy?.swimlane?.titles?.length); return `${box} ${line(0,16,100,16)} ${Array.from({length:count-1},(_,i)=>line((i+1)*100/count,0,(i+1)*100/count,100)).join(' ')}`; }
    default: return null;
  }
}

export function shapePath(objectOrId, width = 170, height = 90) {
  const raw = typeof objectOrId === 'object' ? objectOrId.raw || objectOrId : null;
  const id = typeof objectOrId === 'string' ? objectOrId : shapeIdOf(raw);
  const w = Math.max(1, Math.min(100000, Number(width) || 170)), h = Math.max(1, Math.min(100000, Number(height) || 90));
  return pathFor(id, w, h, raw);
}
export function getShapeOutline(object, width, height) {
  const raw = object?.raw || object;
  const definition = definitions.get(shapeIdOf(raw));
  const d = shapePath(raw, width ?? raw?.width, height ?? raw?.height);
  if (d) return { type: 'path', d, fillNone: icons.has(definition?.id)||['uml-actor','door'].includes(definition?.id) };
  return { type: definition?.kind === 'ellipse' ? 'ellipse' : definition?.kind === 'diamond' ? 'diamond' : 'rect' };
}

const boundedCount=value=>Number.isInteger(value)&&value>=1&&value<=30?value:3;
export function getTableCells(object) {
  const raw = object.raw || object, table = raw.gluffy?.table;
  if (!table) return [];
  const rows=boundedCount(table.rows),columns=boundedCount(table.columns),width = raw.width / columns, height = raw.height / rows;
  return Array.from({length:rows},(_,r)=>Array.from({length:columns},(_,c)=>({row:r,column:c,text:String(table.cells?.[r]?.[c] ?? '').slice(0,4000),x:c*width,y:r*height,width,height}))).flat();
}
export function setTableCell(doc, id, row, column, text) {
  const next=clone(doc), raw=locate(next,id); ensureUnlocked(next,raw); const table=raw.gluffy?.table;
  if (!table || !Number.isInteger(row) || !Number.isInteger(column) || row<0 || column<0 || row>=table.rows || column>=table.columns) throw new Error('Choose a valid table cell.');
  table.cells[row][column]=String(text).slice(0,4000); commitDocument(doc,next);
}
export function resizeTable(doc,id,rows,columns) {
  if (![rows,columns].every(n=>Number.isInteger(n)&&n>0&&n<=30)) throw new Error('Tables support 1 to 30 rows and columns.');
  const next=clone(doc),raw=locate(next,id); ensureUnlocked(next,raw); const old=raw.gluffy?.table;
  if(!old) throw new Error('Choose a table.');
  raw.gluffy.table={...old,rows,columns,cells:Array.from({length:rows},(_,r)=>Array.from({length:columns},(_,c)=>old.cells[r]?.[c] || ''))}; commitDocument(doc,next);
}
export function setSwimlaneTitles(doc,id,titles) {
  if(!Array.isArray(titles)||titles.length<1||titles.length>30) throw new Error('Use between 1 and 30 swimlanes.');
  const next=clone(doc),raw=locate(next,id); ensureUnlocked(next,raw);
  if(!raw.gluffy?.swimlane) throw new Error('Choose a swimlane container.');
  raw.gluffy.swimlane.titles=titles.map(t=>String(t).slice(0,200)); commitDocument(doc,next);
}
export function getChartData(object) {
  const raw=object?.raw||object,data=raw?.gluffy?.chart?.data;
  return (Array.isArray(data)?data:[]).slice(0,16).map(d=>({label:String(d?.label??'').slice(0,50),value:typeof d?.value==='number'&&Number.isFinite(d.value)&&d.value>=0&&d.value<=1e9?d.value:0}));
}
export function setChartData(doc,id,data) {
  if(!Array.isArray(data)||data.length<1||data.length>16||data.some(d=>!d||typeof d.label!=='string'||typeof d.value!=='number'||!Number.isFinite(d.value)||d.value<0||d.value>1e9)) throw new Error('Charts support 1 to 16 labelled values between zero and one billion.');
  const next=clone(doc),raw=locate(next,id);ensureUnlocked(next,raw);
  if(!['chart-bar','chart-pie'].includes(raw.gluffy?.shapeId)||!raw.gluffy?.chart)throw new Error('Choose an editable chart.');
  raw.gluffy.chart.data=data.map(d=>({label:d.label.slice(0,50),value:d.value}));commitDocument(doc,next);
}
export function getChartLabels(object) {
  const raw=object?.raw||object,data=getChartData(raw),w=Math.max(1,Math.min(100000,Number(raw?.width)||360)),h=Math.max(1,Math.min(100000,Number(raw?.height)||240));
  if(!data.length)return [];
  if(raw.gluffy?.chart?.type==='pie') {const total=data.reduce((sum,d)=>sum+d.value,0),r=Math.min(w*.34,h*.36);let angle=-Math.PI/2;return data.flatMap((d,i)=>{const mid=angle+(total?d.value/total*Math.PI:0);angle+=total?d.value/total*Math.PI*2:0;return [{text:`${i+1}. ${d.label.slice(0,16)}: ${d.value}`,x:w*.82,y:h*(.1+i*.8/data.length)},...(d.value>0?[{text:String(i+1),x:w*.36+Math.cos(mid)*r*.65,y:h*.43+Math.sin(mid)*r*.65}]:[])];});}
  const max=Math.max(1,...data.map(d=>d.value));return data.flatMap((d,i)=>[{text:d.label.slice(0,16),x:w*(.15+(i+.375)*.8/data.length),y:h*.92},{text:String(d.value),x:w*(.15+(i+.375)*.8/data.length),y:h*(.78-d.value/max*.68)}]);
}

const MAX_IMAGE = 8 * 1024 * 1024;
const allowedSVG = new Set(['svg','g','path','rect','circle','ellipse','line','polyline','polygon','text','tspan','title','desc']);
const geometricAttrs = new Set(['x','y','x1','y1','x2','y2','width','height','cx','cy','r','rx','ry','stroke-width','opacity','fill-opacity','stroke-opacity','font-size','stroke-miterlimit','textLength','dx','dy']);
const literalAttrs = new Set(['fill-rule','clip-rule','stroke-linecap','stroke-linejoin','text-anchor','dominant-baseline','font-weight','font-style']);
const escapeXML = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const colorValue = s => /^(?:#[\da-f]{3,8}|[a-z]{1,24}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%]+\))$/i.test(s);
/** Strict standalone SVG subset. Unsupported XML/content is refused, never executed. */
export function sanitizeSVG(source) {
  if(typeof source!=='string'||source.length>MAX_IMAGE) throw new Error('The SVG image is too large.');
  if(/<!DOCTYPE|<!ENTITY|<\?(?!xml\b)|<\s*(?:script|foreignObject|iframe|image|use|style|animate|set|filter)\b/i.test(source)) throw new Error('This SVG contains active, external or unsupported content. Use a plain geometric SVG or a PNG/JPG.');
  source=source.replace(/^\s*<\?xml[^?]*\?>/i,'').replace(/<!--[\s\S]*?-->/g,'');
  const tags=source.match(/<[^>]*>|[^<]+/g)||[], stack=[], output=[]; let roots=0;
  if(tags.join('')!==source) throw new Error('Malformed SVG image.');
  for(const token of tags) {
    if(!token.startsWith('<')) { if(token.trim()) { if(!['text','tspan','title','desc'].includes(stack.at(-1))) throw new Error('Unsupported SVG text content.'); output.push(escapeXML(token.replace(/&(?:amp|lt|gt|quot|apos);/g,m=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"}[m])))); } continue; }
    const close=/^<\/([A-Za-z][\w-]*)\s*>$/.exec(token);
    if(close) { if(stack.pop()!==close[1]) throw new Error('Malformed SVG nesting.'); output.push(`</${close[1]}>`); continue; }
    const match=/^<([A-Za-z][\w-]*)([\s\S]*?)(\/?)>$/.exec(token);
    if(!match||!allowedSVG.has(match[1])) throw new Error('This SVG uses an unsupported element.');
    const [,name,rest,self]=match;
    if(!stack.length) { if(name!=='svg'||++roots>1) throw new Error('An SVG must have one root element.'); }
    else if(name==='svg') throw new Error('Nested SVG roots are unsupported.');
    const attrs=[]; let remainder=rest; const seen=new Set();
    while(remainder.trim()) {
      const attr=/^\s+([A-Za-z_:][\w:.-]*)\s*=\s*(["'])([\s\S]*?)\2/.exec(remainder);
      if(!attr) throw new Error('Malformed SVG attributes.');
      remainder=remainder.slice(attr[0].length); const [,key,,value]=attr;
      if(seen.has(key)) throw new Error('Duplicate SVG attribute.'); seen.add(key);
      if(/^on/i.test(key)||key==='style'||/href|src/i.test(key)||/[<&]/.test(value)) throw new Error('SVG event handlers, links and styles are not allowed.');
      let safe=false;
      if(key==='xmlns') { if(value!=='http://www.w3.org/2000/svg') throw new Error('Unsupported SVG namespace.'); continue; }
      if(geometricAttrs.has(key)) safe=/^-?(?:\d*\.)?\d+(?:e[+-]?\d+)?%?$/i.test(value)&&Math.abs(parseFloat(value))<=1e6;
      else if(key==='viewBox') safe=/^[\d\s.,eE+-]+$/.test(value)&&value.trim().split(/[\s,]+/).length===4&&value.trim().split(/[\s,]+/).every(n=>Number.isFinite(Number(n))&&Math.abs(Number(n))<=1e6);
      else if(key==='d') safe=value.length<200000&&/^[MmZzLlHhVvCcSsQqTtAa\d\s.,eE+-]+$/.test(value);
      else if(key==='points') safe=/^[\d\s.,eE+-]+$/.test(value)&&value.length<200000;
      else if(key==='transform') safe=/^(?:(?:matrix|translate|scale|rotate|skewX|skewY)\([\d\s.,eE+-]+\)\s*)+$/.test(value);
      else if(key==='fill'||key==='stroke') safe=colorValue(value);
      else if(literalAttrs.has(key)) safe=/^[\w -]+$/.test(value)&&value.length<50;
      else if(key==='font-family') safe=/^[\w ,'-]+$/.test(value)&&value.length<100;
      else if(key==='version'||key==='id'||key==='class') continue;
      else throw new Error(`Unsupported SVG attribute: ${key}. Use a raster image for complex artwork.`);
      if(!safe) throw new Error('The SVG contains an unsafe or invalid attribute.');
      attrs.push(`${key}="${escapeXML(value)}"`);
    }
    if(name==='svg') attrs.unshift('xmlns="http://www.w3.org/2000/svg"');
    output.push(`<${name}${attrs.length?' '+attrs.join(' '):''}${self?'/':' '}>`.replace(' >','>'));
    if(!self) stack.push(name);
  }
  if(roots!==1||stack.length) throw new Error('Malformed SVG image.');
  return output.join('');
}
function bytesToBase64(bytes) { let out=''; for(let i=0;i<bytes.length;i+=8192) out+=String.fromCharCode(...bytes.subarray(i,i+8192)); return btoa(out); }
function base64ToBytes(text) { const str=atob(text); return Uint8Array.from(str,c=>c.charCodeAt(0)); }
function mimeFor(bytes) {
  if(bytes.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v)) return 'image/png';
  if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255) return 'image/jpeg';
  const first=String.fromCharCode(...bytes.subarray(0,12));
  if(/^GIF8[79]a/.test(first)) return 'image/gif';
  if(first.startsWith('RIFF')&&first.slice(8,12)==='WEBP') return 'image/webp';
  return null;
}
export function validImageDataURL(value,{requireDimensions=false}={}) {
  if(typeof value!=='string'||value.length>MAX_IMAGE*1.5) return false;
  const match=/^data:(image\/(?:png|jpeg|gif|webp|svg\+xml));base64,([A-Za-z0-9+/]*={0,2})$/.exec(value);
  if(!match) return false;
  try { const bytes=base64ToBytes(match[2]); if(bytes.length>MAX_IMAGE) return false; if(match[1]==='image/svg+xml') {if(requireDimensions)imageDimensions(bytes,match[1]);return sanitizeSVG(new TextDecoder('utf-8',{fatal:true}).decode(bytes))===new TextDecoder().decode(bytes);} if(mimeFor(bytes)!==match[1])return false;if(requireDimensions)imageDimensions(bytes,match[1]);return true; } catch { return false; }
}
function resourceContainer(doc) {
  doc.embeddedResources??={index:0,resources:[]};
  const resources=doc.embeddedResources;
  if(typeof resources!=='object'||Array.isArray(resources)||!Array.isArray(resources.resources)) throw new Error('This file uses an unsupported resource container; insertion was cancelled.');
  return resources;
}
function nextResourceId(resources) {
  const used=new Set(resources.resources.map(r=>String(r?.id))); let id=0;
  while(used.has(String(id))) id++;
  return id;
}
function putSVGResource(doc,raw,svg,claimed=new Set()) {
  const container=resourceContainer(doc),oldId=raw.graphic.Svg.embeddedResourceId;
  let resource=container.resources.find(r=>r?.id===oldId&&r.gluffyOwned===true&&!claimed.has(r.id));
  if(!resource) { const id=nextResourceId(container);resource={id,gluffyOwned:true};container.resources.push(resource);raw.graphic.Svg.embeddedResourceId=id; }
  Object.assign(resource,{mimeType:'image/svg+xml',data:svg,width:raw.width,height:raw.height,x:0,y:0});
  container.index=Math.max(Number.isSafeInteger(container.index)?container.index:0,resource.id+1); claimed.add(resource.id);
}
function generatedSVG(raw) {
  const w=Math.max(1,Math.min(100000,Number(raw.width)||170)),h=Math.max(1,Math.min(100000,Number(raw.height)||90));
  const outline=getShapeOutline(raw,w,h),style=raw.graphic.Svg||{},fill=outline.fillNone?'none':colorValue(String(style.fillColor))?style.fillColor:'#ffffff',stroke=colorValue(String(style.strokeColor))?style.strokeColor:'#334155';
  const strokeWidth=Math.max(0,Math.min(100,Number(style.strokeWidth)||0));
  let body=outline.d?`<path d="${outline.d}"/>`:`<${outline.type==='ellipse'?'ellipse':'rect'} ${outline.type==='ellipse'?`cx="${w/2}" cy="${h/2}" rx="${w/2}" ry="${h/2}"`:`x="0" y="0" width="${w}" height="${h}"`}/>`;
  if(icons.has(raw.gluffy?.shapeId))body=`<desc>${escapeXML(iconLicense)}</desc>${body}`;
  if(raw.gluffy?.table) for(const cell of getTableCells(raw)) body+=`<text x="${cell.x+cell.width/2}" y="${cell.y+cell.height/2}" text-anchor="middle" dominant-baseline="middle" font-size="14" fill="#111827" stroke="none">${escapeXML(cell.text)}</text>`;
  if(Array.isArray(raw.gluffy?.swimlane?.titles)) { const titles=raw.gluffy.swimlane.titles.slice(0,30); titles.forEach((title,i)=>{const vertical=raw.gluffy.swimlane.orientation==='vertical';body+=`<text x="${vertical?(i+.5)*w/titles.length:w*.06}" y="${vertical?h*.08:(i+.5)*h/titles.length}" text-anchor="middle" dominant-baseline="middle" font-size="14" fill="#111827" stroke="none">${escapeXML(String(title).slice(0,200))}</text>`;}); }
  if(raw.gluffy?.chart)for(const label of getChartLabels(raw))body+=`<text x="${label.x}" y="${label.y}" text-anchor="middle" dominant-baseline="middle" font-size="12" fill="#111827" stroke="none">${escapeXML(label.text)}</text>`;
  return sanitizeSVG(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><g fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg>`);
}
/** Refresh only Gluffy-owned original artwork. Imported resources remain untouched. */
export function syncLibraryResources(doc) {
  const claimed=new Set(),stack=[...(doc.stage?.objects||[])];
  while(stack.length) { const raw=stack.pop();if(Array.isArray(raw.children))stack.push(...raw.children);if(raw.graphic?.type==='Svg'&&definitions.has(raw.gluffy?.shapeId)) putSVGResource(doc,raw,generatedSVG(raw),claimed); }
  return doc;
}
/** Read local artwork once, sanitising SVG before it reaches storage or the DOM. */
export async function prepareImageFile(file) {
  if(!file||typeof file.arrayBuffer!=='function'||file.size>MAX_IMAGE) throw new Error('Choose an image of 8 MB or less.');
  let bytes=new Uint8Array(await file.arrayBuffer()),mime=mimeFor(bytes);
  if(bytes.length>MAX_IMAGE) throw new Error('Choose an image of 8 MB or less.');
  if(!mime) { const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes); if(!/^\s*(?:<\?xml[^?]*\?>\s*)?<svg\b/i.test(text)) throw new Error('Choose a PNG, JPG, GIF, WebP or simple SVG image.'); bytes=new TextEncoder().encode(sanitizeSVG(text)); mime='image/svg+xml'; }
  const data=`data:${mime};base64,${bytesToBase64(bytes)}`;
  const dimensions=imageDimensions(bytes,mime),ratio=Math.min(1,240/dimensions.width,160/dimensions.height);
  return {name:String(file.name||'Image').replace(/\.(png|jpe?g|gif|webp|svg)$/i,'').slice(0,120),data,width:Math.max(1,dimensions.width*ratio),height:Math.max(1,dimensions.height*ratio)};
}
function imageDimensions(bytes,mime) {
  let width,height;
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(mime==='image/png'&&bytes.length>=24&&String.fromCharCode(...bytes.subarray(12,16))==='IHDR') {width=view.getUint32(16);height=view.getUint32(20);}
  else if(mime==='image/gif'&&bytes.length>=10) {width=view.getUint16(6,true);height=view.getUint16(8,true);}
  else if(mime==='image/jpeg') {
    // Read bounded JPEG segment headers, never decode pixels or fetch resources.
    let p=2;
    while(p+3<bytes.length) {
      if(bytes[p++]!==255)break;
      while(bytes[p]===255)p++;
      const marker=bytes[p++];if(marker===217||marker===218)break;
      if(marker===1||(marker>=208&&marker<=215))continue;
      if(p+2>bytes.length)break;
      const length=view.getUint16(p);if(length<2||p+length>bytes.length)break;
      if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)&&length>=7){height=view.getUint16(p+3);width=view.getUint16(p+5);break;}
      p+=length;
    }
  } else if(mime==='image/webp') {
    // RIFF chunk dimensions per https://developers.google.com/speed/webp/docs/riff_container.
    const chunk=String.fromCharCode(...bytes.subarray(12,16));
    if(chunk==='VP8X'&&bytes.length>=30){width=1+bytes[24]+(bytes[25]<<8)+(bytes[26]<<16);height=1+bytes[27]+(bytes[28]<<8)+(bytes[29]<<16);}
    else if(chunk==='VP8L'&&bytes.length>=25&&bytes[20]===47){width=1+bytes[21]+((bytes[22]&63)<<8);height=1+(bytes[22]>>6)+(bytes[23]<<2)+((bytes[24]&15)<<10);}
    else if(chunk==='VP8 '&&bytes.length>=30&&bytes[23]===157&&bytes[24]===1&&bytes[25]===42){width=view.getUint16(26,true)&16383;height=view.getUint16(28,true)&16383;}
  } else if(mime==='image/svg+xml') {
    width=240;height=160;
    const root=new TextDecoder().decode(bytes).match(/^<svg\b([^>]*)>/)?.[1]||'';
    const box=root.match(/\bviewBox="([^"]+)"/)?.[1].trim().split(/[\s,]+/).map(Number);
    const w=root.match(/(?:^|\s)width="([\d.eE+-]+)"/)?.[1],h=root.match(/(?:^|\s)height="([\d.eE+-]+)"/)?.[1];
    if(box?.length===4&&box[2]>0&&box[3]>0){width=box[2];height=box[3];}
    else if(Number(w)>0&&Number(h)>0){width=Number(w);height=Number(h);}
  }
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0||width>20000||height>20000||width*height>40000000)throw new Error('Image dimensions exceed the 20,000-pixel / 40-megapixel safety limit.');
  return {width,height};
}
/** Embed an independent copy. Later library edits cannot change existing diagrams. */
export function insertImageAsset(doc,asset,props={}) {
  if(!asset||!validImageDataURL(asset.data,{requireDimensions:true}))throw new Error('The image asset is unsafe or unsupported.');
  const data=asset.data,mime=data.slice(5,data.indexOf(';')),bytes=base64ToBytes(data.slice(data.indexOf(',')+1));
  const width=props.width??asset.width??240,height=props.height??asset.height??160;
  if(![width,height].every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=1&&n<=20000))throw new Error('Image dimensions must be between 1 and 20,000.');
  const next=clone(doc),activeLayer=next.stage.layers?.find(l=>l.active)||next.stage.layers?.[0];
  if(activeLayer?.locked||activeLayer?.visible===false) throw new Error('Choose a visible, unlocked layer before adding images.');
  const id=addShape(next,'rect',{x:props.x??100,y:props.y??100,width,height,text:'',fill:'none',stroke:'none'});
  const raw=locate(next,id),resourceId=`gluffy-image-${id}`;
  raw.gluffy={...(raw.gluffy||{}),image:true,imageResource:resourceId,imageName:String(asset.name||'Image').slice(0,200)};
  raw.children=[];raw.uid=`gluffy:object/shape.basic.basic_v1.default.${mime==='image/svg+xml'?'svg':'image'}`;
  if(mime==='image/svg+xml') { raw.graphic={type:'Svg',Svg:{embeddedResourceId:null,strokeWidth:0,strokeColor:'none',dropShadow:false,shadowX:0,shadowY:0}};putSVGResource(next,raw,new TextDecoder().decode(bytes)); }
  else raw.graphic={type:'Image',Image:{url:data,strokeWidth:0,strokeColor:'none',dropShadow:false,shadowX:0,shadowY:0}};
  commitDocument(doc,next); return id;
}
export async function importImageFile(doc,file,props={}) {
  const asset=await prepareImageFile(file);
  // Preserve the established direct-image insertion size; reusable assets retain aspect ratio.
  return insertImageAsset(doc,{...asset,name:String(file.name||'Image')},{width:240,height:160,...props});
}
export function getImageSource(object,doc) {
  const raw=object?.raw||object;
  if(raw?.graphic?.type==='Svg') {
    const resources=doc?.embeddedResources?.resources;
    const resource=Array.isArray(resources)?resources.find(r=>r&&String(r.id)===String(raw.graphic.Svg?.embeddedResourceId)):null;
    if(resource?.mimeType!=='image/svg+xml'||typeof resource.data!=='string') return null;
    try { return `data:image/svg+xml;base64,${bytesToBase64(new TextEncoder().encode(sanitizeSVG(resource.data)))}`; } catch { return null; }
  }
  const value=raw?.graphic?.Image?.url||raw?.gluffy?.imageData||doc?.embeddedResources?.gluffyImages?.[raw?.gluffy?.imageResource]?.data;
  return validImageDataURL(value)?value:null;
}

/** Aggregate diagnostics only: never expose diagram labels, image data, URLs or IDs. */
export function getLibraryCoverage(doc) {
  const counts={nativeShapeObjects:0,mappedNativeShapeObjects:0,unmappedNativeShapeObjects:0,librarySvgObjects:0,imageObjects:0,safeImageObjects:0,unrenderableImageObjects:0,groupObjects:0};
  const stack=[...(doc?.stage?.objects||[])];
  while(stack.length) {
    const raw=stack.pop();if(!raw||typeof raw!=='object')continue;
    if(Array.isArray(raw.children))stack.push(...raw.children);
    if(raw.graphic?.type==='Shape') { counts.nativeShapeObjects++;if(stencilShapes.has(raw.graphic.Shape?.tid))counts.mappedNativeShapeObjects++;else counts.unmappedNativeShapeObjects++; }
    else if(raw.graphic?.type==='Svg'&&definitions.has(raw.gluffy?.shapeId)) counts.librarySvgObjects++;
    else if(['Image','Svg'].includes(raw.graphic?.type)) { counts.imageObjects++;if(getImageSource(raw,doc))counts.safeImageObjects++;else counts.unrenderableImageObjects++; }
    else if(raw.graphic==null&&Array.isArray(raw.children))counts.groupObjects++;
  }
  return counts;
}
/** Required attribution notices for SVG/document exporters; no private data. */
export function getAssetNotices(doc) {
  const stack=[...(doc?.stage?.objects||[])];
  while(stack.length){const raw=stack.pop();if(Array.isArray(raw?.children))stack.push(...raw.children);if(icons.has(raw?.gluffy?.shapeId))return [{name:'Lucide',version:'1.68.0',source:'https://lucide.dev',license:iconLicense}];}
  return [];
}

export function createTemplate(templateId) {
  const template=templates.find(t=>t.id===templateId); if(!template) throw new Error('Choose an available template.');
  const doc=createDocument(); doc.metadata.title=template.name;
  const insert=(id,x,y,text,extra={})=>insertLibraryShape(doc,id,{x,y,text,...extra});
  const link=(a,b)=>addConnector(doc,a,b);
  if(templateId==='flowchart') { const a=insert('terminator',100,100,'Start'),b=insert('process',100,260,'Complete task'),c=insert('decision',400,240,'Approved?'),d=insert('terminator',720,160,'Done'),e=insert('process',720,360,'Revise'); [[a,b],[b,c],[c,d],[c,e],[e,b]].forEach(([s,t])=>link(s,t)); }
  if(templateId==='network') { const a=insert('cloud',450,80,'Internet'),b=insert('router',470,260,'Router'),c=insert('computer',180,450,'Client'),d=insert('server',500,450,'Server'),e=insert('database',790,450,'Data'); [[a,b],[b,c],[b,d],[d,e]].forEach(([s,t])=>link(s,t)); }
  if(templateId==='uml') { const a=insert('uml-class',100,150,'Customer\n+ id: string\n+ placeOrder()'),b=insert('uml-class',450,150,'Order\n+ id: string\n+ total()'),c=insert('uml-class',800,150,'Item\n+ quantity: number\n+ price()'); link(a,b);link(b,c); }
  if(templateId==='organisation') { const a=insert('person-card',440,80,'Team lead'),ids=[insert('person-card',100,310,'Operations'),insert('person-card',440,310,'Product'),insert('person-card',780,310,'Support')]; ids.forEach(id=>link(a,id)); }
  if(templateId==='swimlane') { insert('swimlane-horizontal',80,80,'',{width:1000,height:480}); const a=insert('process',220,115,'Request'),b=insert('process',480,275,'Review'),c=insert('process',760,435,'Fulfil');link(a,b);link(b,c); }
  if(templateId==='mindmap') { const center=insert('mindmap-central',450,300,'Central idea'); [insert('mindmap-topic',100,110,'Explore'),insert('mindmap-topic',800,110,'Plan'),insert('mindmap-topic',100,530,'Learn'),insert('mindmap-topic',800,530,'Act')].forEach(id=>link(center,id)); }
  if(templateId==='erd') { const a=insert('entity',100,180,'Customer\nPK customer_id\nname'),b=insert('entity',450,180,'Order\nPK order_id\nFK customer_id'),c=insert('entity',800,180,'Order item\nFK order_id\nquantity');link(a,b);link(b,c); }
  if(templateId==='bpmn') {insert('bpmn-pool',60,100,'Participant',{width:1100,height:330});const a=insert('bpmn-start',180,210,''),b=insert('bpmn-task',340,190,'Review request'),c=insert('bpmn-exclusive',650,195,'Approved?'),d=insert('bpmn-end',900,210,'');link(a,b);link(b,c);link(c,d);}
  if(templateId==='wireframe') {insert('wire-window',100,80,'',{width:640,height:600});insert('wire-input',180,230,'Name',{width:470});insert('wire-input',180,330,'Email',{width:470});insert('wire-checkbox',180,440,'Subscribe');insert('wire-button',460,540,'Continue');}
  if(templateId==='charts') {insert('chart-bar',100,160,'');insert('chart-pie',600,160,'');}
  if(templateId==='floorplan') { insert('room',100,100,'',{width:800,height:560});insert('door',100,560,'');insert('window',420,100,'',{width:220,height:35});insert('desk',230,220,'Desk');insert('chair',270,330,'');insert('round-table',630,350,'Table'); }
  if(templateId==='table') { const id=insert('table',150,150,'',{width:900,height:400}); setTableCell(doc,id,0,0,'Feature');setTableCell(doc,id,0,1,'Current');setTableCell(doc,id,0,2,'Target'); }
  serializeDocument(doc); return doc;
}
