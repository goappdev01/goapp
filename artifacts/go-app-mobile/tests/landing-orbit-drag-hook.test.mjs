import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),n=require('./helpers/unified-note-fixture.cjs'),{React}=n,model=n.load('components/landing/landingOrbitPosition.ts');
const layout={center:{x:200,y:400},footprint:{x:100,y:300,width:200,height:250},bounds:{left:0,right:400,top:20,bottom:780},viewport:{width:400,height:800},surface:{x:0,y:0,width:400,height:800},alignment:'right',preset:'estandar'};
const settle=async cb=>React.act(async()=>{await cb?.();for(let i=0;i<8;i++)await Promise.resolve();});
function memory(){const data=new Map(),writes=[];return{data,writes,getItem:async k=>data.get(k)||null,setItem:async(k,v)=>{writes.push([k,v]);data.set(k,v);}};}
async function mount(storage,overrides={}){
 const errors=[],logs=[],haptics=[],parent={},gestureBuilder=()=>{const g={config:{},handlers:{}};for(const m of ['enabled','activateAfterLongPress','minDistance','maxPointers','blocksExternalGesture'])g[m]=v=>{g.config[m]=v;return g;};for(const m of ['onStart','onUpdate','onEnd','onFinalize'])g[m]=cb=>{g.handlers[m]=cb;return g;};return g;};
 const imports={'@react-native-async-storage/async-storage':storage,'react-native-gesture-handler':{Gesture:{Pan:gestureBuilder}},'react-native-reanimated':{runOnJS:fn=>fn,useSharedValue:value=>React.useRef({value}).current,useAnimatedStyle:cb=>cb},'expo-haptics':{selectionAsync:async()=>haptics.push('selection')},'@/components/landing/landingOrbitPosition':model};
 const useDrag=n.load('hooks/useLandingOrbitDrag.ts',imports,{console:{info:(...args)=>logs.push(args)}}).useLandingOrbitDrag;
 let props={account:'isolated-A',layout,enabled:true,...overrides},api;
 function Shell(){api=useDrag({...props,parentGesture:parent,onError:message=>errors.push(message)});return null;}
 const root=n.createRoot(n.document.createElement('div')),render=async next=>{props={...props,...next};await settle(()=>root.render(React.createElement(Shell)));await settle();};await render({});
 return{get api(){return api;},errors,logs,haptics,parent,render,settle,close:()=>settle(()=>root.unmount()),event:async(name,event={},success=true)=>{const g=api.gesture;await settle(()=>g.handlers[name](event,success));}};
}
test('native recognizer waits 500 ms, one pointer, blocks parent swipe; first move has no jump and duplicate release saves once',async()=>{
 const s=memory(),f=await mount(s);try{assert.ok(f.api.ready);assert.equal(f.api.gesture.config.activateAfterLongPress,500);assert.equal(f.api.gesture.config.minDistance,undefined);assert.equal(f.api.gesture.config.maxPointers,1);assert.equal(f.api.gesture.config.blocksExternalGesture,f.parent);assert.ok(f.api.gesture.config.enabled);
 f.api.startTouch();assert.equal(f.api.blocksTap(),false);await f.event('onStart',{translationX:4,translationY:6});assert.equal(f.api.dragging,true);assert.equal(f.api.blocksTap(),true);assert.equal(f.haptics.length,1);
 await f.event('onUpdate',{translationX:4,translationY:6});assert.deepEqual(n.plain(f.api.style()),{transform:[{translateX:0},{translateY:0}]});await f.event('onUpdate',{translationX:-26,translationY:-64});assert.deepEqual(n.plain(f.api.panelStyle()),{transform:[{translateY:-70}]});assert.deepEqual(n.plain(f.api.style()),{transform:[{translateX:-30},{translateY:-70}]});assert.deepEqual(n.plain(f.api.helpStyle()),n.plain(f.api.style()));
 await f.event('onEnd');await f.event('onEnd');await f.event('onFinalize');assert.equal(s.writes.length,1);const record=JSON.parse(s.writes[0][1]);assert.deepEqual(record.center,{x:170,y:330});assert.equal(f.api.dragging,false);assert.equal(f.api.blocksTap(),true);f.api.startTouch();assert.equal(f.api.blocksTap(),false);assert.equal(f.logs.length,1);assert.ok(!JSON.stringify(f.logs).includes('isolated-A'));
 }finally{await f.close();}
});
test('real file-backed preference survives unmount and a new app instance with exact last position',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'go-orbit-hook-')),file=path.join(dir,'position.json'),storage={getItem:async()=>fs.existsSync(file)?fs.readFileSync(file,'utf8'):null,setItem:async(_k,v)=>fs.writeFileSync(file,v)};let first,second;
 try{first=await mount(storage);await first.event('onStart',{translationX:0,translationY:0});await first.event('onUpdate',{translationX:-55,translationY:-100});await first.event('onEnd');await first.close();first=null;
 second=await mount(storage);assert.deepEqual(n.plain(second.api.style()),{transform:[{translateX:-55},{translateY:-100}]});assert.deepEqual(n.plain(second.api.position),{x:-55,y:-100});assert.deepEqual(n.plain(second.api.panelStyle()),{transform:[{translateY:0}]});assert.ok(second.api.ready);
 }finally{if(first)await first.close();if(second)await second.close();fs.rmSync(dir,{recursive:true,force:true});}
});
test('cancelled gesture rolls back and never saves; disabled modules do not consume their existing GO interactions',async()=>{
 const s=memory(),f=await mount(s);try{await f.event('onStart',{translationX:0,translationY:0});await f.event('onUpdate',{translationX:-35,translationY:-55});await f.event('onEnd',{},false);assert.equal(s.writes.length,0);await f.event('onFinalize',{},false);assert.equal(s.writes.length,0);assert.deepEqual(n.plain(f.api.style()),{transform:[{translateX:0},{translateY:0}]});await f.render({enabled:false});assert.equal(f.api.gesture.config.enabled,false);assert.equal(f.api.holdToMove,false);
 }finally{await f.close();}
});
test('display clamps on rotation/resize without writing or destroying chosen position; changing back restores it',async()=>{
 const s=memory(),f=await mount(s);try{await f.event('onStart',{translationX:0,translationY:0});await f.event('onUpdate',{translationX:-50,translationY:-80});await f.event('onEnd');const saved=s.writes[0][1];await f.render({layout:{...layout,viewport:{width:320,height:600},surface:{x:0,y:0,width:320,height:600},bounds:{left:0,right:320,top:20,bottom:580}}});assert.equal(s.writes.length,1);await f.render({layout});assert.equal(s.writes.length,1);assert.equal(s.writes[0][1],saved);assert.deepEqual(n.plain(f.api.style()),{transform:[{translateX:-50},{translateY:-80}]});
 }finally{await f.close();}
});
test('account change fences old gestures and a delayed restore cannot overwrite the next account',async()=>{
 const s=memory();let release;const original=s.getItem;s.getItem=async k=>k.includes('isolated-A')?new Promise(r=>release=r):original(k);const f=await mount(s);try{assert.equal(f.api.ready,false);assert.equal(f.api.holdToMove,true);await f.render({account:'isolated-B'});assert.equal(f.api.ready,true);release(JSON.stringify(model.recordLandingOrbitPosition(layout,{x:-90,y:-100})));await f.settle();assert.deepEqual(n.plain(f.api.style()),{transform:[{translateX:0},{translateY:0}]});const old=f.api.gesture;await f.event('onStart',{translationX:0,translationY:0});await f.render({account:'isolated-C'});await f.settle(()=>old.handlers.onEnd({}));assert.equal(s.writes.length,0);
 }finally{await f.close();}
});
test('save failure is reported without a false success, remains movable and accepts an explicit retry',async()=>{
 const s=memory(),write=s.setItem;let fail=true;s.setItem=async(...args)=>{if(fail)throw Error('Disk unavailable');return write(...args);};const f=await mount(s);try{await f.event('onStart',{translationX:0,translationY:0});await f.event('onUpdate',{translationX:-20,translationY:-40});await f.event('onEnd');await f.settle();assert.equal(f.logs.length,0);assert.match(f.errors[0],/No se pudo guardar/);fail=false;await f.event('onStart',{translationX:0,translationY:0});await f.event('onUpdate',{translationX:-10,translationY:-10});await f.event('onEnd');assert.equal(s.writes.length,1);assert.equal(f.logs.length,1);
 }finally{await f.close();}
});

