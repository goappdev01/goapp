import test from 'node:test';
import assert from 'node:assert/strict';
import {shoppingFixture,shoppingUI} from './helpers/shopping-fixture.mjs';

test('floating avoidance measures content and actions, leaving the shared auxiliary navigation space available',async()=>{
 const f=await shoppingFixture();let ui;try{
  await f.open();ui=await shoppingUI(f,{startList:false});
  ui.geometry.set('shopping-layout-frame',[0,20,390,824]);
  ui.geometry.set('shopping-shortcut-row',[12,580,222,64]);
  ui.geometry.set('shopping-primary-actions',[12,652,366,68]);
  ui.geometry.set('shopping-seven-orbits',[12,200,366,366]);ui.geometry.set('shopping-orbit-home',[248,436,90,90]);ui.geometry.set('shopping-add-screen',[0,180,390,400]);
  ui.geometry.set('shopping-list-viewport',[0,0,0,0]);
  await ui.run(()=>ui.hosts.get('shopping-primary-actions').onLayout({nativeEvent:{layout:{height:68}}}));
  const rects=JSON.parse(JSON.stringify(ui.hosts.get('shopping-navigation-frame').avoidRects));
  assert.equal(rects.length,8);const circles=rects.slice(0,6);
  assert.deepEqual(circles.map(({y,height})=>({y,height})),[324,339,354,369,384,399].map(y=>({y,height:15})));
  assert.equal(Math.min(...circles.map(rect=>rect.x)),248);assert.equal(Math.max(...circles.map(rect=>rect.x+rect.width)),338);
  assert.ok(circles[0].x>248&&circles[0].width<90,'transparent circle corners remain available');
  assert.ok(circles.some(rect=>rect.width===90),'the full diameter remains protected');
  assert.ok(circles.every(rect=>rect.y+rect.height<=414));assert.deepEqual(rects.slice(6),[{x:12,y:468,width:222,height:64},{x:12,y:540,width:302,height:68}],'lower actions are protected while their lateral rail remains free');
  await ui.run(()=>ui.hosts.get('shopping-thumb-controls').onLayout({nativeEvent:{layout:{height:124}}}));
  assert.equal(ui.hosts.get('shopping-navigation-frame').initialBottom,8);
  assert.equal(ui.hosts.get('shopping-navigation-frame').handedness,'right');
  await ui.render({handedness:'left'});assert.equal(ui.hosts.get('shopping-navigation-frame').handedness,'left');
 }finally{await ui?.close();f.disk.close();}
});

for(const handedness of ['left','right'])for(const width of [320,390,844]){
 test(`shopping footer ${handedness} ${width}: thumb-side order, text-sized buttons and shared auxiliary navigation`,async()=>{
  const f=await shoppingFixture();let ui;try{
   await f.open();ui=await shoppingUI(f,{startList:false,handedness,width,height:width===844?390:844,fontScale:width===320?1.8:1});
   const footer=ui.hosts.get('shopping-thumb-controls'),actions=ui.hosts.get('shopping-primary-actions');
   assert.equal(actions.style[1].flexDirection,'row');
   assert.equal(Object.assign({},...actions.style.filter(Boolean)).flexWrap,'nowrap');
   assert.equal(footer.style[0].paddingHorizontal,12);assert.equal(footer.style[0].paddingBottom,4);
   assert.equal(ui.hosts.has('shopping-navigation-space'),false);
   assert.equal(ui.hosts.get('shopping-shortcut-row').style[0].flexWrap,'wrap');
   for(const id of ['shopping-manage-lists','shopping-list']){
    const style=Object.assign({},...ui.hosts.get(id).style.filter(Boolean));assert.equal(style.flex,1);assert.equal(style.flexShrink,1);
    assert.ok(style.paddingHorizontal>=8);assert.ok(style.minHeight>=44);
   }
   assert.ok(ui.hosts.has('shopping-back'));assert.ok(ui.hosts.has('shopping-close'));
   await ui.tap('shopping-list');await ui.tap('shopping-add');await ui.tap('shopping-orbit-home');await ui.tap('shopping-new-product');
   await ui.input('name','Producto de prueba');await ui.input('quantity','2');await ui.tap('shopping-save');
   assert.equal(f.doc().items[0].quantity,2);
   await ui.render({handedness:handedness==='left'?'right':'left'});
   assert.equal(ui.hosts.get('shopping-primary-actions').style[1].flexDirection,handedness==='left'?'row':'row-reverse');
  }finally{await ui?.close();f.disk.close();}
 });
}
