import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),h=require('./helpers/react-lifecycle.cjs'),{React}=h;
const data=require('./helpers/landing-qr-fixture.cjs').load('data/socialLinks.ts');
const settle=async fn=>React.act(async()=>{await fn?.();for(let i=0;i<8;i++)await Promise.resolve();});
async function fixture({width=390,fontScale=1,handedness='right',lang='es',fail=false}={}){
 const hosts=new Map(),icons=[],calls=[],rows=[],native=(name)=>({children,...props})=>{if(props.testID)hosts.set(props.testID,props);if(name==='View'&&props.style?.flexDirection==='row')rows.push(props);return React.createElement('div',null,children);};
 const rn={...h.rn,View:native('View'),Text:native('Text'),Pressable:native('Pressable'),Linking:{openURL:async()=>assert.fail('injected port only')},useWindowDimensions:()=>({width,fontScale})};
 const Component=h.evaluate('components/landing/LandingSocialPanel.tsx',{'react-native':rn,'@/components/ui/GoPressable':{GoPressable:rn.Pressable},'@expo/vector-icons':{FontAwesome6:props=>{icons.push(props);return null;}},'@/data/socialLinks':{...data,openGoSocial:async id=>{calls.push(id);if(fail)throw Error('Unreachable');}},'@/lib/goDeviceTools':{openNativeGoApplication:async()=>false}}).LandingSocialPanel;
 const container=h.document.createElement('div'),root=h.createRoot(container);await settle(()=>root.render(React.createElement(Component,{handedness,lang})));
 return{hosts,icons,calls,rows,container,close:()=>settle(()=>root.unmount()),tap:id=>settle(()=>hosts.get('social-'+id).onPress())};
}
test('bottom social panel mounts all eight recognizable brands with no automatic launches; one press one destination',async()=>{
 const f=await fixture();try{assert.equal(f.calls.length,0);assert.equal(f.hosts.size,9);assert.equal(f.icons.length,8);
 for(const n of data.GO_SOCIAL_NETWORKS){assert.match(f.container.textContent,new RegExp(n.label));const p=f.hosts.get('social-'+n.id);assert.equal(p.accessibilityRole,'button');assert.equal(p.accessibilityLabel,'Abrir '+n.label);assert.ok(p.style.minHeight>=44);await f.tap(n.id);}
 assert.deepEqual(f.calls,data.GO_SOCIAL_NETWORKS.map(n=>n.id));for(const p of f.icons)assert.equal(p.brand,true);
 }finally{await f.close();}
});
test('small screens and larger text adapt without shrinking hit targets; both hands retain bottom alignment',async()=>{
 for(const width of [320,390,768])for(const fontScale of [1,1.5])for(const handedness of ['left','right']){const f=await fixture({width,fontScale,handedness});try{const p=f.hosts.get('landing-social-panel');assert.equal(p.style.alignSelf,handedness==='left'?'flex-start':'flex-end');assert.equal(f.calls.length,0);assert.equal(f.rows.length,width<350||fontScale>1.3?4:2);for(const n of data.GO_SOCIAL_NETWORKS)assert.ok(f.hosts.get('social-'+n.id).style.minHeight>=80);}finally{await f.close();}}
});
test('opening failure stays contextual and retryable; English accessibility names use the same destinations',async()=>{
 const f=await fixture({fail:true,lang:'en'});try{await f.tap('instagram');assert.match(f.container.textContent,/Could not open Instagram/);assert.equal(f.hosts.get('social-instagram').accessibilityLabel,'Open Instagram');await f.tap('instagram');assert.deepEqual(f.calls,['instagram','instagram']);}finally{await f.close();}
});
