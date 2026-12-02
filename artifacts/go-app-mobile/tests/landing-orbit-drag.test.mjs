import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
const require=createRequire(import.meta.url),h=require('./helpers/landing-qr-fixture.cjs'),n=require('./helpers/unified-note-fixture.cjs');
const model=h.load('components/landing/landingOrbitPosition.ts'),plain=n.plain;
const layout={center:{x:200,y:400},footprint:{x:100,y:300,width:200,height:250},bounds:{left:0,right:400,top:20,bottom:780},viewport:{width:400,height:800},surface:{x:0,y:0,width:400,height:800},alignment:'right',preset:'estandar'};
const moved=(r,p)=>({...r,x:r.x+p.x,y:r.y+p.y});
test('chosen position records exact coordinates, screen/surface dimensions and geometry; recovery is exact',()=>{
 const p={x:-43.25,y:-92.5},record=model.recordLandingOrbitPosition(layout,p,new Date('2026-12-02T12:00:00Z'));
 assert.deepEqual(plain(model.restoreLandingOrbitOffset(model.parseLandingOrbitPosition(JSON.stringify(record)),layout)),p);
 assert.deepEqual(plain(record.center),{x:156.75,y:307.5});assert.deepEqual(plain(record.viewport),layout.viewport);assert.deepEqual(plain(record.footprint),moved(layout.footprint,p));assert.equal(record.savedAt,'2026-12-02T12:00:00.000Z');
 for(const input of [null,'bad','{}','{"version":99}',JSON.stringify({...record,viewport:{width:0,height:800}}),JSON.stringify({...record,center:{x:null,y:4}})])assert.equal(model.parseLandingOrbitPosition(input),null);
});
test('rotation and navigator insets adapt display only and never mutate the original preferred record',()=>{
 const record=model.recordLandingOrbitPosition(layout,{x:-40,y:-80}),before=JSON.stringify(record),other={...layout,viewport:{width:800,height:400},surface:{x:44,y:0,width:712,height:379},bounds:{left:0,right:712,top:4,bottom:379}};
 const p=model.restoreLandingOrbitOffset(record,other);const r=moved(other.footprint,p);assert.ok(r.x>=other.bounds.left&&r.x+r.width<=other.bounds.right);assert.ok(r.y>=other.bounds.top&&r.y+r.height<=other.bounds.bottom);assert.equal(JSON.stringify(record),before);assert.deepEqual(plain(model.restoreLandingOrbitOffset(record,layout)),{x:-40,y:-80});
});
test('preference keys isolate accounts and alignment without rewriting legacy positions',()=>{
 assert.notEqual(model.landingOrbitPositionKey('A','left'),model.landingOrbitPositionKey('A','right'));assert.notEqual(model.landingOrbitPositionKey('A','right'),model.landingOrbitPositionKey('B','right'));assert.equal(model.landingOrbitPositionKey(null,'right'),null);assert.ok(!model.LANDING_ORBIT_POSITION_KEY.includes('go_floating_pos_v9'));
});
test('serialized actual disk writes survive independent store instances; slower old saves cannot replace the last drop',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'go-orbit-position-')),file=path.join(dir,'preference.json'),writes=[];let release;
 const storage={getItem:async()=>fs.existsSync(file)?fs.readFileSync(file,'utf8'):null,setItem:async(key,value)=>{writes.push(key);if(writes.length===1)await new Promise(r=>release=r);fs.writeFileSync(file,value);}};
 try{const store=model.createLandingOrbitPositionStore(storage),first=store.write('isolated',model.recordLandingOrbitPosition(layout,{x:-10,y:-20})),last=store.write('isolated',model.recordLandingOrbitPosition(layout,{x:-30,y:-60}));await new Promise(setImmediate);assert.equal(writes.length,1);const read=store.read('isolated');release();await Promise.all([first,last]);assert.deepEqual(plain(model.restoreLandingOrbitOffset(await read,layout)),{x:-30,y:-60});
 const independent=model.createLandingOrbitPositionStore(storage);assert.deepEqual(plain(model.restoreLandingOrbitOffset(await independent.read('isolated'),layout)),{x:-30,y:-60});
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
for(const d of [...h.devices,{width:360,height:800,insets:{top:24,bottom:24,left:0,right:0}},{width:768,height:1024,insets:{top:24,bottom:20,left:0,right:0}}])test(`whole actual orbit ${d.width}x${d.height}: painted buttons reach physical bottom, geometry and external controls unchanged`,()=>{
 for(const hand of ['left','right'])for(const preset of ['compacto','estandar','grande'])for(const profile of ['USER','ADMIN','BUSINESS']){
 const f=h.fixture(d,preset,profile,hand),g=f.compactLandingGeometry,scope={...f.ctx,...f,landingWindow:d,landingSurfaceOrigin:{x:0,y:0},screen:d,uiScale:preset,landingAlignment:hand,...model};
 const l=vm.runInNewContext(h.transpile('result='+h.decl('landingOrbitDragLayout').initializer.getText(h.ast)),scope),limits=model.landingOrbitDragLimits(l);
 assert.ok(limits.minX<=limits.maxX+.001&&limits.minY<=limits.maxY+.001,JSON.stringify({d,hand,preset,profile,limits}));
 const actual=[...g.obstacles.filter(r=>r.key!=='reservations'),f.supportRect,...[g.anchored.reservations,f.landingShoppingRect,f.landingSocialRect,f.landingEspaciosRect].filter(Boolean)];
 const external=JSON.stringify([f.landingAdminRect,f.humanityPlacement,f.landingQrPosition,f.landingDisplayPanels]);
 for(const request of [{x:-9999,y:-9999},{x:9999,y:9999},{x:-5,y:-40}]){const p=model.clampLandingOrbitOffset(request,limits),shifted=actual.map(r=>moved(r,p));
 for(const r of shifted)assert.ok(r.x>=l.bounds.left-.001&&r.y>=l.bounds.top-.001&&r.x+r.width<=l.bounds.right+.001&&r.y+(r.height+(r.key==='GO'?f.ctx.goSize:r.key?.startsWith('orbit-')?f.ctx.orbitBtnSize:r.key&&!(['reminder','calculator','torch'].includes(r.key))?f.ctx.microSz:f.ctx.fourthLevel.visualSize))/2<=l.bounds.bottom+.001);
 for(let i=1;i<actual.length;i++){assert.equal(shifted[i].width,actual[i].width);assert.equal(shifted[i].height,actual[i].height);assert.ok(Math.abs((shifted[i].x-shifted[0].x)-(actual[i].x-actual[0].x))<.001);assert.ok(Math.abs((shifted[i].y-shifted[0].y)-(actual[i].y-actual[0].y))<.001);}}
 assert.ok(Math.abs(l.paintedBottom+limits.maxY+f.ctx.landingSurfaceOrigin.y-d.height)<.001,'actual last circle reaches physical bottom in every preset');
 assert.equal(JSON.stringify([f.landingAdminRect,f.humanityPlacement,f.landingQrPosition,f.landingDisplayPanels]),external);
 }
});
const central=h.nodes.find(node=>(node.attributes||node.openingElement?.attributes)?.properties.some(p=>p.name?.getText(h.ast)==='testID'&&p.initializer?.text==='landing-go-button'));
const attr=(name)=>(central.attributes||central.openingElement.attributes).properties.find(p=>p.name?.getText(h.ast)===name).initializer.expression.getText(h.ast);
test('short GO tap retains IA entry; long press and its trailing release never open IA; next new tap still works',()=>{
 const calls=[],scope={result:null,landingOrbitDrag:{holdToMove:true,blocksTap:()=>blocked,suppressTap:()=>blocked=true,startTouch:()=>blocked=false},supportMode:false,voiceActive:false,isUserV1Surface:true,aiOpen:false,openAi:v=>calls.push(v),pauseBreath:()=>{}};let blocked=false;
 const cb=name=>vm.runInNewContext(h.transpile('result='+attr(name)),scope);
 cb('onPressIn')();cb('onPress')();assert.deepEqual(calls,[true]);calls.length=0;cb('onPressIn')();cb('onLongPress')();cb('onPress')();assert.equal(calls.length,0);cb('onPressIn')();cb('onPress')();assert.deepEqual(calls,[true]);
 assert.equal(vm.runInNewContext(attr('delayLongPress'),scope),500);scope.landingOrbitDrag.holdToMove=false;assert.equal(vm.runInNewContext(attr('delayLongPress'),scope),450);
});
test('one native handle moves only the group and Help with shared translation; external globe, Admin and panels stay outside',()=>{
 const wrapper=h.decl('wrapOrbital').initializer.getText(h.ast),humanity=h.decl('renderLandingHumanity').initializer.getText(h.ast);
 assert.match(wrapper,/testID="landing-orbital-group"/);assert.match(wrapper,/compactLandingActive \? landingOrbitDrag.style : undefined/);assert.ok(!humanity.includes('landingOrbitDrag'));
 const admin=h.nodes.find(node=>node.openingElement?.attributes.properties.some(p=>p.name?.getText(h.ast)==='testID'&&p.initializer?.text==='landing-admin-corner'));assert.ok(!admin.getText(h.ast).includes('landingOrbitDrag'));
 assert.match(h.source,/landingOrbitDrag.helpStyle/);assert.equal((h.source.match(/gesture=\{landingOrbitDrag.gesture\}/g)||[]).length,1);assert.match(h.source,/testID="landing-go-drag-handle" collapsable=\{false\}/);
 assert.match(h.decl('landingOrbitDragLayout').getText(h.ast),/supportRect/);for(const n of ['landingSocialRect','landingShoppingRect','landingEspaciosRect'])assert.match(h.decl('landingOrbitDragLayout').getText(h.ast),new RegExp(n));assert.ok(!h.decl('landingOrbitDragLayout').getText(h.ast).includes('landingAdminRect'));
});

test('all previous short-tap and non-Landing long-press branches remain exactly unchanged',()=>{
 const ts=require('typescript'),source=execFileSync('git',['show','c839902b88a609d067414049d4642ea200062695:artifacts/go-app-mobile/app/index.tsx'],{encoding:'utf8',maxBuffer:16000000}),ast=ts.createSourceFile('base.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),nodes=[];
 const walk=node=>{nodes.push(node);ts.forEachChild(node,walk);};walk(ast);
 const button=nodes.find(node=>ts.isJsxOpeningElement(node)&&node.tagName.getText(ast)==='TouchableOpacity'&&node.attributes.properties.some(p=>p.name?.getText(ast)==='onPress'&&p.initializer?.getText(ast).includes('handleGoTap();')));
 const old=name=>button.attributes.properties.find(p=>p.name?.getText(ast)===name).initializer.expression.getText(ast),normalize=text=>text.replace(/\s+/g,'');
 assert.equal(normalize(attr('onPress').replace('if (landingOrbitDrag.blocksTap()) return;','')),normalize(old('onPress')));
 assert.equal(normalize(attr('onLongPress').replace('if (landingOrbitDrag.holdToMove) { landingOrbitDrag.suppressTap(); return; }','')),normalize(old('onLongPress')));
});

test('manual bottom removes exactly the inset and touch-padding gap, without mutating Safe Area or choosing a position',()=>{
 for(const bottom of [0,20,34,48])for(const origin of [0,47]){
  const safe={left:0,right:390,top:51-origin,bottom:844-bottom-origin},before=JSON.stringify(safe),b=model.landingOrbitManualBounds(safe,{height:844},{y:origin});
  assert.equal(b.bottom,844-origin);assert.equal(b.bottom-safe.bottom,bottom);assert.equal(JSON.stringify(safe),before);assert.equal(b.top,safe.top);assert.equal(b.left,safe.left);assert.equal(b.right,safe.right);
  const touch={x:100,y:700,width:44,height:44},visual=37,paintedBottom=model.landingOrbitPaintedBottom([{...touch,visualSize:visual}]);
  const l={...layout,bounds:b,footprint:touch,paintedBottom},max=model.landingOrbitDragLimits(l).maxY;
  assert.equal(paintedBottom+max+origin,844);assert.equal(touch.y+max+(touch.height+visual)/2+origin,844);
 }
 const previous=model.recordLandingOrbitPosition(layout,{x:-20,y:12});const next={...layout,bounds:model.landingOrbitManualBounds(layout.bounds,layout.viewport,layout.surface)};
 assert.deepEqual(plain(model.restoreLandingOrbitOffset(previous,next)),{x:-20,y:12},'relaxing bottom never snaps the chosen position downward');
});
test('three preset keys are independent; two-argument key remains compatible for non-destructive recovery',()=>{
 const keys=['compacto','estandar','grande'].map(p=>model.landingOrbitPositionKey('A','right',p));assert.equal(new Set(keys).size,3);
 assert.equal(model.landingOrbitPositionKey('A','right'),'go_landing_orbit_position_v1:A:right');assert.ok(keys.every(k=>k!==model.landingOrbitPositionKey('A','right')));
});
