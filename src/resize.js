// A shape's width and height are measured in its own axes, before rotation.
export function framePoint(frame, x, y) {
  const angle=(frame.rotation||0)*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  const dx=x-frame.width/2,dy=y-frame.height/2;
  return {x:frame.x+frame.width/2+c*dx-s*dy,y:frame.y+frame.height/2+s*dx+c*dy};
}

export function resizeFrame(frame, handle, delta, {preserveAspect=false,snap=value=>value}={}) {
  const horizontal=handle.includes('e')?1:handle.includes('w')?-1:0;
  const vertical=handle.includes('s')?1:handle.includes('n')?-1:0;
  const start=framePoint(frame,(horizontal+1)*frame.width/2,(vertical+1)*frame.height/2);
  const dx=snap(start.x+delta.x)-start.x,dy=snap(start.y+delta.y)-start.y;
  const angle=(frame.rotation||0)*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  let width=Math.max(1,frame.width+horizontal*(c*dx+s*dy));
  let height=Math.max(1,frame.height+vertical*(-s*dx+c*dy));
  if(preserveAspect){
    const sx=width/frame.width,sy=height/frame.height;
    const scale=Math.max(1/frame.width,1/frame.height,!horizontal?sy:!vertical?sx:Math.abs(sx-1)>Math.abs(sy-1)?sx:sy);
    width=frame.width*scale;height=frame.height*scale;
  }
  // Keep the opposite corner (or opposite edge midpoint) fixed in world space.
  const ax=(1-horizontal)/2,ay=(1-vertical)/2,anchor=framePoint(frame,ax*frame.width,ay*frame.height);
  const cx=(.5-ax)*width,cy=(.5-ay)*height;
  return {x:anchor.x+c*cx-s*cy-width/2,y:anchor.y+s*cx+c*cy-height/2,width,height};
}

export function resizeCursor(handle, rotation=0) {
  const directions=['e','se','s','sw','w','nw','n','ne'];
  return directions[((directions.indexOf(handle)+Math.round(rotation/45))%8+8)%8]+'-resize';
}
