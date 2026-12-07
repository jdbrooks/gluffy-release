import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Window } from 'happy-dom';
import { createConnectorDropdown, connectorRoutePreview } from '../src/connector-dropdown.js';
import { createConnectorToolbar } from '../src/connector-toolbar.js';
import { populateConnectorRoutes } from '../src/connector-routes.js';

function setup(build = true) {
  const win = new Window();
  win.document.body.innerHTML = '<details><summary>Route</summary><div class="panel"><label>Route<select aria-label="Route"><option value="orthogonal">Right-angle</option><option value="straight">Straight</option><option value="curved">Curved</option></select></label></div></details>';
  const doc = win.document, select = doc.querySelector('select'), details = doc.querySelector('details');
  let allowed = true;
  const dropdown = createConnectorDropdown(select, doc.querySelector('.panel'), { preview: value => connectorRoutePreview(doc, value), beforeChange: () => allowed });
  if(build)dropdown.sync(true);
  return { win, doc, select, details, dropdown, block: () => { allowed = false; } };
}

test('visual options directly change original select and emit its input/change events once', () => {
  const {win, doc, select, details, dropdown} = setup();
  let inputs=0, changes=0;
  select.addEventListener('input', () => inputs++); select.addEventListener('change', () => changes++);
  details.open = true; dropdown.sync();
  const button = dropdown.choices.querySelector('[data-connector-value="straight"]');
  assert.ok(button.querySelector('svg')); assert.equal(button.textContent, '');
  assert.equal(button.title, 'Straight'); assert.equal(select.closest('label').hidden, true);
  button.click();
  assert.equal(select.value, 'straight'); assert.equal(inputs, 1); assert.equal(changes, 1);
  assert.equal(button.getAttribute('aria-pressed'), 'true'); assert.equal(details.open, false);
  assert.equal(doc.activeElement, doc.querySelector('summary'));
  win.happyDOM.abort();
});

test('visual options support opening, navigation, Escape, validation and disabled choices', () => {
  const {win, doc, select, details, dropdown, block} = setup();
  const key = (node, value) => node.dispatchEvent(new win.KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true }));
  key(doc.querySelector('summary'), 'ArrowDown');
  assert.equal(details.open, true); assert.equal(doc.activeElement.dataset.connectorValue, 'orthogonal');
  key(doc.activeElement, 'End'); assert.equal(doc.activeElement.dataset.connectorValue, 'curved');
  key(doc.activeElement, 'ArrowRight'); assert.equal(doc.activeElement.dataset.connectorValue, 'orthogonal');
  key(doc.activeElement, 'Escape'); assert.equal(details.open, false); assert.equal(doc.activeElement, doc.querySelector('summary'));
  select.options[1].disabled=true; dropdown.sync(); assert.equal(dropdown.choices.children[1].disabled, true);
  select.disabled=true; dropdown.sync(); assert.ok([...dropdown.choices.children].every(button => button.disabled));
  select.disabled=false; dropdown.sync(); block(); dropdown.choices.children[2].click(); assert.equal(select.value, 'orthogonal');
  win.happyDOM.abort();
});

test('mixed and imported values never silently select a supported replacement', () => {
  const {win, select, dropdown} = setup();
  select.dataset.mixed='true'; dropdown.sync(); assert.ok([...dropdown.choices.children].every(button => button.getAttribute('aria-pressed') === 'false'));
  delete select.dataset.mixed;
  const option = win.document.createElement('option'); option.value='__imported__'; option.textContent='Imported route (preserved)'; option.disabled=true; select.append(option); select.value=option.value;
  dropdown.sync(); const imported=dropdown.choices.children[3];
  assert.equal(imported.disabled, true); assert.equal(imported.getAttribute('aria-pressed'), 'true'); assert.equal(select.value, '__imported__');
  win.happyDOM.abort();
});

