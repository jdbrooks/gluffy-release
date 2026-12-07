/** Shared preset palettes. Hidden fields retain the editor’s existing commit semantics. */
const pickers = new WeakMap();
const clamp = (n, min = 0, max = 1) => Math.max(min, Math.min(max, n));
const hue = n => ((n % 360) + 360) % 360;
export function rgbToHsv(r, g, b, a = 1) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
  return { h: delta ? hue(60 * (max === r ? (g - b) / delta : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4)) : 0, s: max ? delta / max : 0, v: max, a };
}
export function hsvToHex({ h, s, v, a = 1 }) {
  h = hue(h) / 60; s = clamp(s); v = clamp(v);
  const c = v * s, x = c * (1 - Math.abs(h % 2 - 1)), m = v - c;
  const rgb = [[c,x,0],[x,c,0],[0,c,x],[0,x,c],[x,0,c],[c,0,x]][Math.floor(h)];
  const byte = value => Math.round((clamp(value) + Number.EPSILON) * 255).toString(16).padStart(2, '0');
  return '#' + rgb.map(value => byte(value + m)).join('') + (a < 1 ? byte(a) : '');
}
export function parseColour(value, document) {
  value = String(value).trim().toLowerCase();
  if (/^#(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})$/.test(value)) {
    let hex = value.slice(1); if (hex.length < 5) hex = [...hex].map(c => c + c).join('');
    return rgbToHsv(...[0,2,4].map(i => parseInt(hex.slice(i, i + 2), 16)), hex.length === 8 ? parseInt(hex.slice(6), 16) / 255 : 1);
  }
  const rgb = value.match(/^rgba?\(\s*([\d.]+%?)\s*,\s*([\d.]+%?)\s*,\s*([\d.]+%?)(?:\s*,\s*([\d.]+%?))?\s*\)$/);
  if (rgb) return rgbToHsv(...rgb.slice(1,4).map(c => clamp(parseFloat(c) * (c.endsWith('%') ? 2.55 : 1), 0, 255)), rgb[4] ? clamp(parseFloat(rgb[4]) / (rgb[4].endsWith('%') ? 100 : 1)) : 1);
  const hsl = value.match(/^hsla?\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%(?:\s*,\s*([\d.]+))?\s*\)$/);
  if (hsl) { const s = clamp(Number(hsl[2]) / 100), l = clamp(Number(hsl[3]) / 100), v = l + s * Math.min(l, 1-l); return {h:hue(Number(hsl[1])), s:v ? 2 * (1-l/v) : 0, v, a:hsl[4] == null ? 1 : clamp(Number(hsl[4]))}; }
  // Resolve named CSS colours without treating arbitrary imported styles as markup.
  if (document && /^[a-z]{1,24}$/.test(value) && !['none','inherit','initial','unset','revert','currentcolor'].includes(value)) {
    const probe = document.createElement('span'); probe.style.color = value;
    if (probe.style.color) { probe.hidden = true; document.body.append(probe); const computed = document.defaultView.getComputedStyle(probe).color; probe.remove(); if (computed !== value) return parseColour(computed); }
  }
  return null;
}

// An original, shared palette: greys, familiar colours, then light-to-dark shades.
const hues = [['Red','#ef4444'],['Orange','#f59e0b'],['Yellow','#eab308'],['Green','#22c55e'],['Cyan','#06b6d4'],['Blue','#3b82f6'],['Purple','#8b5cf6'],['Pink','#ec4899']];
const shade = (hex, amount) => '#' + [1,3,5].map(i => {
  const value = parseInt(hex.slice(i,i+2),16);
  return Math.round(amount > 0 ? value + (255-value)*amount : value*(1+amount)).toString(16).padStart(2,'0');
}).join('');
export const COLOUR_PRESETS = [
  ...['#000000','#333333','#666666','#999999','#bbbbbb','#dddddd','#eeeeee','#ffffff'].map((colour,i) => ({colour,name:['Black','Charcoal','Dark grey','Grey','Silver','Light grey','Pale grey','White'][i]})),
  ...hues.map(([name,colour]) => ({colour,name})),
  ...[[.8,'Pale'],[.5,'Light'],[-.25,'Deep'],[-.55,'Dark']].flatMap(([amount,tone]) => hues.map(([name,colour]) => ({colour:shade(colour,amount),name:`${tone} ${name.toLowerCase()}`}))),
];
export function closeColourPicker(input) { pickers.get(input)?.close(); }
export function syncColourPicker(input) { pickers.get(input)?.sync(); }

