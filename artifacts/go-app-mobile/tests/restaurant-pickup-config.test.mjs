import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
import * as contract from '../../../lib/api-zod/src/pickup.ts';
import {fixture,business,merchant} from '../../api-server/tests/helpers/pickup-fixture.mjs';
const require=createRequire(path.join(process.cwd(),'package.json'));
const {React,createRoot,document,evaluate}=require('./tests/helpers/react-lifecycle.cjs');
async function panel({available=true,mode='all'}={}){
 const b=business();b.config.categories=['restaurante'];b.config.enabled=false;const engine=fixture({initialBusiness:b}),calls={save:0,read:0};
 const host=name=>props=>React.createElement('div',{ref:n=>{if(n)n.props=props;}},typeof props.children==='function'?props.children({pressed:false}):props.children);
 const native={View:host('View'),Text:host('Text'),TextInput:host('Input'),Pressable:host('Pressable'),ActivityIndicator:host('Spinner'),StyleSheet:{create:x=>x}};
 const client={capabilities:async()=>({version:1,available,reason:available?'':'Recogida pendiente de habilitación.'}),read:async()=>{calls.read++;return engine.service.read(merchant);},config:async(value,key)=>{calls.save++;return engine.service.execute(merchant,{type:'config',requestId:key,expectedRevision:value.revision,config:value});}};
 let refresh;
 const {PickupBusinessPanel}=evaluate('components/empresa/PickupBusinessPanel.tsx',{'react-native':native,'@workspace/api-zod':contract,
  '@/hooks/useSupportRefresh':{useSupportRefresh:(enabled,reload,invalidate)=>{refresh={enabled,reload,invalidate};}},
  '@/components/ui/GoPressable':evaluate('components/ui/GoPressable.tsx',{'react-native':native,'./goPressAction':evaluate('components/ui/goPressAction.ts')}),
  '@/lib/authSession':{readAuthSession:async()=>({user:{id:merchant.userId}})},'@/data/pickup':{pickupClient:()=>client,newPickupId:()=>Math.random().toString(36).slice(2),pickupErrorMessage:(error,fallback)=>error?.message??fallback},
  '@/components/booking/PickupOrderCard':{PickupOrderCard:()=>null}});
 const container=document.createElement('div'),root=createRoot(container),settle=fn=>React.act(async()=>{await fn?.();for(let i=0;i<8;i++)await new Promise(resolve=>setImmediate(resolve));});
 await settle(()=>root.render(React.createElement(PickupBusinessPanel,{businessId:b.id,color:'#e87518',activity:'restaurant',mode})));
 const all=()=>{const out=[];const walk=n=>{if(n.props)out.push(n);for(const child of n.childNodes??[])walk(child);};walk(container);return out;};
 const find=id=>{const n=all().find(n=>n.props.testID===id);assert.ok(n,'Missing '+id);return n;};
 return {engine,calls,container,all,find,refresh:()=>settle(()=>refresh.reload()),invalidate:()=>settle(()=>refresh.invalidate()),click:id=>settle(()=>find(id).props.onPress()),close:()=>settle(()=>root.unmount())};
}
test('restaurant configuration reuses shared preparation/slot controls and saves the same business without food categories',async()=>{
 const f=await panel();try{assert.match(f.container.textContent,/Pedidos para recoger/);assert.doesNotMatch(f.container.textContent,/Pescaderías|Carnicerías/);
  await f.click('pickup-config-enabled');await f.click('pickup-config-save');assert.equal(f.calls.save,1);
  assert.equal(f.engine.state.business.config.enabled,true);assert.equal(f.engine.state.business.config.revision,2);assert.equal(f.engine.state.business.id,'synthetic-shop');assert.deepEqual(f.engine.state.business.config.categories,['restaurante']);assert.equal(f.engine.state.orders.length,0);
 }finally{await f.close();}
});
test('merchant reception uses the same business panel with no configuration writes; identity invalidation clears data',async()=>{
 const f=await panel({mode:'orders'});try{
  assert.match(f.container.textContent,/Todavía no hay pedidos/);
  assert.equal(f.all().filter(n=>n.props.testID==='pickup-config-save').length,0);
  await f.refresh();assert.equal(f.calls.read,2);assert.equal(f.calls.save,0);
  await f.invalidate();assert.doesNotMatch(f.container.textContent,/Todavía no hay pedidos/);
 }finally{await f.close();}
});
test('missing common persistence never creates an empty configuration or claims it was saved',async()=>{
 const f=await panel({available:false});try{assert.match(f.container.textContent,/pendiente/);assert.equal(f.calls.read,0);assert.equal(f.calls.save,0);assert.equal(f.all().filter(n=>n.props.testID==='pickup-config-save').length,0);assert.doesNotMatch(f.container.textContent,/configuración.*guardada/i);}finally{await f.close();}
});
