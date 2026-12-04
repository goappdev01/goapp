import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {visual} from '../../../lib/api-zod/tests/helpers/go-visual-loader.mjs';
const require=createRequire(import.meta.url);
const {React,createRoot,document:dom,evaluate,rn}=require('./helpers/react-lifecycle.cjs');
const scope={kind:'business',businessId:'11111111-1111-4111-8111-111111111111'};
const items=['red','blue'].map(id=>({id,kind:'service',name:id,price:null,currency:'EUR',duration:30,active:true,private:true,photos:[],description:''}));
const catalog={version:1,revision:1,scope,groups:[{id:'cg',name:'Colors',order:0,archived:false}],subgroups:[{id:'cs',name:'Colors',groupId:'cg',order:0,archived:false}],
 memberships:items.map((i,order)=>({id:i.id,itemId:i.id,subgroupId:'cs',order,archived:false}))};
const doc={version:1,id:'canvas',revision:1,catalogRevision:1,scope,state:'draft',surface:{kind:'illustration',aspectRatio:1,name:'Explicit fixture'},
 groups:[{id:'color',name:'Color',offerMembershipIds:['red','blue'],childGroupIds:[],min:0,max:1}],rules:[],
 zones:['one','two'].map((id,i)=>({id,name:id,box:{x:i*.5,y:0,width:.4,height:.4},shape:'rectangle',groupIds:['color'],compatibilityKey:'nail'}))};
const initial=()=>({documentId:'canvas',revision:1,zones:[]});
async function fixture({change=async n=>n,mode='client',confirm=async()=>true,edit=async n=>n,published=false,createId,extraGroups=0}={}){
 const records=new Map(),calls={changes:[],documents:[],reviews:[],confirmations:[]};let currentDoc=structuredClone(doc),value=initial(),nextId=0;
 if(published)currentDoc.state='published';
 currentDoc.groups.push(...Array.from({length:extraGroups},(_,i)=>({id:'extra-'+i,name:'Group '+i,offerMembershipIds:['red'],childGroupIds:[],min:0,max:1})));
 const native=name=>props=>{const key=React.useId();records.set(key,props);return React.createElement('div',{'data-native':name,'data-record':key},typeof props.children==='function'?props.children({pressed:false}):props.children);};
 const natives=Object.fromEntries(['View','Text','TextInput','Image','ScrollView','Pressable','ActivityIndicator'].map(n=>[n,native(n)]));
 const {runGoPressAction}=evaluate('components/ui/goPressAction.ts');
 const {GoPressable}=evaluate('components/ui/GoPressable.tsx',{'react-native':{...rn,...natives,Alert:{alert(){throw Error('Unexpected generic alert');}}},'./goPressAction':{runGoPressAction}});
 const FlatList=props=>React.createElement(natives.View,{...props},props.data.map((item,index)=>React.createElement(React.Fragment,{key:props.keyExtractor(item)},props.renderItem({item,index}))));
 const {GoVisualCanvas}=evaluate('components/catalog/GoVisualCanvas.tsx',{'react-native':{...rn,...natives,FlatList,PanResponder:{create:pan=>({panHandlers:pan})}},
  'react-native-svg':{__esModule:true,default:natives.View,Ellipse:natives.View,Rect:natives.View,Polygon:natives.View},'@/components/ui/GoPressable':{GoPressable},
  '@/contexts/LanguageContext':{useLanguage:()=>({lang:'es'})},'@workspace/api-zod':visual});
 const container=dom.createElement('div'),root=createRoot(container);
 const render=()=>root.render(React.createElement(GoVisualCanvas,{document:currentDoc,catalog,items,selection:value,height:300,mode,
  onSelectionChange:async next=>{calls.changes.push(next);const ack=await change(next);value=ack;render();return ack;},
  onDocumentChange:async next=>{calls.documents.push(next);currentDoc=await edit(next);render();},onReview:async intent=>{calls.reviews.push(intent);},
  createZoneId:createId??(()=>`added-${++nextId}`),confirmRemoveZones:async ids=>{calls.confirmations.push(ids);return confirm(ids);}}));
 const settle=fn=>React.act(async()=>{await fn?.();for(let i=0;i<12;i++)await Promise.resolve();});
 const nodes=n=>[n,...n.childNodes.flatMap(nodes)];
 const props=()=>nodes(container).map(n=>records.get(n.attributes?.['data-record'])).filter(Boolean);
 const get=id=>{const p=props().find(p=>p.testID===id);assert.ok(p,'Missing '+id);return p;};
 await settle(render);await settle(()=>get('go-visual-surface').onLayout({nativeEvent:{layout:{width:300}}}));
 return{calls,get,settle,container,props,value:()=>JSON.parse(JSON.stringify(value)),document:()=>JSON.parse(JSON.stringify(currentDoc)),async press(id){await settle(()=>get(id).onPress({nativeEvent:{}}));},async close(){await settle(()=>root.unmount());}};
}

