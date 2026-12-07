import test from 'node:test';
import assert from 'node:assert/strict';
import { libraries } from '../src/libraries.js';
import { COMMON_SHAPES, paletteLibraries } from '../src/palette.js';

test('Common palette is a small presentation-only subset',()=>{
 const before=JSON.stringify(libraries),common=paletteLibraries(libraries);
 assert.equal(common.length,1);assert.equal(common[0].name,'Common');assert.deepEqual(common[0].shapes.map(shape=>shape.id),COMMON_SHAPES);assert.equal(new Set(COMMON_SHAPES).size,15);assert.equal(JSON.stringify(libraries),before);
});
test('Search spans all libraries regardless of current browsing category',()=>{
 for(const category of ['common','network','custom:local'])assert.ok(paletteLibraries(libraries,{category,search:'mindmap-central'}).some(library=>library.shapes.some(shape=>shape.id==='mindmap-central')));
 assert.ok(paletteLibraries(libraries,{category:'all'}).some(library=>library.id==='floorplan'));assert.equal(paletteLibraries(libraries,{category:'network'}).length,1);assert.equal(paletteLibraries(libraries,{search:'no-such-unique-asset'}).length,0);
});
