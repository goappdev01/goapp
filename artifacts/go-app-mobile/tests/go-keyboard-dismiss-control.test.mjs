import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url),h=require('./helpers/react-lifecycle.cjs');
const {React,createRoot,document:dom,evaluate,rn}=h;
async function fixture({visible=true,enabled=true,dismiss=async()=>true}={}){
 const records=new Map(),calls={dismiss:0,enabled:[]};let options={screenKey:'space-test',enabled};
 const keyboard={visible,dismissing:false,dismiss:async()=>{calls.dismiss++;return dismiss();},isActive:()=>visible};
 const native=name=>props=>{const key=React.useId();records.set(key,props);return React.createElement('div',{'data-record':key},typeof props.children==='function'?props.children({pressed:false}):props.children);};
 const natives=Object.fromEntries(['View','Text','Pressable','ActivityIndicator'].map(name=>[name,native(name)]));
 const {runGoPressAction}=evaluate('components/ui/goPressAction.ts');
 const {GoPressable}=evaluate('components/ui/GoPressable.tsx',{'react-native':{...rn,...natives,Alert:{alert(){throw Error('Unexpected generic alert');}}},'./goPressAction':{runGoPressAction}});
 const {GoKeyboardDismissControl}=evaluate('components/ui/GoKeyboardDismissControl.tsx',{
  'react-native':{...rn,...natives},'@/hooks/useGoNoteKeyboard':{useGoNoteKeyboard:value=>{calls.enabled.push(value);return keyboard;}},
  './GoPressable':{GoPressable},'./GoNavigationFloating':{GoNavigationFloating:props=>React.createElement(natives.View,props,props.children)},
 });
 const container=dom.createElement('div'),root=createRoot(container),nodes=n=>[n,...n.childNodes.flatMap(nodes)];
 const settle=fn=>React.act(async()=>{await fn?.();for(let i=0;i<15;i++)await Promise.resolve();});
 const render=()=>root.render(React.createElement(GoKeyboardDismissControl,options));
 const props=()=>nodes(container).map(n=>records.get(n.attributes?.['data-record'])).filter(Boolean);
 const get=id=>{const found=props().find(p=>p.testID===id);assert.ok(found,'Missing '+id);return found;};
 await settle(render);
 return{calls,keyboard,container,get,props,settle,rerender:patch=>settle(()=>{options={...options,...patch};render();}),close:()=>settle(()=>root.unmount())};
}

test('keyboard action is absent when hidden or disabled; enabled flag uses the existing keyboard hook',async()=>{
 for(const options of [{visible:false},{enabled:false}]){const f=await fixture(options);try{assert.equal(f.container.textContent,'');assert.equal(f.calls.dismiss,0);assert.equal(f.calls.enabled[0],options.enabled??true);}finally{await f.close();}}
});
test('control keeps a separate responsive lateral host above the existing back/close pair',async()=>{
 const f=await fixture();try{const host=f.get('go-keyboard-dismiss-host-space-test');assert.equal(host.initialBottom,160);assert.equal(host.width,180);assert.equal(host.height,44);
  assert.equal(host.keyboardResponsive,true);assert.equal(host.lockToHandedSide,true);assert.equal(host.buttonKey,'keyboard-dismiss');assert.equal(host.initialTop,undefined);
  assert.match(f.container.textContent,/Listo · ocultar teclado/);assert.equal(f.get('go-keyboard-dismiss-space-test').accessibilityLabel,'Listo, ocultar teclado');
 }finally{await f.close();}
});
test('pending dismissal gives immediate activity and blocks duplicate presses without closing the screen',async()=>{
 let resolve;const f=await fixture({dismiss:()=>new Promise(yes=>{resolve=yes;})});try{
  const button=f.get('go-keyboard-dismiss-space-test');await f.settle(()=>{button.onPress();button.onPress();});assert.equal(f.calls.dismiss,1);
  assert.equal(f.get('go-keyboard-dismiss-space-test').accessibilityState.busy,true);assert.equal(f.get('go-keyboard-dismiss-space-test').disabled,true);
  await f.settle(()=>resolve(true));assert.equal(f.get('go-keyboard-dismiss-space-test').disabled,false);assert.doesNotMatch(f.container.textContent,/No se pudo/);
  assert.equal(f.props().some(p=>p.testID==='go-keyboard-dismiss-host-space-test'),true,'only the keyboard hook determines when to hide the control');
  f.keyboard.visible=false;await f.rerender({});assert.equal(f.container.textContent,'');
 }finally{await f.close();}
});
test('failed native dismissal reports a functional retry and does not expose private error details',async()=>{
 let attempt=0;const f=await fixture({dismiss:async()=>{if(attempt++===0)return false;throw Error('private-native-trace');}});try{
  await f.settle(()=>f.get('go-keyboard-dismiss-space-test').onPress());assert.match(f.container.textContent,/Vuelve a pulsar Listo/);assert.equal(f.get('go-keyboard-dismiss-space-test').disabled,false);
  await f.settle(()=>f.get('go-keyboard-dismiss-space-test').onPress());assert.equal(f.calls.dismiss,2);assert.match(f.container.textContent,/Vuelve a pulsar Listo/);assert.doesNotMatch(f.container.textContent,/private-native-trace/);
  await f.rerender({enabled:false});assert.equal(f.container.textContent,'');
 }finally{await f.close();}
});
