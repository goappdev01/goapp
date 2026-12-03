import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalogEditorGrid} from '../data/catalogEditorLayout.ts';
for(const width of [284,339,354,732,988,1404]) for(const scale of [1,1.3,2]) test(`uniform catalogue grid fits ${width}px at font scale ${scale}`,()=>{
 const grid=catalogEditorGrid(width,scale);
 assert.ok(grid.columns>=1);assert.ok(grid.cardWidth>0);assert.ok(grid.cardHeight>=grid.imageHeight+grid.nameHeight+grid.priceHeight);
 assert.ok(grid.cardWidth*grid.columns+grid.gap*(grid.columns-1)<=width+0.001);
 if(scale===1&&width<=354)assert.equal(grid.columns,2);
 if(width>=732)assert.ok(grid.columns>=2);
 assert.deepEqual(catalogEditorGrid(width,scale),grid);
});