function createPalettes(configs, {combined=false, embedded=false}={}) {
  const input=configs[0].input, document=input.ownerDocument, window=document.defaultView;
  const make=(tag,attrs={},text)=>{const el=document.createElement(tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);if(text!=null)el.textContent=text;return el;};
  const host=make('div',{class:`colour-field${combined?' compact-colour combined-colour':''}${embedded?' embedded-colour':''}`});
  const original=input.closest('label');(original||input).before(host);
  const button=embedded?null:make('button',{type:'button',class:'colour-trigger','aria-label':combined?'Text and background colours':`Choose ${configs[0].name.toLowerCase()}`,'aria-expanded':'false','aria-controls':`${input.id}-picker`});
  const preview=make('span',{class:'colour-preview','aria-hidden':'true'});
  if(button){button.append(preview);if(combined)button.append(make('span',{class:'colour-symbol','aria-hidden':'true'},'A'));button.append(make('span',{class:'colour-chevron','aria-hidden':'true'},'▾'));host.append(button);}
  const panel=make('div',{id:`${input.id}-picker`,class:`colour-picker${combined?' colour-picker-pair':''}`,role:'group','aria-label':combined?'Text and background colours':`${configs[0].name} colours`});
  panel.hidden=!embedded;host.append(panel);
  const columns=make('div',{class:'colour-palette-columns'});panel.append(columns);
  let emitting=false;
  const sections=configs.map(config=>{
    const {input,name,allowNone=false,noneLabel='No colour',hint=''}=config;
    const label=input.closest('label');input.hidden=true;input.tabIndex=-1;input.spellcheck=false;
    const section=make('section',{class:'colour-palette-section','aria-labelledby':`${input.id}-heading`});columns.append(section);
    section.append(make('strong',{id:`${input.id}-heading`,class:'colour-palette-heading'},name),input);label?.remove();
    const help=make('p',{id:`${input.id}-scope`,class:'colour-scope'},typeof hint==='function'?hint():hint);section.append(help);
    const none=allowNone?make('button',{type:'button',class:'colour-none','aria-pressed':'false'},noneLabel):null;
    if(none){none.addEventListener('click',()=>choose('none'));section.append(none);}
    else if(combined)section.append(make('div',{class:'colour-none-space','aria-hidden':'true'}));
    const grid=make('div',{class:'colour-presets',role:'group','aria-label':`${name} preset colours`,'aria-describedby':help.id});section.append(grid);
    const buttons=[];
    // Most controls are never opened. Build hidden popup swatches only on demand.
    function build(){
      if(buttons.length)return;
      for(const {colour,name:colourName} of COLOUR_PRESETS){
      const swatch=make('button',{type:'button',class:'colour-preset',title:colourName,'aria-label':`${name}: ${colourName.toLowerCase()}`,'aria-pressed':'false',tabindex:'-1'});
      swatch.dataset.colour=colour;swatch.style.backgroundColor=colour;grid.append(swatch);
      swatch.addEventListener('click',()=>choose(colour));
      buttons.push(swatch);
      }
    }
    if(embedded)build();
    const current=make('div',{class:'colour-current'}),currentSwatch=make('span',{class:'colour-current-swatch','aria-hidden':'true'}),status=make('span',{role:'status'});
    current.append(currentSwatch,status);section.append(current);
    let active=0;
    function choose(value){
      if(input.disabled||input.readOnly)return;
      // Opening and reselecting the existing colour must not normalize imported values.
      const parsed=parseColour(input.value,document),equal=value==='none'?/^(none|transparent)$/i.test(input.value):parsed&&hsvToHex(parsed)===value;
      if(equal&&input.dataset.mixed!=='true'){sync();return;}
      input.value=value;emitting=true;
      try{input.dispatchEvent(new window.Event('input',{bubbles:true}));input.dispatchEvent(new window.Event('change',{bubbles:true}));}
      finally{emitting=false;}
      sync();
    }
    function rove(index,focus=false){active=index;buttons.forEach((b,i)=>b.tabIndex=i===index&&!b.disabled?0:-1);if(focus)buttons[index].focus({preventScroll:true});}
    grid.addEventListener('keydown',event=>{
      if(event.ctrlKey||event.metaKey||event.altKey)return;
      const index=buttons.indexOf(event.target);if(index<0)return;
      const row=Math.floor(index/8)*8,column=index%8;
      const next={ArrowLeft:row+(column+7)%8,ArrowRight:row+(column+1)%8,ArrowUp:(index+40)%48,ArrowDown:(index+8)%48,Home:row,End:row+7}[event.key];
      if(next!=null){event.preventDefault();event.stopPropagation();rove(next,true);}
    });
    grid.addEventListener('focusin',event=>{const index=buttons.indexOf(event.target);if(index>=0)rove(index);});
    function syncSection(){
      const disabled=input.disabled||input.readOnly,mixed=input.dataset.mixed==='true'||input.value===''&&input.placeholder==='Mixed';
      const parsed=parseColour(input.value,document),canonical=parsed?hsvToHex(parsed):null;
      const noFill=allowNone&&/^(none|transparent)$/i.test(input.value),selected=mixed?-1:COLOUR_PRESETS.findIndex(p=>p.colour===canonical);
      section.setAttribute('aria-disabled',String(disabled));
      buttons.forEach((b,i)=>{b.disabled=disabled;b.setAttribute('aria-pressed',String(i===selected));});
      if(none){none.disabled=disabled;none.setAttribute('aria-pressed',String(noFill&&!mixed));}
      const scope=disabled&&config.emptyHint?config.emptyHint:hint;help.textContent=typeof scope==='function'?scope():scope;
      status.textContent=mixed?'Mixed':noFill?'':parsed&&selected<0?'Current colour':!parsed&&input.value?'Current colour preserved':'';
      currentSwatch.hidden=!parsed||mixed||selected>=0||noFill;currentSwatch.style.backgroundColor=canonical||'transparent';
      current.hidden=!status.textContent;currentSwatch.title=parsed?.a<1?`${Math.round(parsed.a*100)}% opacity`:'Current colour';
      rove(selected>=0&&!grid.contains(document.activeElement)?selected:active);
      return {disabled,mixed,canonical,noFill};
    }
    input.addEventListener('input',()=>{if(!emitting)sync();});input.addEventListener('change',()=>{if(!emitting)sync();});
    return {input,build,sync:syncSection,first:()=>buttons.find(b=>b.tabIndex===0&&!b.disabled)||none};
  });
  original?.remove();
  function position(){
    if(!button||panel.hidden)return;
    const r=button.getBoundingClientRect(),width=Math.min(combined?488:248,Math.max(0,window.innerWidth-16));
    panel.style.width=`${width}px`;panel.style.maxHeight=`${Math.max(80,window.innerHeight-16)}px`;
    panel.style.left=`${Math.max(8,Math.min(r.left,window.innerWidth-width-8))}px`;
    const height=panel.getBoundingClientRect().height;
    panel.style.top=`${Math.max(8,Math.min(r.bottom+5,window.innerHeight-height-8))}px`;
  }
  function close(focus=false){if(!button)return;panel.hidden=true;button.setAttribute('aria-expanded','false');if(focus)button.focus({preventScroll:true});}
  function sync(){
    const states=sections.map(s=>s.sync());
    if(!button)return;
    button.disabled=states.every(s=>s.disabled);if(button.disabled)close();
    preview.style.backgroundColor=states[0].canonical||'transparent';button.dataset.empty=String(states[0].noFill||!states[0].canonical);button.dataset.mixed=String(states.some(s=>s.mixed));
    button.title=combined?'Text and background colours':`${configs[0].name}: ${states[0].mixed?'Mixed':states[0].noFill?configs[0].noneLabel||'No colour':'Choose colour'}`;
  }
  if(button){
    button.addEventListener('click',()=>{if(!panel.hidden){close(true);return;}sections.forEach(s=>s.build());sync();panel.hidden=false;button.setAttribute('aria-expanded','true');position();sections.find(s=>!s.input.disabled&&!s.input.readOnly)?.first()?.focus({preventScroll:true});});
    host.addEventListener('keydown',event=>{if(!panel.hidden&&event.key==='Escape'){event.preventDefault();event.stopPropagation();close(true);}});
    document.addEventListener('pointerdown',event=>{if(!host.contains(event.target))close();},true);
    host.addEventListener('focusout',event=>{if(!emitting&&event.relatedTarget&&!host.contains(event.relatedTarget))close();});
    host.closest('dialog')?.addEventListener('close',()=>close());
    const disclosure=host.closest('details');disclosure?.addEventListener('toggle',()=>{if(!disclosure.open)close();});
    document.addEventListener('toolbarlayout',position);
    window.addEventListener('blur',()=>close());window.addEventListener('resize',position);document.addEventListener('scroll',position,true);
  }
  const api={sync,close};for(const config of configs)pickers.set(config.input,api);sync();return api;
}

export function createColourPicker(input,{name,allowNone=false,noneLabel='No colour',embedded=false}={}){
  name ||= input.getAttribute('aria-label')||input.closest('label')?.textContent.trim()||'Colour';
  return createPalettes([{input,name,allowNone,noneLabel}],{embedded});
}
export function createTextColourPicker(background,text,{inline=false,scope=()=>inline?'inline':'selection'}={}){
  return createPalettes([
    {input:background,name:'Background colour',allowNone:true,noneLabel:'No Fill',hint:()=>scope()==='inline'?'Whole label':scope()==='creation'?'Next text object':'Selected labels'},
    {input:text,name:'Text colour',hint:()=>scope()==='inline'?'Selected words':scope()==='creation'?'Next text object':'Selected labels',emptyHint:()=>scope()==='inline'?'Select text to change its colour.':''},
  ],{combined:true});
}