test('real shared canvas selects an offer, replaces a single-choice group and emits a quote intent without a price',async()=>{
 const f=await fixture();try{await f.press('visual-target-one');await f.press('visual-offer-red');
 assert.deepEqual(f.value().zones[0].offerMembershipIds,['red']);await f.press('visual-offer-blue');assert.deepEqual(f.value().zones[0].offerMembershipIds,['blue']);
 await f.press('visual-review');assert.equal(f.calls.reviews.length,1);assert.equal(f.calls.reviews[0].requiresCanonicalQuote,true);assert.equal('totalPrice' in f.calls.reviews[0],false);
 }finally{await f.close();}
});
test('one in-flight action locks duplicates and shows activity on the pressed common button',async()=>{
 let release;const done=new Promise(r=>release=r);const f=await fixture({change:async n=>{await done;return n;}});
 try{await f.press('visual-target-one');await f.settle(()=>{const p=f.get('visual-offer-red');p.onPress({nativeEvent:{}});p.onPress({nativeEvent:{}});});
 assert.equal(f.calls.changes.length,1);assert.equal(f.get('visual-offer-red').accessibilityState.busy,true);assert.equal(f.get('visual-target-two').disabled,true);
 await f.settle(()=>release());assert.equal(f.get('visual-offer-red').accessibilityState.busy,false);assert.equal(f.get('visual-target-two').disabled,false);
 }finally{release();await f.close();}
});
test('failed edits retain choices, expose a contextual error and safely retry',async()=>{
 let fail=true;const f=await fixture({change:async n=>{if(fail)throw Error('fixture failure');return n;}});
 try{await f.press('visual-target-one');await f.press('visual-offer-red');assert.deepEqual(f.value(),initial());assert.ok(f.get('visual-action-error'));
 fail=false;await f.press('visual-offer-red');assert.deepEqual(f.value().zones[0].offerMembershipIds,['red']);
 }finally{await f.close();}
});
test('multiple selection clones the first target and undo restores the exact earlier draft',async()=>{
 const f=await fixture();try{await f.press('visual-target-one');await f.press('visual-offer-red');const before=f.value();
 await f.press('visual-multiple');await f.press('visual-target-one');await f.press('visual-target-two');await f.press('visual-clone');
 assert.deepEqual(f.value().zones.find(z=>z.zoneId==='two').offerMembershipIds,['red']);await f.press('visual-undo');assert.deepEqual(f.value(),before);
 }finally{await f.close();}
});
test('editor drag commits on release only, clamps to image bounds and cancels multitouch',async()=>{
 const f=await fixture({mode:'editor'});try{await f.press('visual-target-one');let surface=f.get('go-visual-surface');
 assert.equal(surface.onMoveShouldSetPanResponder({nativeEvent:{touches:[{}]}},{dx:30,dy:0}),true);
 await f.settle(()=>surface.onPanResponderGrant());await f.settle(()=>surface.onPanResponderMove({nativeEvent:{touches:[{}]}},{dx:60,dy:30}));assert.equal(f.calls.documents.length,0);
 await f.settle(()=>surface.onPanResponderRelease());assert.equal(f.calls.documents.length,1);assert.equal(f.calls.documents[0].zones[0].box.x,.2);assert.equal(f.calls.documents[0].zones[0].box.y,.1);
 surface=f.get('go-visual-surface');await f.settle(()=>surface.onPanResponderGrant());await f.settle(()=>surface.onPanResponderMove({nativeEvent:{touches:[{},{}]}},{dx:40,dy:20}));
 await f.settle(()=>surface.onPanResponderRelease());assert.equal(f.calls.documents.length,1);
 }finally{await f.close();}
});
test('client viewing does not capture drag gestures belonging to the parent scroll',async()=>{
 const f=await fixture();try{await f.press('visual-target-one');assert.equal(f.get('go-visual-surface').onMoveShouldSetPanResponder({nativeEvent:{touches:[{}]}},{dx:0,dy:80}),false);
 }finally{await f.close();}
});

