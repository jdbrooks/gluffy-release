import {PAPER_SIZES,readPrintSettings,validatePrintSettings,printLayout,createPrintSheet,scopeSVGIds,appendPageBreaks} from './printing.js';

/** Keep staged dialog values separate from the native document and its history. */
export function createPrintUI({getDocument,getSource,getBounds,applySettings,tell}) {
  const $=id=>document.getElementById(id),dialog=$('print-dialog');
  let opener=null,job=null,busy=false,previewSerial=0;
  function settings(){return validatePrintSettings({paper:$('print-paper').value,orientation:$('print-orientation').value,margin:$('print-margin').valueAsNumber,mode:$('print-mode').value,scale:$('print-scale').valueAsNumber,area:$('print-area').value,showBreaks:$('print-breaks').checked});}
  function layout(config=settings()){return printLayout(getBounds(config.area),config);}
  function fill(config){for(const key of ['paper','orientation','margin','mode','scale','area'])$('print-'+key).value=String(config[key]);$('print-breaks').checked=config.showBreaks;}
  function update(){
    $('print-scale').disabled=$('print-mode').value==='fit';$('print-preview').replaceChildren();
    try{
      const result=layout(),source=scopeSVGIds(getSource(result.settings.area),`gluffy-preview-${++previewSerial}-`),{bounds,columns,rows,pages}=result;
      const width=pages[0].width*columns,height=pages[0].height*rows,preview=document.createElementNS('http://www.w3.org/2000/svg','svg');
      preview.setAttribute('viewBox',`${pages[0].x-8} ${pages[0].y-8} ${width+16} ${height+16}`);
      preview.setAttribute('role','img');preview.setAttribute('aria-label',`${pages.length} print sheets in row order`);
      // Nest the source so page-area preview cannot reveal off-page objects.
      for(const [key,value]of Object.entries(bounds))source.setAttribute(key,String(value));source.setAttribute('overflow','hidden');
      const paper=document.createElementNS('http://www.w3.org/2000/svg','rect');for(const[key,value]of Object.entries({x:pages[0].x,y:pages[0].y,width,height,fill:'#fff'}))paper.setAttribute(key,String(value));
      const overlay=document.createElementNS('http://www.w3.org/2000/svg','g');appendPageBreaks(overlay,result);preview.append(paper,source,overlay);$('print-preview').append(preview);
      $('print-summary').textContent=`${pages.length} sheet${pages.length===1?'':'s'} · ${columns} across × ${rows} down · ${PAPER_SIZES[result.settings.paper].label} ${result.settings.orientation} · ${Number((result.scale*100).toFixed(1))}%`;
      $('perform-print').disabled=busy;$('apply-print').disabled=busy;return result;
    }catch(error){$('print-summary').textContent=error.message;$('perform-print').disabled=true;$('apply-print').disabled=true;return null;}
  }
  function cleanup(){job?.remove();job=null;document.body.classList.remove('gluffy-printing');}
  function prepare(config){cleanup();const result=layout(config);job=createPrintSheet(getSource(config.area),result);document.body.append(job);document.body.classList.add('gluffy-printing');return job;}
  function show(){if(busy)return;cleanup();opener=document.activeElement;fill(readPrintSettings(getDocument()));update();if(!dialog.open)dialog.showModal();$('print-paper').focus();}
  function close(){if(!busy)dialog.close();}
  async function print(){
    if(busy)return;const result=update();if(!result)return;
    busy=true;$('perform-print').disabled=true;$('apply-print').disabled=true;$('close-print').disabled=true;
    try{
      const root=prepare(result.settings);
      // Explicit decode avoids missing embedded raster/SVG images when print starts quickly.
      const images=new Set([...root.querySelectorAll('image')].map(node=>node.getAttribute('href')||node.getAttribute('xlink:href')).filter(Boolean));
      await Promise.all([...images].map(async source=>{const image=new window.Image();image.src=source;await image.decode();}));
      if(document.fonts?.ready)await document.fonts.ready;
      dialog.close();window.print();
      // Never use a timer: some browsers return while their print dialog is still open.
    }catch(error){cleanup();tell(error.message||'The browser could not prepare this print job.');}
    finally{busy=false;$('close-print').disabled=false;update();}
  }
  for(const id of ['print-paper','print-orientation','print-margin','print-mode','print-scale','print-area','print-breaks'])$(id).addEventListener('input',update);
  $('perform-print').onclick=print;$('close-print').onclick=close;
  $('apply-print').onclick=()=>{const result=update();if(result&&applySettings(result.settings))dialog.close();};
  dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
  dialog.addEventListener('close',()=>{opener?.isConnected&&opener.focus();});
  window.addEventListener('afterprint',cleanup);
  // Native browser-menu printing also uses the saved setup instead of printing editor chrome.
  window.addEventListener('beforeprint',()=>{if(!job)try{prepare(readPrintSettings(getDocument()));}catch(error){
    cleanup();job=document.createElement('div');job.className='print-sheet';
    const message=document.createElement('section');message.className='print-page print-error';message.style.width='210mm';message.style.height='297mm';message.style.padding='10mm';
    message.textContent=`Gluffy could not print this diagram. ${error.message} Open Print setup to choose a supported layout.`;job.append(message);document.body.append(job);document.body.classList.add('gluffy-printing');tell(error.message);
  }});
  return {show};
}
