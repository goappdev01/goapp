import test from 'node:test';import assert from 'node:assert/strict';
import lifecycle from './helpers/react-lifecycle.cjs';
const {React,createRoot,document,evaluate}=lifecycle,registry=new Map();
const Host=props=>{React.useLayoutEffect(()=>{if(props.testID)registry.set(props.testID,props);});return React.createElement('div',{},props.children);};
const {SpaceTrashRow}=evaluate('components/espacios/SpaceTrashRow.tsx',{'react-native':{View:Host,Text:Host},
 '@/components/ui/SwipeableRow':{SwipeableRow:Host},'@/components/ui/GoPressable':{GoPressable:Host},'@expo/vector-icons':{Feather:()=>null}});
test('swiping only reveals Delete; trash icon and revealed action return the same guarded promise',async()=>{
 let calls=0;const promise=Promise.resolve();const root=createRoot(document.createElement('div'));
 await React.act(async()=>root.render(React.createElement(SpaceTrashRow,{testID:'row',name:'Fixture',onRemove:()=>{calls++;return promise;}},'Only fixture')));
 assert.ok(registry.has('row-trash'));assert.equal(registry.has('row-confirm-action'),false);
 await React.act(async()=>registry.get('row').onSwipeLeft());assert.equal(calls,0);
 assert.equal(registry.get('row-confirm-action').onPress(),promise);assert.equal(calls,1);
 assert.equal(registry.get('row-trash').onPress(),promise);assert.equal(calls,2);
 await React.act(async()=>registry.get('row').onSwipeRight());assert.equal(calls,2);
 await React.act(async()=>root.render(React.createElement(SpaceTrashRow,{testID:'row',hand:'left',name:'Fixture',onRemove:()=>promise},'Only fixture')));
 assert.equal(registry.get('row-body').style.flexDirection,'row-reverse','the trash icon follows the configured hand');
  await React.act(async()=>root.render(React.createElement(SpaceTrashRow,{testID:'row',solidDelete:true,name:'Version',onRemove:()=>promise},'Retained geometry')));
  await React.act(async()=>registry.get('row').onSwipeLeft());
  assert.equal(registry.get('row-confirm-action').style.backgroundColor,'#a32932','version action is a red button');
 await React.act(async()=>root.unmount());
});
