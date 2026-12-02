import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {execFileSync} from 'node:child_process';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),h=require('./helpers/landing-qr-fixture.cjs'),n=require('./helpers/unified-note-fixture.cjs'),{React}=n;
const plain=n.plain,edge=(a,b)=>Math.hypot(a.x+a.width/2-b.x-b.width/2,a.y+a.height/2-b.y-b.height/2)-(a.width+b.width)/2;
for(const d of [...h.devices.filter(d=>d.width<d.height),{width:768,height:1024,insets:{left:0,right:0,top:24,bottom:20}}])test(`fixed external controls ${d.width}x${d.height}: all presets and both hands`,()=>{
 let reference;for(const preset of ['compacto','estandar','grande'])for(const hand of ['right','left']){
 const f=h.fixture(d,preset,'ADMIN',hand),a=f.landingFixedControlAnchors.admin,q=f.landingFixedControlAnchors.qr,g=f.landingHumanityFixedRect;
 if(!reference)reference=plain(g);assert.deepEqual(plain(g),reference,'globe frame independent of preset and orbital hand');assert.ok(g.x>=d.insets.left&&g.y>=d.insets.top);assert.ok(g.x+g.width<=d.width&&g.y+g.height<=d.height-d.insets.bottom);assert.ok(g.width>=g.globe&&g.height>=g.globe+20);
 assert.ok(a&&a.x>=d.insets.left&&a.x+a.width<d.width/2);assert.ok(a.y>d.height/2&&a.y+a.height<=d.height);if(hand==='right')assert.ok(a.y+a.height+(preset==='grande'?2:8)<=q.y-f.closeQrHit+.001,'full touch rectangles have a gap');else assert.ok(Math.abs(a.y+a.height-q.y-f.closeQrSize-f.closeQrHit-(preset==='grande'?Math.min(6,Math.max(0,d.height-8-q.y-f.closeQrSize-f.closeQrHit)):0))<.001,'left-hand ADMIN stays lower-left, independent of right-side QR');
 const before=f.landingQrPosition;assert.equal(q.x,before.x);assert.equal(q.y-before.y,preset==='grande'?Math.min(8,Math.max(0,d.height-8-(before.y+f.closeQrSize+f.closeQrHit))):0);
 for(const c of f.compactLandingGeometry.obstacles.filter(c=>c.key!=='reservations'))assert.ok(edge(a,c)>=-.001,`${preset}/${hand}/ADMIN ${c.key}`);
 }
});
test('HUMANITY is rendered once at root, never inside the narrow content viewport or orbital transforms',()=>{
 assert.equal((h.source.match(/renderLandingHumanity\(landingHumanityFixedRect\)/g)||[]).length,1);assert.ok(!h.source.includes('renderLandingHumanity(inlineHumanityRect)'));assert.ok(!h.source.includes('renderLandingHumanity(humanityPlacement)'));
 assert.match(h.decl('renderLandingHumanity').getText(h.ast),/LandingHumanityShortcut/);assert.ok(!h.decl('renderLandingHumanity').getText(h.ast).includes('landingOffsetY'));
 const source=fs.readFileSync('components/landing/LandingHumanityShortcut.tsx','utf8');assert.match(source,/humanity_globe.png/);assert.match(source,/>\s*HUMANITY\s*</);assert.match(source,/Atmospheric limb glow/);assert.match(source,/top: placement.y/);assert.ok(!source.includes('landingOrbitDrag'));
});
test('real HUMANITY component retains photograph, illumination, text and one-press existing action',async()=>{
 const captures=new Map(),native=name=>({children,...props})=>{captures.set(props.testID||name,props);return React.createElement('div',null,children);};
 const Component=n.load('components/landing/LandingHumanityShortcut.tsx',{'react-native':{View:native('View'),Text:native('Text'),Image:native('Image')},'@/components/ui/GoPressable':{GoPressable:native('Pressable')},'../../assets/images/humanity_globe.png':1}).LandingHumanityShortcut;
 const root=n.createRoot(n.document.createElement('div'));let tapped=0;try{for(const preset of ['compacto','estandar','grande']){const f=h.fixture(h.devices[2],preset,'ADMIN','right');await React.act(()=>root.render(React.createElement(Component,{placement:f.landingHumanityFixedRect,onPress:()=>tapped++})));const button=captures.get('landing-humanity-corner');assert.equal(button.accessibilityLabel,'HUMANITY');assert.ok(captures.get('Image').source);assert.equal(captures.get('Image').style.width,f.landingHumanityFixedRect.globe);assert.equal(button.style.top,f.landingHumanityFixedRect.y);button.onPress();}assert.equal(tapped,3);}finally{await React.act(()=>root.unmount());}
});
test('orbital sizes, angles, shared placement engine and manual restoration remain unchanged',()=>{
 const ts=require('typescript'),before=execFileSync('git',['show','be6569339a3682a19f9a860ae9b738e28a06b329:artifacts/go-app-mobile/app/index.tsx'],{encoding:'utf8',maxBuffer:16000000}),ast=ts.createSourceFile('old.tsx',before,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),nodes=[];const walk=x=>{nodes.push(x);ts.forEachChild(x,walk);};walk(ast);
 for(const name of ['goSize','orbitRadius','orbitBtnSize','microR','microSz','INTENTS','compactLandingGeometry','landingOrbitDragLayout','landingAdminAuthorized','handleOpenAdmin']){const old=nodes.find(x=>ts.isVariableDeclaration(x)&&x.name.getText(ast)===name);assert.equal(h.decl(name).getText(h.ast).replace(/\s+/g,''),old.getText(ast).replace(/\s+/g,''),name);}
});
test('explicit owner diagnostic exports only the three saved poses; no writes, transmission or invented defaults',async()=>{
 const model=n.load('components/landing/landingOrbitPosition.ts'),calls=[],storage={getItem:async key=>{calls.push(key);const preset=key.split(':').at(-1);return ['compacto','estandar','grande'].includes(preset)?JSON.stringify(model.recordLandingOrbitPosition({center:{x:200,y:400},footprint:{x:100,y:300,width:200,height:250},bounds:{left:0,right:400,top:20,bottom:800},viewport:{width:400,height:800},surface:{x:0,y:0,width:400,height:800},alignment:'right',preset},{x:-10,y:-30})):null;},setItem:async()=>assert.fail('read only')};
 const api=n.load('hooks/useLandingOrbitDrag.ts',{'@react-native-async-storage/async-storage':storage,'react-native-gesture-handler':{},'react-native-reanimated':{},'expo-haptics':{},'@/components/landing/landingOrbitPosition':model});const result=await api.readSavedLandingOrbitPositions('private-account','right');assert.equal(result.positions.length,3);assert.equal(result.missing.length,0);assert.ok(!JSON.stringify(result).includes('private-account'));assert.equal(calls.length,4);
 const copy=h.decl('copyLandingPositions').getText(h.ast);assert.match(copy,/!__DEV__\|\|!landingAdminAuthorized/);assert.match(copy,/captureAuthIdentity/);assert.match(copy,/isAuthIdentityCurrent/);assert.match(copy,/Clipboard.setStringAsync/);assert.ok(!/fetch\(|openURL\(|setItem\(/.test(copy));
});

test('actual Home QR and ADMIN JSX use the independent anchors in every preset',()=>{
 const ts=require('typescript'),node=h.nodes.find(n=>ts.isJsxOpeningElement(n)&&n.attributes.properties.some(p=>p.name?.getText(h.ast)==='testID'&&p.initializer?.text==='landing-admin-corner'));
 const style=node.attributes.properties.find(p=>p.name?.getText(h.ast)==='style').initializer.expression.getText(h.ast);
 for(const preset of ['compacto','estandar','grande']){const f=h.fixture(h.devices[2],preset,'ADMIN','right'),button=f.render(),host=f.host().props,s=vm.runInNewContext(h.transpile('result='+style),{result:null,landingFixedControlAnchors:f.landingFixedControlAnchors,fourthLevel:f.ctx.fourthLevel});assert.equal(host.style.left+button.props.style.left,f.landingFixedControlAnchors.qr.x);assert.equal(host.style.top+button.props.style.top,f.landingFixedControlAnchors.qr.y);assert.equal(s.left,f.landingFixedControlAnchors.admin.x);assert.equal(s.top,f.landingFixedControlAnchors.admin.y);}
});
