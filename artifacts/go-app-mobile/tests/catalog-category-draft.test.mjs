import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
const require=createRequire(path.join(process.cwd(),'package.json'));
const {evaluate}=require('./tests/helpers/react-lifecycle.cjs');
const draft=evaluate('data/catalogCategoryDraft.ts');
const plain=value=>JSON.parse(JSON.stringify(value));
const row=(id,category)=>({id,name:'Producto '+id,price:8.5,description:'Original',variant:'Mediano',category,confirmed:true,expectedCategory:category});

test('draft moves and reorders wrapped puzzle pieces without changing IDs, price, descriptions or source',()=>{
 const original=[row('a','Entrantes'),row('b','Entrantes'),row('c','Postres'),row('d','Postres')];
 const groups=draft.catalogDraftGroups(original),before=plain(groups);
 const moved=draft.moveCatalogDraftProduct(groups,'a',{categoryId:groups[1].id,beforeId:'d'});
 assert.deepEqual(plain(moved[1].rows.map(item=>item.id)),['c','a','d']);
 const same=draft.moveCatalogDraftProduct(moved,'d',{categoryId:groups[1].id,beforeId:'c'});
 assert.deepEqual(plain(same[1].rows.map(item=>item.id)),['d','c','a']);
 const reversed=draft.moveCatalogDraftGroup(same,groups[1].id,groups[0].id);
 const rows=draft.catalogDraftRows(reversed);
 assert.deepEqual(plain(rows.map(item=>item.id)),['d','c','a','b']);
 for(const item of rows){const source=original.find(v=>v.id===item.id);assert.equal(item.price,source.price);assert.equal(item.description,source.description);assert.equal(item.variant,source.variant);assert.equal(item.expectedCategory,source.expectedCategory);}
 assert.deepEqual(plain(groups),before);
 assert.equal(draft.moveCatalogDraftProduct(groups,'a',{categoryId:'missing',beforeId:null}),groups);
 assert.equal(draft.moveCatalogDraftProduct(groups,'a',{categoryId:groups[1].id,beforeId:'missing'}),groups);
});

test('empty destination, duplicate names, repeated source headings and incomplete suggestions are handled without data loss',()=>{
 const groups=draft.catalogDraftGroups([row('a','Entrantes'),row('b','Postres'),row('c','Entrantes')]);assert.equal(groups.length,3);
 assert.throws(()=>draft.catalogDraftGroups([row('a','Entrantes'),row('a','Postres')]),/repetidos/);
 assert.throws(()=>draft.renameCatalogDraftGroup(groups,groups[0].id,' POSTRES '),/existe/);
 assert.throws(()=>draft.renameCatalogDraftGroup(groups,groups[0].id,''),/nombre/);
 const empty=[...groups,{id:'new',name:'Bebidas',tone:3,rows:[]}];
 const moved=draft.moveCatalogDraftProduct(empty,'a',{categoryId:'new',beforeId:null});assert.equal(moved.at(-1).rows[0].id,'a');
 const suggestion=draft.applyCatalogDraftSuggestions(groups,[{id:'a',category:'Aperitivos'}]);
 assert.equal(draft.catalogDraftRows(suggestion).length,3);assert.equal(draft.catalogDraftRows(suggestion).find(item=>item.id==='b').category,'Postres');
 assert.throws(()=>draft.applyCatalogDraftSuggestions(groups,[{id:'other',category:'Bebidas'}]),/propuesta/);
});

test('measured puzzle targets resolve within rows, between wrapped lines and in empty categories',()=>{
 const rects=[{id:'g',categoryId:'g',kind:'category',x:10,y:100,width:330,height:240},
  {id:'a',categoryId:'g',kind:'product',x:20,y:150,width:110,height:52},
  {id:'b',categoryId:'g',kind:'product',x:140,y:150,width:150,height:52},
  {id:'c',categoryId:'g',kind:'product',x:20,y:215,width:200,height:52},
  {id:'empty',categoryId:'empty',kind:'category',x:10,y:350,width:330,height:80}];
 assert.deepEqual(plain(draft.catalogProductDrop(rects,50,175,'source')),{categoryId:'g',beforeId:'a'});
 assert.deepEqual(plain(draft.catalogProductDrop(rects,170,175,'source')),{categoryId:'g',beforeId:'b'});
 assert.deepEqual(plain(draft.catalogProductDrop(rects,320,175,'source')),{categoryId:'g',beforeId:'c'});
 assert.deepEqual(plain(draft.catalogProductDrop(rects,260,250,'source')),{categoryId:'g',beforeId:null});
 assert.deepEqual(plain(draft.catalogProductDrop(rects,40,370,'source')),{categoryId:'empty',beforeId:null});
 assert.equal(draft.catalogProductDrop(rects,500,175,'source'),null);
 assert.equal(draft.catalogCategoryDrop(rects,250,'g'),'empty');assert.equal(draft.catalogCategoryDrop(rects,440,'g'),null);
});

test('automatic edge scroll is proportional, bounded and stationary away from edges',()=>{
 assert.equal(draft.catalogDragScroll(300,100,500,200,1200),200);
 assert.ok(draft.catalogDragScroll(105,100,500,200,1200)<200);
 assert.ok(draft.catalogDragScroll(595,100,500,200,1200)>200);
 assert.equal(draft.catalogDragScroll(90,100,500,0,1200),0);
 assert.equal(draft.catalogDragScroll(610,100,500,700,1200),700);
 assert.equal(draft.catalogDragScroll(610,100,0,123,1200),123);
});
