import {syncColourPicker} from './colour-picker.js';
import {exportDimensions} from './exporting.js';

/** Export choices are transient and never change the native document. */
export function createExportUI({getBounds,getSource,getName,download,tell}) {
  const $=id=>document.getElementById(id),dialog=$('export-dialog');
  const fields=['export-format','export-area','export-scale','export-background'].map($);
  let opener=null,job=null;
  function settings(){return {format:$('export-format').value,area:$('export-area').value,scale:$('export-scale').value,background:$('export-background').value};}
  function update(){
    const config=settings(),fit=$('export-scale').querySelector('[value="fit"]');
    fit.disabled=config.format==='svg';
    if(fit.disabled&&config.scale==='fit'){$('export-scale').value='1';config.scale='1';}
    for(const field of fields){field.disabled=!!job;syncColourPicker(field);}
    try{
      const size=exportDimensions(getBounds(config.area),config.scale,config.format);
      $('export-summary').textContent=`${size.width.toLocaleString()} × ${size.height.toLocaleString()} px · ${Number((size.scale*100).toFixed(2))}%${config.scale==='fit'?' · Fit to Max Size':''}${job?' · Preparing image…':''}`;
      $('perform-export').disabled=!!job;return {config,size};
    }catch(error){$('export-summary').textContent=error.message;$('perform-export').disabled=true;return null;}
  }
  function cleanup(current){
    if(current.url){URL.revokeObjectURL(current.url);current.url=null;}
    if(current.image){current.image.src='';current.image=null;}
    if(current.canvas){current.canvas.width=0;current.canvas.height=0;current.canvas=null;}
  }
  function cancel(){if(job){const current=job;current.cancelled=true;job=null;cleanup(current);update();}}
  async function perform(){
    if(job)return;
    const result=update();if(!result)return;
    const {config,size}=result,current={cancelled:false};
    try{
      const out=getSource(config.area,config.background),name=getName();
      out.setAttribute('width',String(size.width));out.setAttribute('height',String(size.height));
      const source=new XMLSerializer().serializeToString(out);
      if(config.format==='svg'){
        download(new Blob([source],{type:'image/svg+xml'}),`${name}.svg`);
      }else{
        job=current;update();
        if(document.fonts?.ready)await document.fonts.ready;
        if(current.cancelled||!dialog.open)return;
        current.url=URL.createObjectURL(new Blob([source],{type:'image/svg+xml'}));
        current.image=new window.Image();current.image.src=current.url;
        try{await current.image.decode();}catch{if(!current.cancelled&&dialog.open)throw new Error('The browser could not render this image. Try a smaller scale or SVG.');}
        if(current.cancelled||!dialog.open)return;
        const target=current.canvas=document.createElement('canvas');target.width=size.width;target.height=size.height;
        const context=target.getContext('2d');
        if(!context)throw new Error('The browser could not allocate this image. Try a smaller scale or SVG.');
        // JPEG has no alpha channel. SVG's background overlays this white base
        // when a solid colour was chosen; transparent exports become white.
        if(config.format==='jpg'){context.fillStyle='#fff';context.fillRect(0,0,size.width,size.height);}
        context.drawImage(current.image,0,0);
        const type=config.format==='png'?'image/png':'image/jpeg';
        const blob=await new Promise(resolve=>target.toBlob(resolve,type,.94));
        if(current.cancelled||!dialog.open)return;
        if(!blob||blob.type!==type)throw new Error('The browser could not encode this image. Try a smaller scale or SVG.');
        download(blob,`${name}.${config.format}`);
      }
      if(job===current)job=null;
      dialog.close();tell('Image download requested.');
    }catch(error){if(!current.cancelled&&dialog.open)tell(error.message||'The browser could not export this image. Try a smaller scale or SVG.');}
    finally{cleanup(current);if(job===current)job=null;if(!job)update();}
  }
  for(const field of fields)field.addEventListener('change',update);
  $('perform-export').onclick=perform;
  dialog.addEventListener('close',()=>{if(dialog.open)return;cancel();if(opener?.isConnected)opener.focus();});
  dialog.addEventListener('cancel',cancel);
  dialog.querySelector('form').addEventListener('submit',cancel);
  return {show(){if(job)return;opener=document.activeElement;update();if(!dialog.open)dialog.showModal();$('export-format').focus();}};
}
