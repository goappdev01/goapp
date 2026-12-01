import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const dir=await mkdtemp(path.join(tmpdir(),'go-layout-test-'));
await build({entryPoints:['src/lib/catalogLayout.ts'],outfile:path.join(dir,'layout.mjs'),bundle:true,platform:'node',format:'esm'});
const {extractCatalogLayout,catalogTsvWords,catalogPdfWords}=await import(pathToFileURL(path.join(dir,'layout.mjs')));
const word=(text,x,y,width=80)=>({text,x,y,width,height:16,confidence:95});

test('spatial parser keeps parallel product/price columns separate and retains explicit descriptions',()=>{
  const rows=extractCatalogLayout([
    word('Entrantes',10,0),word('Bebidas',360,0),
    word('Ensalada',10,60),word('(con tomate)',10,80),word('8,50',250,60,45),
    word('Gazpacho',10,130),word('6,00',250,130,45),
    word('Agua',360,60),word('2,50',600,60,45),
    word('Zumo',360,130),word('3,50',600,130,45),
  ]);
  assert.deepEqual(rows.map(r=>[r.name,r.price,r.category]),[
    ['Ensalada',8.5,'Entrantes'],['Gazpacho',6,'Entrantes'],['Agua',2.5,'Bebidas'],['Zumo',3.5,'Bebidas']]);
  assert.equal(rows[0].description,'(con tomate)');
  assert.ok(rows.every(r=>r.needsReview&&r.duration===null));
});
test('explicit currency supports integer and handwritten decimal punctuation without treating serving sizes as prices',()=>{
  const rows=extractCatalogLayout([word('Tortilla',10,30),word("6’5€",200,30),word('Pan',10,80),word('2€',200,80)]);
  assert.deepEqual(rows.map(r=>r.price),[6.5,2]);
  assert.deepEqual(extractCatalogLayout([word('Sin precios',10,30),word('250',200,30)]),[]);
  assert.deepEqual(extractCatalogLayout([word('BARRA SALÓN',10,30),word('7,00',200,30)]),[]);
});
test('real native formats preserve word coordinates, confidence and XML entities',()=>{
  const tsv='level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext\n5\t1\t1\t1\t2\t1\t10\t20\t50\t16\t92\tCafé';
  assert.equal(catalogTsvWords(tsv)[0].text,'Café');
  assert.deepEqual(catalogPdfWords('<word xMin="10" yMin="20" xMax="60" yMax="36">Caf&#233; &amp; té</word>')[0],
    {x:10,y:20,width:50,height:16,confidence:100,text:'Café & té'});
});
test.after(()=>rm(dir,{recursive:true,force:true}));
