import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
import {catalogStructureTree} from '../../../lib/api-zod/src/catalog-structure.ts';
const require=createRequire(path.join(process.cwd(),'package.json'));
const {React,createRoot,document,evaluate}=require('./tests/helpers/react-lifecycle.cjs');
const business='11111111-1111-4111-8111-111111111111';
const group=(id,order)=>({id,name:id,order,archived:false});
const graph={version:1,revision:0,scope:{kind:'business',businessId:business},groups:[group('Comidas',0),group('Cenas',1)],
 subgroups:[{...group('Entrantes-mediodía',0),groupId:'Comidas'},{...group('Entrantes-noche',0),groupId:'Cenas'}],
 memberships:[{id:'m1',itemId:'same-product',subgroupId:'Entrantes-mediodía',order:0,archived:false},{id:'m2',itemId:'same-product',subgroupId:'Entrantes-noche',order:0,archived:false}]};
const canonical={id:'same-product',businessId:business,title:'Producto con un nombre largo que se consulta completo al editar',price:8.5,currency:'EUR',priceKnown:true,type:'product',catalogKind:'product',photoUri:'go-storage:private/example.jpg'};

async function fixture({items=[canonical],collapsed=new Set()}={}){
 const records=new Map(),gestures=[],calls={edits:[],renames:[],toggles:[],addGroups:[],addItems:[]};
 const native=name=>props=>{const id=React.useId();records.set(id,{...props,native:name});return React.createElement('div',{'data-record-id':id},props.children);};
 const components=Object.fromEntries(['View','Text','Image','Pressable'].map(name=>[name,native(name)]));
 const {CatalogStructureGrid}=evaluate('components/empresa/CatalogStructureGrid.tsx',{
  'react-native':{...components,useWindowDimensions:()=>({width:390,height:844,fontScale:1})},
  'react-native-reanimated':{__esModule:true,default:{View:components.View},LinearTransition:{duration:()=>({})}},
  'expo-image':{Image:components.Image},'@expo/vector-icons':{Feather:()=>null},'@workspace/api-zod':{catalogStructureTree},
  '@/data/catalogEditorLayout':evaluate('data/catalogEditorLayout.ts'),
  '@/components/booking/CatalogPhotoView':{useCatalogPhotoSource:item=>({uri:item.photoUri})},
  '@/components/ui/GoPressable':{GoPressable:components.Pressable},
  './CatalogCategoryOrganizer':{CatalogDragPiece:props=>{gestures.push(props);return props.children;}},
 });
 const container=document.createElement('div'),root=createRoot(container),nodes=node=>[node,...node.childNodes.flatMap(nodes)];
 const visible=()=>nodes(container).map(node=>records.get(node.attributes?.['data-record-id'])).filter(Boolean);
 const get=id=>{const props=visible().find(props=>props.testID===id||props.accessibilityLabel===id);assert.ok(props,'Missing '+id);return props;};
 const settle=fn=>React.act(async()=>{await fn?.();await Promise.resolve();});
 const props={graph,items,width:390,disabled:false,collapsed,onToggle:id=>calls.toggles.push(id),onEditItem:(...args)=>calls.edits.push(args),
  onRename:(...args)=>calls.renames.push(args),onAddSubgroup:id=>calls.addGroups.push(id),onAddItem:id=>calls.addItems.push(id),
  drag:{start(){},move(){},end(){},register(){},onLayout(){}}};
 await settle(()=>root.render(React.createElement(CatalogStructureGrid,props)));
 return{calls,gestures,get,visible,settle,render:patch=>settle(()=>root.render(React.createElement(CatalogStructureGrid,{...props,...patch}))),text:()=>container.textContent,close:()=>settle(()=>root.unmount())};
}

test('nested uniform photo tiles use one canonical item and edit the selected association',async()=>{
 const f=await fixture();try{
  const a=f.get('universal-catalog-item-m1'),b=f.get('universal-catalog-item-m2');
  assert.equal(a.accessibilityLabel,b.accessibilityLabel);assert.match(a.accessibilityLabel,/Compartido entre grupos/);
  await f.settle(()=>a.onPress());await f.settle(()=>b.onPress());assert.deepEqual(f.calls.edits,[['same-product','m1'],['same-product','m2']]);
  const tiles=f.visible().filter(row=>row.native==='Image');assert.equal(tiles.length,2);assert.equal(tiles[0].source.uri,canonical.photoUri);assert.deepEqual(tiles[0].style,tiles[1].style);
  assert.equal(f.gestures.filter(row=>row.kind==='product').length,2);assert.ok(f.gestures.some(row=>row.id==='Comidas'&&row.kind==='category'));assert.ok(f.gestures.some(row=>row.id==='Entrantes-mediodía'&&row.kind==='category'));
 }finally{await f.close();}
});

test('collapsed groups retain references; create and rename callbacks reuse the existing identity',async()=>{
 const f=await fixture({collapsed:new Set(['Cenas'])});try{
  assert.equal(f.visible().filter(row=>row.testID?.startsWith('universal-catalog-item-')).length,1);
  await f.settle(()=>f.get('Renombrar Comidas').onPress());await f.settle(()=>f.get('Añadir subgrupo a Comidas').onPress());await f.settle(()=>f.get('Añadir producto o servicio a Entrantes-mediodía').onPress());
  assert.deepEqual(f.calls.renames,[['group','Comidas']]);assert.deepEqual(f.calls.addGroups,['Comidas']);assert.deepEqual(f.calls.addItems,['Entrantes-mediodía']);
  await f.settle(()=>f.get('Desplegar Cenas').onPress());assert.deepEqual(f.calls.toggles,['Cenas']);assert.equal(graph.memberships.length,2);
 }finally{await f.close();}
});

test('foreign-company item cannot be displayed through a reused ID; a missing reference remains an explicit error',async()=>{
 const f=await fixture({items:[{...canonical,businessId:'foreign',title:'Private foreign title'}]});try{
  assert.doesNotMatch(f.text(),/Private foreign title/);assert.match(f.text(),/referencia cambió/);assert.equal(f.visible().filter(row=>row.testID==='universal-catalog-missing-item').length,2);
 }finally{await f.close();}
});