test('editor adds, names, resizes and duplicates zones without copying canonical products',async()=>{
 const f=await fixture({mode:'editor'});try{await f.press('visual-add-zone');assert.equal(f.document().zones.length,3);
 await f.press('visual-target-added-1');await f.settle(()=>f.get('visual-zone-name').onChangeText('Left hand detail'));
 await f.press('visual-rename-zone');assert.equal(f.document().zones[2].name,'Left hand detail');
 await f.press('visual-size-width-plus');assert.ok(Math.abs(f.document().zones[2].box.width-.275)<1e-10);
 await f.press('visual-duplicate-zone');assert.equal(f.document().zones.length,4);assert.equal(catalog.memberships.length,2);
 assert.deepEqual(f.document().zones[3].groupIds,[]);assert.equal(f.document().zones[3].name,'Left hand detail');
 }finally{await f.close();}
});

test('zone removal needs host confirmation and cannot erase choices silently',async()=>{
 let confirmed=false;const f=await fixture({mode:'editor',confirm:async()=>confirmed});
 try{await f.press('visual-target-one');await f.press('visual-remove-zones');assert.equal(f.document().zones.length,2);assert.equal(f.calls.documents.length,0);
 await f.press('visual-offer-red');assert.equal(f.get('visual-remove-zones').disabled,true);
 await f.press('visual-remove-zones');assert.equal(f.calls.confirmations.length,1);assert.deepEqual(f.value().zones[0].offerMembershipIds,['red']);
 await f.press('visual-offer-red');confirmed=true;await f.press('visual-remove-zones');assert.equal(f.document().zones.length,1);assert.deepEqual(f.value().zones,[]);
 assert.equal(f.document().groups.length,1);assert.equal(catalog.memberships.length,2);
 }finally{await f.close();}
});

test('failed geometry edits retain the original document and retry; published documents remain immutable',async()=>{
 let failed=true;const f=await fixture({mode:'editor',edit:async next=>{if(failed)throw Error('fixture write failure');return next;}});
 try{await f.press('visual-target-one');await f.press('visual-size-height-plus');assert.equal(f.document().zones[0].box.height,.4);assert.ok(f.get('visual-action-error'));
 failed=false;await f.press('visual-size-height-plus');assert.ok(Math.abs(f.document().zones[0].box.height-.44)<1e-10);
 }finally{await f.close();}
 const published=await fixture({mode:'editor',published:true});try{await published.press('visual-target-one');assert.equal(published.props().some(p=>p.testID==='visual-editor-tools'),false);
 assert.equal(published.get('go-visual-surface').onMoveShouldSetPanResponder({nativeEvent:{touches:[{}]}},{dx:50,dy:0}),false);
 }finally{await published.close();}
});

test('a host ID failure reports a contextual error without creating a partial zone',async()=>{
 const f=await fixture({mode:'editor',createId:()=>{throw Error('fixture ID source unavailable');}});
 try{await f.press('visual-add-zone');assert.equal(f.document().zones.length,2);assert.equal(f.calls.documents.length,0);assert.ok(f.get('visual-action-error'));}
 finally{await f.close();}
});

test('new zones link existing groups through search, reuse their offers and protect selected choices',async()=>{
 const f=await fixture({mode:'editor',extraGroups:500});
 try{await f.press('visual-add-zone');await f.press('visual-target-added-1');await f.press('visual-groups-toggle');
 assert.equal(f.get('visual-groups-list').data.length,501);assert.equal(f.get('visual-groups-list').horizontal,true);
 await f.settle(()=>f.get('visual-groups-search').onChangeText('group 499'));assert.equal(f.get('visual-groups-list').data.length,1);
 await f.press('visual-group-extra-499');assert.deepEqual(f.document().zones[2].groupIds,['extra-499']);await f.press('visual-offer-red');
 assert.equal(f.get('visual-group-extra-499').disabled,true);await f.press('visual-group-extra-499');assert.deepEqual(f.document().zones[2].groupIds,['extra-499']);
 await f.press('visual-offer-red');await f.press('visual-group-extra-499');assert.deepEqual(f.document().zones[2].groupIds,[]);
 assert.equal(catalog.memberships.length,2);assert.equal(f.document().groups.length,501);
 }finally{await f.close();}
});
