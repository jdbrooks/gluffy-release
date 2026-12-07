import test from 'node:test';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
import {parseColour,hsvToHex,rgbToHsv,createColourPicker,createTextColourPicker,syncColourPicker,closeColourPicker,COLOUR_PRESETS} from '../src/colour-picker.js';

for (const colour of ['#000000','#ffffff','#ff0000','#00ff00','#0000ff','#12ab34','#faab3577']) test(`colour conversion roundtrips ${colour}`,()=>assert.equal(hsvToHex(parseColour(colour)),colour));
test('short hex, alpha, RGB and HSL imports remain readable',()=>{
 assert.equal(hsvToHex(parseColour('#abc')),'#aabbcc');assert.equal(hsvToHex(parseColour('#abc8')),'#aabbcc88');
 assert.equal(hsvToHex(parseColour('rgba(255, 0, 0, .5)')),'#ff000080');assert.equal(hsvToHex(parseColour('rgb(0%,100%,0%)')),'#00ff00');
 assert.equal(hsvToHex(parseColour('hsl(240,100%,50%)')),'#0000ff');assert.equal(hsvToHex(parseColour('hsla(0,0%,50%,.5)')),'#80808080');
 assert.equal(parseColour('#12345'),null);assert.equal(parseColour('none'),null);assert.equal(parseColour('url(https://example.com)'),null);
});
test('HSV conversion covers each sector, grey, black and wrapped hue',()=>{
 assert.deepEqual([0,60,120,180,240,300,360].map(h=>hsvToHex({h,s:1,v:1})),['#ff0000','#ffff00','#00ff00','#00ffff','#0000ff','#ff00ff','#ff0000']);
 assert.equal(hsvToHex({h:-60,s:1,v:1}),'#ff00ff');assert.equal(rgbToHsv(0,0,0).s,0);
});
async function pickerTest(run,{combined=false,embedded=false}={}) {
 const win=new Window();win.document.body.innerHTML='<label>Fill<input id="fill" value="#ff0000"></label><label>Text<input id="text" value="#000000"></label><button id="outside">Outside</button>';
 const input=win.document.getElementById('fill'),text=win.document.getElementById('text');
 const api=combined?createTextColourPicker(input,text,{inline:true}):createColourPicker(input,{name:'Fill',allowNone:true,embedded});
 const host=input.closest('.colour-field'),button=host.querySelector('.colour-trigger'),panel=host.querySelector('.colour-picker');let changes=0;
 input.addEventListener('change',()=>changes++);
 const event=(node,type,options={})=>node.dispatchEvent(new(type.startsWith('pointer')?win.PointerEvent:type.startsWith('key')?win.KeyboardEvent:win.Event)(type,{bubbles:true,cancelable:true,...options}));
 try{await run({win,input,text,api,host,button,panel,event,changes:()=>changes});}finally{await win.happyDOM.close();}
}
test('one original 48-colour palette includes black, white, hues and shades without duplicates',()=>{
 assert.equal(COLOUR_PRESETS.length,48);assert.equal(new Set(COLOUR_PRESETS.map(p=>p.colour)).size,48);
 for(const colour of ['#000000','#ffffff','#ef4444','#3b82f6'])assert.ok(COLOUR_PRESETS.some(p=>p.colour===colour));
});
test('preset-only picker hides the legacy field and exposes no wheel, sliders or custom entry',()=>pickerTest(({input,host,button,panel,changes})=>{
 assert.equal(input.hidden,true);assert.equal(input.tabIndex,-1);assert.equal(host.querySelector('.colour-wheel'),null);assert.equal(host.querySelector('input[type=range]'),null);
 assert.equal(panel.querySelectorAll('.colour-preset').length,0);assert.doesNotMatch(panel.textContent,/More colours|Hex/);
 button.click();assert.equal(panel.querySelectorAll('.colour-preset').length,48);assert.equal(panel.hidden,false);assert.equal(changes(),0);assert.equal(input.value,'#ff0000');
}));
test('off-palette alpha and imported syntax are preserved on open and reselecting a canonical match is a no-op',()=>pickerTest(({input,api,button,panel,event,changes})=>{
 input.value='rgba(18, 52, 86, .5)';api.sync();button.click();assert.equal(input.value,'rgba(18, 52, 86, .5)');assert.equal(panel.querySelector('.colour-current').hidden,false);assert.equal(changes(),0);
 event(button,'keydown',{key:'Escape'});input.value='rgb(0, 0, 0)';api.sync();button.click();panel.querySelector('[data-colour="#000000"]').click();assert.equal(input.value,'rgb(0, 0, 0)');assert.equal(changes(),0);
 panel.querySelector('[data-colour="#ffffff"]').click();assert.equal(input.value,'#ffffff');assert.equal(changes(),1);assert.equal(panel.hidden,false);
 assert.equal(panel.querySelector('[data-colour="#ffffff"]').getAttribute('aria-pressed'),'true');
}));
test('No Fill is distinct from white; mixed values change only on selection',()=>pickerTest(({input,api,button,panel,changes})=>{
 input.value='';input.placeholder='Mixed';input.dataset.mixed='true';api.sync();button.click();assert.equal(input.value,'');assert.equal(button.dataset.mixed,'true');assert.equal(panel.querySelectorAll('[aria-pressed=true]').length,0);
 panel.querySelector('.colour-none').click();assert.equal(input.value,'none');assert.equal(changes(),1);assert.equal(panel.hidden,false);
 delete input.dataset.mixed;api.sync();assert.equal(panel.querySelector('.colour-none').getAttribute('aria-pressed'),'true');assert.equal(panel.querySelector('[data-colour="#ffffff"]').getAttribute('aria-pressed'),'false');
}));
test('grid has one tab stop and arrow navigation never applies colour; Escape restores trigger focus',()=>pickerTest(({win,input,button,panel,event,changes})=>{
 button.click();let focused=win.document.activeElement;assert.ok(focused.classList.contains('colour-preset'));
 assert.equal(panel.querySelectorAll('.colour-preset[tabindex="0"]').length,1);
 event(focused,'keydown',{key:'ArrowRight'});assert.equal(win.document.activeElement.dataset.colour,COLOUR_PRESETS[1].colour);
 event(win.document.activeElement,'keydown',{key:'ArrowDown'});assert.equal(win.document.activeElement.dataset.colour,COLOUR_PRESETS[9].colour);
 assert.equal(changes(),0);assert.equal(input.value,'#ff0000');
 event(win.document.activeElement,'keydown',{key:'Escape'});assert.equal(panel.hidden,true);assert.equal(win.document.activeElement,button);
}));
test('outside click and repeated open/close leave imported values unchanged',()=>pickerTest(({win,input,button,panel,event,changes})=>{
 for(let i=0;i<3;i++){button.click();event(win.document.getElementById('outside'),'pointerdown');assert.equal(panel.hidden,true);}
 assert.equal(changes(),0);assert.equal(input.value,'#ff0000');
}));
test('combined popup has two grids and stays usable for background with a collapsed text selection',()=>pickerTest(({win,input,text,host,button,panel,changes})=>{
 assert.equal(host.querySelectorAll('.colour-trigger').length,1);assert.equal(panel.querySelectorAll('.colour-presets').length,2);assert.equal(text.hidden,true);
 text.disabled=true;syncColourPicker(text);assert.equal(button.disabled,false);button.click();
 const sections=panel.querySelectorAll('section');assert.equal(sections[1].getAttribute('aria-disabled'),'true');assert.match(sections[1].textContent,/Select text/);assert.equal(sections[1].querySelectorAll('.colour-none').length,0);
 sections[0].querySelector('[data-colour="#3b82f6"]').click();assert.equal(input.value,'#3b82f6');assert.equal(text.value,'#000000');assert.equal(panel.hidden,false);assert.equal(changes(),1);
 text.disabled=false;syncColourPicker(text);sections[1].querySelector('[data-colour="#ef4444"]').click();assert.equal(text.value,'#ef4444');assert.equal(input.value,'#3b82f6');closeColourPicker(text);assert.equal(panel.hidden,true);
 input.disabled=true;text.disabled=true;syncColourPicker(input);assert.equal(button.disabled,true);
},{combined:true}));
test('embedded palettes have no redundant second trigger or nested floating popup',()=>pickerTest(({host,panel,input,button})=>{
 assert.equal(button,null);assert.equal(panel.hidden,false);assert.equal(input.hidden,true);assert.equal(host.classList.contains('embedded-colour'),true);
},{embedded:true}));
