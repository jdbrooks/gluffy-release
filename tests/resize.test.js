import test from 'node:test';
import assert from 'node:assert/strict';
import {framePoint,resizeFrame,resizeCursor} from '../src/resize.js';

const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,`${actual} ≈ ${expected}`);
const handles=['nw','n','ne','e','se','s','sw','w'];
for(const rotation of [0,37,90,180,270,-25])test(`local resize handles preserve opposite anchors at ${rotation} degrees`,()=>{
  const frame={x:120,y:80,width:173.4582,height:100,rotation};
  for(const handle of handles){
    const hx=handle.includes('e')?1:handle.includes('w')?0:.5,hy=handle.includes('s')?1:handle.includes('n')?0:.5;
    const width=frame.width+(hx===.5?0:60),height=frame.height+(hy===.5?0:25);
    const angle=rotation*Math.PI/180,lx=(hx-.5)*120,ly=(hy-.5)*50;
    const delta={x:Math.cos(angle)*lx-Math.sin(angle)*ly,y:Math.sin(angle)*lx+Math.cos(angle)*ly};
    const next={...resizeFrame(frame,handle,delta),rotation};near(next.width,width);near(next.height,height);
    const before=framePoint(frame,(1-hx)*frame.width,(1-hy)*frame.height),after=framePoint(next,(1-hx)*next.width,(1-hy)*next.height);near(after.x,before.x);near(after.y,before.y);
    const start=framePoint(frame,hx*frame.width,hy*frame.height),end=framePoint(next,hx*next.width,hy*next.height);near(end.x,start.x+delta.x);near(end.y,start.y+delta.y);
  }
});

test('aspect-constrained corner and edge drags keep their opposite anchors',()=>{
 const frame={x:120,y:80,width:160,height:100,rotation:37};
 for(const handle of handles){
  const hx=handle.includes('e')?1:handle.includes('w')?0:.5,hy=handle.includes('s')?1:handle.includes('n')?0:.5;
  const next={...resizeFrame(frame,handle,{x:30,y:40},{preserveAspect:true}),rotation:frame.rotation};near(next.width/next.height,frame.width/frame.height);
  const before=framePoint(frame,(1-hx)*frame.width,(1-hy)*frame.height),after=framePoint(next,(1-hx)*next.width,(1-hy)*next.height);near(after.x,before.x);near(after.y,before.y);
 }
});

test('resize clamps at the opposite edge, snaps world coordinates, and rotates cursors',()=>{
 const frame={x:10,y:20,width:160,height:100,rotation:0};
 assert.deepEqual(resizeFrame(frame,'nw',{x:500,y:500}),{x:169,y:119,width:1,height:1});
 assert.deepEqual(resizeFrame(frame,'se',{x:13,y:13},{snap:value=>Math.round(value/20)*20}),{x:10,y:20,width:170,height:120});
 assert.equal(resizeCursor('e',90),'s-resize');assert.equal(resizeCursor('nw',-90),'sw-resize');
});
