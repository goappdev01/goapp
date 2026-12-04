import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {shoppingFixture,shoppingUI} from './helpers/shopping-fixture.mjs';
const h=createRequire(import.meta.url)('./helpers/unified-note-fixture.cjs'),layout=h.load('lib/shoppingScreenLayout.ts');
const flat=value=>Object.assign({},...(Array.isArray(value)?value:[value]).filter(Boolean));
test('equal circular actions stay in bounds, do not overlap and mirror on phones and tablets',()=>{
 for(const width of [296,366,406,720])for(const count of [1,2,3,4,5]){
  const a=layout.shoppingListOrbitLayout(width,count,'right'),b=layout.shoppingListOrbitLayout(width,count,'left');
  assert.ok(a.width<=width);assert.ok(a.diameter>=44);assert.equal(a.diameter,b.diameter);
  for(let i=0;i<count;i++){const p=a.points[i];assert.ok(p.x>=-.001&&p.y>=-.001);assert.ok(p.x+a.diameter<=a.width+.001&&p.y+a.diameter<=a.height+.001);assert.ok(Math.abs(p.x+b.points[i].x+a.diameter-a.width)<.001);assert.equal(p.y,b.points[i].y);
   for(let j=0;j<i;j++){const q=a.points[j];assert.ok(Math.hypot(p.x-q.x,p.y-q.y)>a.diameter+1);assert.ok(Math.abs(p.x-q.x)>=a.diameter||Math.abs(p.y-q.y)>=a.diameter);}
  }
 }
});
for(const handedness of ['left','right'])test(`Mis listas ${handedness}: circles and readable complete labels replace the staircase`,async()=>{
 const f=await shoppingFixture();let ui;try{ui=await shoppingUI(f,{width:390,handedness});await ui.tap('shopping-list');
  for(const id of ['shopping-list-create','shopping-list-rename','shopping-list-share','shopping-list-delete','shopping-list']){const s=flat(ui.hosts.get(id).style);assert.equal(s.width,s.height);assert.equal(s.borderRadius,s.width/2);const label=ui.hosts.get(id+'-label');assert.equal(label.numberOfLines,id.endsWith("create")||id.endsWith("delete")?2:1);assert.equal(label.adjustsFontSizeToFit,true);}
  assert.equal(ui.hosts.get('shopping-navigation-frame').handedness,handedness);assert.equal(ui.hosts.has('shopping-navigation-space'),false);assert.equal(flat(ui.hosts.get('shopping-list-name').style).width,366);assert.equal(ui.hosts.has('shopping-list-action-measure-0'),false);
  await ui.run(()=>ui.hosts.get('shopping-list-name').onChangeText('Semana'));await ui.tap('shopping-list-create');assert.equal(f.disk.rows.filter(r=>r.note?.title==='Semana').length,1);assert.ok(ui.hosts.has('shopping-seven-orbits'));
 }finally{await ui?.close();f.disk.close();}
});
test('without an active list only the applicable create action is present',async()=>{
 const f=await shoppingFixture();let ui;try{ui=await shoppingUI(f,{startList:false});await ui.tap('shopping-manage-lists');assert.ok(ui.hosts.has('shopping-list-create'));for(const id of ['shopping-list-rename','shopping-list-share','shopping-list-delete','shopping-list'])assert.equal(ui.hosts.has(id),false);}finally{await ui?.close();f.disk.close();}
});
test('rename, sharing and confirmed soft deletion preserve identities and products',async()=>{
 const f=await shoppingFixture();let ui;try{const first=await f.open();await f.add('Pan común');const second=await f.api().createShoppingList(f.disk.scope,f.disk.active,'Otra');ui=await shoppingUI(f);await ui.tap('shopping-list');await ui.tap('shopping-list-select-'+first.id);await ui.tap('shopping-list');
  await ui.run(()=>ui.hosts.get('shopping-list-name').onChangeText('Renombrada'));await ui.tap('shopping-list-rename');assert.equal(f.disk.rows.find(r=>r.id===first.id).note.title,'Renombrada');await ui.tap('shopping-list-share');assert.ok(ui.calls.some(c=>c[0]==='share'&&c[1].message.includes('Renombrada')));
  await ui.tap('shopping-list-delete');const alert=ui.alerts.at(-1);assert.equal(alert.title,'Eliminar lista');assert.ok(!f.disk.rows.find(r=>r.id===first.id).deleted);await ui.run(()=>alert.buttons.find(b=>b.text==='ELIMINAR').onPress());await ui.idle();assert.equal(f.disk.rows.find(r=>r.id===first.id).deleted,true);assert.ok(f.disk.rows.some(r=>r.id===second.id&&!r.deleted));assert.equal(f.disk.rows.find(r=>r.id===first.id).note.shopping.items.length,1);
 }finally{await ui?.close();f.disk.close();}
});
