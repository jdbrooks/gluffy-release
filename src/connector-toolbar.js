import { createConnectorDropdown, connectorRoutePreview } from './connector-dropdown.js';

/** Quick connector controls reuse the existing form fields and undo transactions. */
export function createConnectorToolbar(root, { field, apply, flush }) {
  const find = id => root.querySelector(`#${id}`);
  const panels = ['thickness', 'start', 'end', 'style'].map(name => find(`line-${name}-properties`));
  const width = find('shape-stroke-width'), dash = find('shape-dash');
  const moved = [[width, find('line-thickness-field'), 'Line thickness', 'Border width'], [dash, find('line-style-field'), 'Line style', 'Dash']].map(([input, target, lineLabel, shapeLabel]) => {
    const label = input.closest('label'), placeholder = document.createComment('Shared style field');
    label.before(placeholder);
    return { label, placeholder, target, lineLabel, shapeLabel };
  });
  const arrows = [{name:'None',id:0}, {name:'Triangle',id:2}, {name:'Open',id:1}, {name:'Diamond',id:7}, {name:'Circle',id:15}, {name:'Crow’s foot',id:14}, {name:'Bar',id:16}];
  const styles = {solid:'Solid', dash:'Dashed', dashed:'Dashed', dot:'Dotted', dotted:'Dotted', dashdot:'Dash-dot', none:'Solid'};
  const dashes = {dash:'8 4', dashed:'8 4', dot:'2 4', dotted:'2 4', dashdot:'10 4 2 4'};
  let visible = false;
  function preview(name, content, description) {
    const summary = find(`line-${name}-properties`).querySelector('summary');
    summary.querySelector('.connector-control-preview').replaceChildren(content);
    summary.title = description; summary.setAttribute('aria-label', description);
  }
  function svgLine({ dashArray = '', arrow = null, start = false, endpointLabel = false } = {}) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 36 20'); svg.setAttribute('aria-hidden','true');
    const add = (tag, attrs) => { const node = document.createElementNS(svg.namespaceURI,tag); for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,String(value)); svg.append(node); };
    add('path',{d:'M3 10h28',fill:'none',stroke:'currentColor','stroke-width':1.5,...(dashArray?{'stroke-dasharray':dashArray}:{})});
    if (arrow && arrow.shape !== 'none') {
      const transform = start ? 'translate(36 0) scale(-1 1)' : '', common = {stroke:'currentColor','stroke-width':1.5,fill:arrow.filled?'currentColor':'white',transform};
      const path = {triangle:'M24 5l8 5-8 5z',open:'m24 5 8 5-8 5',diamond:'m22 10 5-5 5 5-5 5z',crow:'m24 5 8 5-8 5m8-5h-9',bar:'M31 4v12'}[arrow.shape];
      if (arrow.shape === 'circle') add('circle',{...common,cx:28,cy:10,r:4});
      else if (path) add('path',{...common,d:path,...(['open','crow','bar'].includes(arrow.shape)?{fill:'none'}:{})});
      else { add('text',{x:25,y:15,'font-size':14,fill:'currentColor'}); svg.lastChild.textContent='?'; }
    }
    if (endpointLabel && arrow?.shape === 'none') {
      add('text',{x:start?4:32,y:19,'font-size':8,'text-anchor':'middle',fill:'currentColor'});
      svg.lastChild.textContent=start?'S':'E';
    }
    return svg;
  }
  const dropdowns = [];
  for (const end of ['start', 'end']) {
    const input = find(`line-${end}-arrow`);
    dropdowns.push(createConnectorDropdown(input, input.closest('.format-popover-panel'), {
      beforeChange: flush,
      preview: value => svgLine({ start: end === 'start', arrow: { shape: ['none','triangle','open','diamond','circle','crow','bar'][Number(value)] || 'unknown', filled: [1,3].includes(Number(value)) } }),
    }));
  }
  const dashDropdown = createConnectorDropdown(dash, find('line-style-field').parentNode, {
    beforeChange: flush, preview: value => svgLine({ dashArray: dashes[value] }),
  });
  dropdowns.push(dashDropdown);
  for (const id of ['line-route']) {
    const input = root.ownerDocument.getElementById(id);
    const dropdown = createConnectorDropdown(input, input.closest('details').querySelector('.format-popover-panel, .connector-type-menu'), {
      beforeChange: flush, preview: value => connectorRoutePreview(root.ownerDocument, value),
    });
    dropdowns.push(dropdown);
  }
  for (const button of root.querySelectorAll('[data-line-width]')) button.addEventListener('click', () => {
    if (!visible || flush() === false) return;
    width.value = button.dataset.lineWidth; width.dataset.changed = 'true';
    if (apply(width) !== false) { const panel = find('line-thickness-properties'); panel.open = false; panel.querySelector('summary').focus({preventScroll:true}); }
  });
  function setVisible(show) {
    visible = show;
    for (const panel of panels) panel.hidden = !show;
    for (const {label, placeholder, target, lineLabel, shapeLabel} of moved) {
      const parent = show ? target : placeholder.parentNode;
      if (label.parentNode !== parent) show ? target.append(label) : placeholder.after(label);
      label.firstChild.textContent = show ? lineLabel : shapeLabel;
      if (label === dashDropdown.field) label.hidden = show;
    }
  }
  function sync(object) {
    if (!visible) return;
    const connector = object.connector, thickness = object.style.strokeWidth, kind = object.kind==='line'?'Line':'Border';
    const mixedWidth=width.dataset.mixed==='true';
    preview('thickness',document.createTextNode(mixedWidth?'—':`${thickness}`),mixedWidth?`${kind} thickness: Mixed`:`${kind} thickness: ${thickness} pixels`);
    for (const button of root.querySelectorAll('[data-line-width]')) button.setAttribute('aria-pressed',String(!mixedWidth && Number(button.dataset.lineWidth) === thickness));
    for (const end of ['start','end']) {
      const input = find(`line-${end}-arrow`), descriptor = connector[`${end}ArrowStyle`], index = arrows.findIndex(arrow => arrow.id === (descriptor.nativeId ?? 0));
      let imported = input.querySelector('option[value="__imported__"]');
      if (index < 0 && !imported) { imported = document.createElement('option'); imported.value = '__imported__'; imported.disabled = true; input.append(imported); }
      if (imported) imported.textContent = `Imported ${descriptor.shape === 'unknown' ? 'arrow' : descriptor.shape} (preserved)`;
      field(input.id,index < 0 ? '__imported__' : String(index));
      // Show the selected endpoint, including preserved imported variants.
      // None has no arrowhead; S/E keeps its control distinct from Solid.
      preview(end,svgLine({arrow:descriptor,start:end === 'start',endpointLabel:true}),`${end === 'start' ? 'Start' : 'End'} arrow: ${index < 0 ? imported.textContent : arrows[index].name}`);
    }
    const style = connector.dash === 'custom' && !object.raw.gluffy?.style?.dash ? 'custom' : object.style.dash;
    let imported = dash.querySelector('option[value="__imported__"]');
    if (!styles[style] && !imported) { imported = document.createElement('option'); imported.value = '__imported__'; imported.disabled = true; imported.textContent = 'Imported pattern (preserved)'; dash.append(imported); }
    if(dash.dataset.mixed!=='true')field(dash.id,!styles[style] ? '__imported__' : style === 'dashed' ? 'dash' : style === 'dotted' ? 'dot' : style === 'none' ? 'solid' : style);
    preview('style',svgLine({dashArray:dashes[style] || connector.dashArray}),`${kind} style: ${dash.dataset.mixed==='true'?'Mixed':styles[style] || 'Imported pattern (preserved)'}`);
    for (const dropdown of dropdowns) dropdown.sync();
  }
  return {setVisible,sync};
}
