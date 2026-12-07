import test from 'node:test';
import assert from 'node:assert/strict';
import {exportDimensions,MAX_RASTER_DIMENSION,MAX_RASTER_PIXELS} from '../src/exporting.js';

test('fixed export scales retain ceil rounding and include 400 percent',()=>{
  for(const format of ['svg','png','jpg'])for(const scale of [1,2,3,4])assert.deepEqual(exportDimensions({width:100.1,height:50.3},String(scale),format),{width:Math.ceil(100.1*scale),height:Math.ceil(50.3*scale),scale});
});
test('fixed raster caps reject allocation while SVG remains vector-scalable',()=>{
  assert.deepEqual(exportDimensions({width:2000,height:2000},4,'png'),{width:8000,height:8000,scale:4});
  for(const dimensions of [{width:2000.01,height:2000},{width:4097,height:1}])assert.throws(()=>exportDimensions(dimensions,4,'png'),/Fit to Max Size/);
  assert.equal(exportDimensions({width:20000,height:20000},4,'svg').width,80000);
});
test('fit upscales small areas and downscales large ones to the raster budget',()=>{
  assert.deepEqual(exportDimensions({width:100,height:100},'fit','png'),{width:8000,height:8000,scale:80});
  assert.deepEqual(exportDimensions({width:16000,height:16000},'fit','jpg'),{width:8000,height:8000,scale:.5});
  for(const [width,height] of [[20000,10],[10,20000]]){
    const size=exportDimensions({width,height},'fit','png');assert.equal(Math.max(size.width,size.height),16384);assert.equal(Math.min(size.width,size.height),9);
  }
});
test('fit verifies rounded pixel dimensions for fractional and extreme aspect ratios',()=>{
  for(const [width,height] of [[234.567,123.456],[10000,7999.99],[1,1e8],[1e8,1],[1e308,1e308],[.001,.003],[1900.0001,300.9]]){
    const size=exportDimensions({width,height},'fit','png');
    assert.ok(size.width>0&&size.height>0);assert.ok(size.width<=MAX_RASTER_DIMENSION&&size.height<=MAX_RASTER_DIMENSION);assert.ok(size.width*size.height<=MAX_RASTER_PIXELS);
    assert.ok(Math.abs(size.width-width*size.scale)<=1);assert.ok(Math.abs(size.height-height*size.scale)<=1);
    const beyond={width:Math.ceil(width*size.scale*1.001),height:Math.ceil(height*size.scale*1.001)};
    assert.ok(beyond.width>MAX_RASTER_DIMENSION||beyond.height>MAX_RASTER_DIMENSION||beyond.width*beyond.height>MAX_RASTER_PIXELS);
  }
});
test('invalid export inputs fail before allocation',()=>{
  for(const invalid of [0,-1,NaN,Infinity,'100',null,undefined])assert.throws(()=>exportDimensions({width:invalid,height:10},'fit','png'),/finite, positive/);
  for(const invalid of ['',0,-1,NaN,Infinity,5,'auto'])assert.throws(()=>exportDimensions({width:10,height:10},invalid,'png'),/scale/);
  assert.throws(()=>exportDimensions({width:10,height:10},'fit','svg'),/PNG and JPG/);
  assert.throws(()=>exportDimensions({width:10,height:10},1,'gif'),/SVG, PNG or JPG/);
  assert.throws(()=>exportDimensions({width:1e308,height:1e308},4,'svg'),/too large/);
});