test('actual connector toolbar exposes every arrow, dash and route without a second visible select', async () => {
  const win = new Window({settings:{disableCSSFileLoading:true,disableJavaScriptFileLoading:true,disableJavaScriptEvaluation:true}});
  win.document.write(await readFile(new URL('../index.html', import.meta.url), 'utf8'));
  const previous=globalThis.document; globalThis.document=win.document;
  const $ = id => win.document.getElementById(id);
  try {
    for (const id of ['line-route', 'connector-route']) populateConnectorRoutes($(id));
    const toolbar=createConnectorToolbar($('properties-form'), {field:(id,value)=>{$(id).value=value;}, apply:()=>true, flush:()=>true});
    toolbar.setVisible(true);
    toolbar.sync({kind:'line', style:{strokeWidth:2,dash:'solid'}, raw:{}, connector:{dash:'solid', startArrowStyle:{nativeId:0,shape:'none'},endArrowStyle:{nativeId:2,shape:'triangle',filled:true}}});
    for (const [id,count] of [['line-start-properties',7],['line-end-properties',7],['line-style-properties',4],['route-properties',4]]) {
      $(id).querySelector('summary').click();
      assert.equal($(id).querySelectorAll('.connector-choice-grid button').length,count,id);
      assert.ok([...$(id).querySelectorAll('select')].every(select => select.hidden || select.closest('[hidden]')),id);
    }
    assert.equal($('connector-types'),null);
    assert.equal($('connector-route').hidden,true);
    assert.equal($('line-style-properties').querySelector('.connector-choice-grid').getAttribute('aria-label'),'Dash');

    $('line-start-arrow').disabled=true; toolbar.sync({kind:'line',style:{strokeWidth:2,dash:'solid'},raw:{},connector:{dash:'solid',startArrowStyle:{nativeId:0,shape:'none'},endArrowStyle:{nativeId:0,shape:'none'}}});
    assert.ok([...$('line-start-properties').querySelectorAll('button')].every(button=>button.disabled));
    const summary = name => $(`line-${name}-properties`).querySelector('summary');
    const icons = ['start','end','style'].map(name => summary(name).querySelector('svg').outerHTML);
    assert.equal(new Set(icons).size,3,'None/None/Solid must still identify three distinct controls');
    for (const end of ['start','end']) {
      assert.equal(summary(end).getAttribute('aria-label'),`${end === 'start' ? 'Start' : 'End'} arrow: None`);
      assert.equal($(`line-${end}-arrow`).value,'0');
      assert.equal($(`line-${end}-properties`).querySelector('[data-connector-value="0"]').getAttribute('aria-pressed'),'true');
      assert.equal($(`line-${end}-properties`).querySelector('[data-connector-value="1"]').getAttribute('aria-pressed'),'false');
    }
    assert.equal($('fill-properties').nextElementSibling,$('stroke-properties'));
    assert.equal($('stroke-properties').nextElementSibling,$('inline-formatting'));

    toolbar.setVisible(false); assert.equal($('shape-dash').closest('label').hidden,false); assert.equal($('shape-dash').closest('details').id,'appearance-properties');
  } finally { globalThis.document=previous; await win.happyDOM.abort(); }
});

test('keyboard opening respects disabled controls, IME and disclosure validation guards', () => {
  const {win, doc, select, details, dropdown} = setup();
  const summary=doc.querySelector('summary');
  const key = options => summary.dispatchEvent(new win.KeyboardEvent('keydown', {key:'ArrowDown',bubbles:true,cancelable:true,...options}));
  select.disabled=true; key(); assert.equal(details.open,false);
  select.disabled=false; summary.setAttribute('aria-disabled','true'); key(); assert.equal(details.open,false);
  summary.removeAttribute('aria-disabled'); key({isComposing:true}); assert.equal(details.open,false);
  key({keyCode:229}); assert.equal(details.open,false);
  const deny = event => event.preventDefault(); summary.addEventListener('click',deny);
  key(); assert.equal(details.open,false);
  summary.removeEventListener('click',deny); key(); assert.equal(details.open,true);
  dropdown.choices.children[0].focus();
  dropdown.choices.children[0].dispatchEvent(new win.KeyboardEvent('keydown',{key:'End',isComposing:true,bubbles:true}));
  assert.equal(doc.activeElement,dropdown.choices.children[0]);
  win.happyDOM.abort();
});


test('closed visual dropdowns defer allocation until their first opening',()=>{
 const {win,doc,details,dropdown}=setup(false);
 assert.equal(dropdown.choices.children.length,0);dropdown.sync();assert.equal(dropdown.choices.children.length,0);
 doc.querySelector('summary').click();assert.equal(details.open,true);assert.equal(dropdown.choices.children.length,3);
 assert.ok([...dropdown.choices.children].every(button=>button.querySelector('svg')));
 win.happyDOM.abort();
});
