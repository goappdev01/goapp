import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),h=require('./helpers/landing-qr-fixture.cjs');
const {GO_SOCIAL_NETWORKS:networks,openGoSocial}=h.load('data/socialLinks.ts');
const plain=x=>JSON.parse(JSON.stringify(x));
const ids=['instagram','facebook','whatsapp','telegram','linkedin','tiktok','x','youtube'];
const domains=['www.instagram.com','www.facebook.com','web.whatsapp.com','web.telegram.org','www.linkedin.com','www.tiktok.com','x.com','www.youtube.com'];
test('eight official destinations in requested order, no sharing payload or account linkage',()=>{
 assert.deepEqual(plain(networks.map(n=>n.id)),ids);assert.equal(new Set(networks.map(n=>n.url)).size,8);
 networks.forEach((n,i)=>{const u=new URL(n.url);assert.equal(u.protocol,'https:');assert.equal(u.hostname,domains[i]);assert.equal(u.search,'');assert.equal(u.hash,'');assert.equal(u.username,'');assert.match(n.androidPackage,/^\w+(?:\.\w+)+$/);});
 const metadata=require('@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/FontAwesome6Free_meta.json');
 const glyphs=require('@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/FontAwesome6Free.json');
 for(const n of networks){assert.ok(metadata.brands.includes(n.icon),n.icon+' is a real brand icon');assert.ok(glyphs[n.icon]);}
});
test('web opens the selected official website only, without probing installations',async()=>{
 for(const n of networks){const calls=[];await openGoSocial(n.id,{platform:'web',openURL:async url=>calls.push(url),openApplication:async()=>assert.fail('web cannot launch native packages')});assert.deepEqual(calls,[n.url]);}
});
test('Android opens an installed official package; absent or refused native launch falls back safely',async()=>{
 for(const n of networks){const calls=[];await openGoSocial(n.id,{platform:'android',openApplication:async pkg=>{calls.push(pkg);return true;},openURL:async()=>assert.fail('no second launch after success')});assert.deepEqual(calls,[n.androidPackage]);
 for(const failure of [false,'throw']){const opened=[];await openGoSocial(n.id,{platform:'android',openApplication:async()=>{if(failure==='throw')throw Error('Absent');return false;},openURL:async url=>{opened.push(url);if(!url.startsWith('https:'))throw Error('No handler');}});assert.equal(opened.at(-1),n.url);assert.equal(opened.filter(url=>url.startsWith('https:')).length,1);}}
});
test('iOS uses documented WhatsApp/Telegram handlers, otherwise OS universal links; absent handler opens web',async()=>{
 for(const n of networks){for(const nativeAvailable of [true,false]){const calls=[];await openGoSocial(n.id,{platform:'ios',openURL:async url=>{calls.push(url);if(!nativeAvailable&&!url.startsWith('https:'))throw Error('No handler');}});
 assert.deepEqual(calls,n.appUrl?(nativeAvailable?[n.appUrl]:[n.appUrl,n.url]):[n.url]);}}
});
test('unknown targets and final opening failures are reported without retries or hidden fallback',async()=>{
 let calls=0;await assert.rejects(openGoSocial('untrusted',{platform:'ios',openURL:async()=>calls++}),/SOCIAL_UNKNOWN/);assert.equal(calls,0);
 await assert.rejects(openGoSocial('instagram',{platform:'ios',openURL:async()=>{calls++;throw Error('Offline');}}),/Offline/);assert.equal(calls,1);
});
test('optional native launcher never changes permissions; absence/refusal returns false',async()=>{
 const n=require('./helpers/unified-note-fixture.cjs');const load=(os,module)=>n.load('lib/goDeviceTools.ts',{'expo':{requireOptionalNativeModule:()=>module},'react-native':{Platform:{OS:os}}});
 let calls=[];assert.equal(await load('ios',null).openNativeGoApplication('com.instagram.android'),false);
 assert.equal(await load('android',null).openNativeGoApplication('com.instagram.android'),false);
 assert.equal(await load('android',{openApplication:async p=>calls.push(p)}).openNativeGoApplication('com.instagram.android'),true);assert.deepEqual(calls,['com.instagram.android']);
 assert.equal(await load('android',{openApplication:async()=>{throw Error('Absent');}}).openNativeGoApplication('com.instagram.android'),false);
 assert.equal(await load('android',{openApplication:async()=>assert.fail()}).openNativeGoApplication('intent://untrusted'),false);
});
const baseSha='55a4e30e761e47a3acbd90cbc4b04959ae492d6b';
const show=file=>execFileSync('git',['show',baseSha+':artifacts/go-app-mobile/'+file],{encoding:'utf8',maxBuffer:16*1024*1024});
const baselineSource=show('app/index.tsx'),baseModule={exports:{}};
new Function('module','exports','require',show('tests/helpers/landing-qr-fixture.cjs'))(baseModule,baseModule.exports,Object.assign(name=>name==='node:fs'?{...fs,readFileSync:(file,...args)=>file==='app/index.tsx'?baselineSource:fs.readFileSync(file,...args)}:require(name),{resolve:require.resolve}));
const device=(width,height,top=24,bottom=24)=>({width,height,insets:{top,bottom,left:0,right:0}});
const devices=[device(320,568,20,0),device(360,800),device(375,667,20,0),device(390,844,47,34),device(430,932,59,34),device(768,1024),device(1024,768)];
const edge=(a,b)=>Math.hypot(a.x+a.width/2-b.x-b.width/2,a.y+a.height/2-b.y-b.height/2)-(a.width+b.width)/2;
for(const d of devices)test(`actual Landing ${d.width}x${d.height}: social reuses ADMIN slot; other controls unchanged; corner safe`,()=>{
 for(const preset of ['compacto','estandar','grande'])for(const hand of ['right','left'])for(const profile of ['ADMIN','USER','BUSINESS']){
 const f=h.fixture(d,preset,profile,hand),before=baseModule.exports.fixture(d,preset,profile,hand),g=f.compactLandingGeometry;
 for(const key of ['compactLandingGeometry','landingShoppingRect','landingEspaciosRect','supportRect','landingQrPosition','landingNavigationCloseRect','landingDisplayPanels'])assert.deepEqual(plain(f[key]),plain(before[key]),`${profile}/${preset}/${hand}/${key}`);
 assert.ok(f.landingSocialRect,'social is available independently of admin role');assert.equal(f.landingSocialRect.width,f.ctx.fourthLevel.touchSize);
 if(profile==='ADMIN')assert.deepEqual(plain(f.landingSocialRect),plain(before.landingAdminRect),'same old ADMIN orbital slot');
 if(profile!=='ADMIN'){assert.equal(f.landingAdminRect,null);continue;}
 const a=f.landingAdminRect;assert.ok(a,`${preset}/${hand} corner remains reachable`);assert.ok(a.width>=44&&a.width===a.height);
 assert.ok(a.x>=d.insets.left&&a.x+a.width<=d.width/2+.001,'lower-left side');assert.ok(a.y+a.height<=d.height-d.insets.bottom+.001,'safe bottom');
 const globe=f.landingInlineHumanity?f.inlineHumanityRect:f.humanityPlacement?{...f.humanityPlacement,y:f.humanityPlacement.y+f.landingOffsetY}:null;
 if(globe)assert.ok(a.y>=globe.y+globe.height+3.999,'under the globe');
 for(const b of [...g.obstacles.filter(n=>n.key!=='reservations'),g.anchored.help,g.anchored.reservations,f.landingSocialRect,f.landingShoppingRect,f.landingEspaciosRect].filter(Boolean))assert.ok(edge(a,b)>=1.998,`ADMIN/${b.key??'shortcut'} independent`);
 const q={x:f.landingQrPosition.x-f.closeQrHit,y:f.landingQrPosition.y-f.closeQrHit,width:f.closeQrSize+2*f.closeQrHit,height:f.closeQrSize+2*f.closeQrHit};
 for(const b of [q,f.landingNavigationCloseRect]){const dx=a.x+a.width/2-Math.max(b.x,Math.min(a.x+a.width/2,b.x+b.width)),dy=a.y+a.height/2-Math.max(b.y,Math.min(a.y+a.height/2,b.y+b.height));assert.ok(Math.hypot(dx,dy)>=a.width/2+1.998,'no blocked QR/navigation');}
 }
});
test('moving ADMIN preserves effective authorization and the revalidating handler byte-for-byte',()=>{
 const ts=require('typescript'),old=ts.createSourceFile('old.tsx',baselineSource,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),nodes=[];const walk=n=>{nodes.push(n);ts.forEachChild(n,walk);};walk(old);
 for(const key of ['landingAdminAuthorized','handleOpenAdmin','handleSelectOwnerView','goSize','microSz','orbitRadius','orbitBtnSize','INTENTS']){const prior=nodes.find(n=>ts.isVariableDeclaration(n)&&n.name.getText(old)===key);assert.equal(h.decl(key).getText(h.ast).replace(/\s+/g,''),prior.getText(old).replace(/\s+/g,''),key);}
 for(const adminAccess of [{userId:null,allowed:false,checking:false},{userId:'other',allowed:false,checking:false},{userId:'A',allowed:true,checking:true},{userId:'A',allowed:false,checking:false,unavailable:true}]){const f=h.fixture(devices[3],'estandar','ADMIN','right',{adminAccess});assert.equal(f.landingAdminRect,null);assert.ok(f.landingSocialRect);}
 assert.match(h.source,/landingAdminAuthorized && landingAdminRect && <View testID="landing-admin-corner" pointerEvents="box-none"/);
 assert.equal((h.source.match(/<LandingAdminShortcut\b/g)||[]).length,1);
 assert.match(h.source,/return handleOpenAdmin\(\)/);
});
test('provisional social placement can be swapped through data without changing permissions or geometry',()=>{
 const {landingAccessRect,LANDING_ACCESS_SLOTS}=h.load('components/landing/landingAccessPlacement.ts'),slots={orbital:{x:1,y:2,width:44,height:44},lowerLeft:{x:4,y:50,width:44,height:44}};
 assert.deepEqual(plain(LANDING_ACCESS_SLOTS),{admin:'lowerLeft',social:'orbital'});assert.equal(landingAccessRect('social',slots),slots.orbital);assert.equal(landingAccessRect('admin',slots),slots.lowerLeft);assert.equal(landingAccessRect('social',slots,{admin:'orbital',social:'lowerLeft'}),slots.lowerLeft);
});
test('common rectangle collision resolver is unchanged unless circle-aware placement is explicitly selected',()=>{
 const legacy={};new Function('exports',h.transpile(show('components/landing/landingPanels.ts')))(legacy);const now=h.load('components/landing/landingPanels.ts');
 for(let x=0;x<=180;x+=30)for(let y=0;y<=240;y+=40){const p={x,y,width:44,height:44},b={x:0,y:0,width:220,height:300},o=[{x:50,y:80,width:80,height:70},{x:110,y:190,width:80,height:80}];assert.deepEqual(plain(now.placeLandingClose(p,b,o)),plain(legacy.placeLandingClose(p,b,o)));}
});
test('social overlay participates in ordinary back/close and account-change cleanup; no background opening',()=>{
 for(const key of ['anyOverlayOpen','anyOperationalPanelOpen','closeTopLayer'])assert.match(h.decl(key).getText(h.ast),/socialOpen/);
 const calls=[],scope={socialOpen:true,setSocialOpen:v=>calls.push(v)};const cb=vm.runInNewContext(h.transpile('result='+h.decl('closeTopLayer').initializer.getText(h.ast)),scope);cb();assert.deepEqual(calls,[false]);
 assert.match(h.decl('goDirectlyToLanding').getText(h.ast),/setSocialOpen\(false\)/);assert.match(h.source,/setCalculatorOpen\(false\);setSocialOpen\(false\);/);
 const panel=fs.readFileSync('components/landing/LandingSocialPanel.tsx','utf8');assert.match(panel,/GoPressable/);assert.ok(!/request.*Permission|OAuth|canOpenURL|fetch\(/.test(panel));assert.ok(h.source.includes('paddingBottom={paddingBottom+12} compactHeader dragToClose containerBg="#11141D"'));
});
