import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Window} from 'happy-dom';

const source=await readFile(new URL('../index.html',import.meta.url),'utf8');

test('Insert commands remain in the application menu, not the toolbar',async()=>{
 const win=new Window({settings:{disableCSSFileLoading:true,disableJavaScriptFileLoading:true,disableJavaScriptEvaluation:true}});
 try{
  win.document.write(source);
  const file=win.document.querySelector('#insert-tools');
  assert.equal(file.querySelector('summary').textContent,'Insert');
  for(const command of ['image','templates']){
   const controls=[...win.document.querySelectorAll(`[data-command="${command}"]`)];
   assert.equal(controls.length,1,command);assert.ok(file.contains(controls[0]),command);assert.equal(controls[0].disabled,false);
   assert.ok(controls[0].closest('.menubar'));assert.equal(win.document.querySelector(`.actionbar [data-command="${command}"]`),null);
  }
  assert.match(file.querySelector('[data-command="image"]').textContent,/Image/);
  assert.match(file.querySelector('[data-command="templates"]').textContent,/From template/);
  const input=win.document.getElementById('image-input');assert.ok(input);assert.equal(input.type,'file');assert.equal(input.multiple,true);assert.match(input.accept,/image\/svg\+xml/);
  assert.ok(win.document.getElementById('templates-dialog'));
 }finally{await win.happyDOM.close();}
});