test('three sizes keep independently chosen positions through switches and independent reopenings',async()=>{
 const s=memory(),positions={compacto:[-10,-30],estandar:[-25,-60],grande:[-45,-100]},f=await mount(s);
 try{for(const [preset,[x,y]]of Object.entries(positions)){await f.render({layout:{...layout,preset}});await f.event('onStart',{translationX:0,translationY:0});await f.event('onUpdate',{translationX:x,translationY:y});await f.event('onEnd');}
 for(const [preset,[x,y]]of Object.entries(positions)){await f.render({layout:{...layout,preset}});assert.deepEqual(n.plain(f.api.style()),{transform:[{translateX:x},{translateY:y}]});}
 assert.equal(s.writes.length,3);assert.equal(new Set(s.writes.map(([key])=>key)).size,3);
 }finally{await f.close();}
 for(const [preset,[x,y]]of Object.entries(positions)){const next=await mount(s,{layout:{...layout,preset}});try{assert.deepEqual(n.plain(next.api.style()),{transform:[{translateX:x},{translateY:y}]});}finally{await next.close();}}
});
test('legacy last position is recovered only for its recorded size, without rewriting or duplicating it',async()=>{
 const s=memory(),oldKey=model.landingOrbitPositionKey('isolated-A','right'),old=JSON.stringify(model.recordLandingOrbitPosition(layout,{x:-35,y:-70}));s.data.set(oldKey,old);const f=await mount(s);
 try{assert.deepEqual(n.plain(f.api.style()),{transform:[{translateX:-35},{translateY:-70}]});assert.equal(s.writes.length,0);await f.render({layout:{...layout,preset:'grande'}});assert.deepEqual(n.plain(f.api.style()),{transform:[{translateX:0},{translateY:0}]});assert.equal(s.writes.length,0);await f.render({layout});assert.deepEqual(n.plain(f.api.style()),{transform:[{translateX:-35},{translateY:-70}]});assert.equal(s.data.get(oldKey),old);
 }finally{await f.close();}
});
test('physical bottom position is saved/recovered precisely without reintroducing the safe inset',async()=>{
 const s=memory(),manual={...layout,bounds:model.landingOrbitManualBounds(layout.bounds,layout.viewport,layout.surface),paintedBottom:layout.footprint.y+layout.footprint.height-3.5},f=await mount(s,{layout:manual});
 try{await f.event('onStart',{translationX:0,translationY:0});await f.event('onUpdate',{translationX:0,translationY:9999});assert.equal(f.api.style().transform[1].translateY+manual.paintedBottom,800);await f.event('onEnd');}finally{await f.close();}
 const next=await mount(s,{layout:manual});try{assert.equal(next.api.style().transform[1].translateY+manual.paintedBottom,800);assert.equal(s.writes.length,1);}finally{await next.close();}
});
