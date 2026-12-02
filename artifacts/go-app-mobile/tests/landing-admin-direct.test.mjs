import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript');
const {fixtureLegacy:fixture,devices,source,ast,decl,transpile,load}=require('./helpers/landing-qr-fixture.cjs');
const {placeLandingAdmin}=load('components/landing/landingAdminPlacement.ts');
const {landingEspaciosPlacement}=load('components/landing/landingEspaciosPlacement.ts');
const expression=name=>decl(name).initializer.getText(ast);
const plain=x=>JSON.parse(JSON.stringify(x));

test('ADMIN visibility depends on effective live permission and authenticated identity, never the visual context or user name',()=>{
 const code=transpile('result='+expression('landingAdminAuthorized')+';');
 for(const profile of ['ADMIN','USER','BUSINESS'])for(const allowed of [true,false])for(const checking of [true,false])for(const unavailable of [true,false])for(const signedIn of [true,false]){
  const c={result:null,authBootstrapComplete:true,goAuthOpen:false,goView:{view:profile},userAccountType:'ADMIN',name:'Administrador',adminAccess:{userId:signedIn?'account-A':null,allowed,checking,unavailable}};
  vm.runInNewContext(code,c);assert.equal(c.result,!!(signedIn&&allowed&&!checking&&!unavailable));
 }
 for(const overrides of [{authBootstrapComplete:false},{goAuthOpen:true}]){
  const c={result:null,authBootstrapComplete:true,goAuthOpen:false,adminAccess:{userId:'A',allowed:true,checking:false,unavailable:false},...overrides};vm.runInNewContext(code,c);assert.equal(c.result,false);
 }
});

function opener({owner=false,allowed=true,checking=false,unavailable=false,identity={userId:'A'},current=true,refresh=async()=>true,select=async()=>true}={}){
 const calls=[],revision={current:0},busy={current:false};
 const c={exports:{},adminEntryRevision:revision,adminEntryBusy:busy,adminAccess:{userId:'A',allowed,checking,unavailable,refresh:async()=>{calls.push('refresh');return refresh();}},
  goView:{isOwner:owner},captureAuthIdentity:async()=>identity,isAuthIdentityCurrent:async()=>current,
  handleSelectOwnerView:async view=>{calls.push(['existing-owner-selection',view]);return select();},setAdminModulesLandingReturn:()=>{},setGoAuthOpen:v=>calls.push(['auth',v]),setAdminDashOpen:v=>calls.push(['panel',v]),showToast:(...args)=>calls.push(['notice',...args])};
 vm.runInNewContext(transpile('exports.open='+expression('handleOpenAdmin')+';'),c);
 return{open:c.exports.open,calls,revision,busy};
}
test('one press from owner personal or business presentation reuses the existing authorized ADMIN selection without another login',async()=>{
 const f=opener({owner:true});await f.open();assert.deepEqual(plain(f.calls),[['existing-owner-selection','ADMIN']]);assert.equal(f.busy.current,false);
});
test('technical administrator revalidates before opening the same existing panel and never asks for redundant credentials',async()=>{
 const f=opener();await f.open();assert.deepEqual(plain(f.calls),['refresh',['auth',false],['panel',true]]);
});
test('ordinary user, company, expired or changed session, unavailable and revoked permissions never open ADMIN',async()=>{
 for(const options of [{allowed:false},{checking:true},{unavailable:true},{identity:null},{identity:{userId:'B'}},{current:false},{refresh:async()=>false}]){
  const f=opener(options);await f.open();assert.ok(!f.calls.some(c=>Array.isArray(c)&&c[0]==='panel'&&c[1]));assert.ok(!f.calls.some(c=>Array.isArray(c)&&c[0]==='existing-owner-selection'));
 }
 const f=opener({refresh:async()=>{throw Error('offline');}});await f.open();assert.ok(f.calls.some(c=>c[0]==='notice'));assert.equal(f.busy.current,false);
});
test('double press and a late permission response after account change or unmount cannot open the panel',async()=>{
 let release;const f=opener({refresh:()=>new Promise(resolve=>{release=resolve;})});
 const first=f.open();await new Promise(setImmediate);await f.open();assert.equal(f.calls.filter(c=>c==='refresh').length,1);
 f.revision.current++;release(true);await first;assert.equal(f.calls.some(c=>c[0]==='panel'),false);
 assert.match(source,/onSessionChanged\(\(\) => \{ adminEntryRevision.current\+\+; adminModuleReturnRef.current=null; setAdminDashOpen\(false\)/);
 assert.match(source,/useEffect\(\(\) => \(\) => \{ adminEntryRevision.current\+\+; \}, \[\]\)/);
});

test('ADMIN fourth-level hit area never moves existing orbits and fits both lateralities and usual screens',()=>{
 for(const d of devices)for(const preset of ['compacto','estandar','grande'])for(const profile of ['ADMIN','USER'])for(const hand of ['right','left']){
  const f=fixture(d,preset,profile,hand),g=f.compactLandingGeometry,before=JSON.stringify(g);
  const obstacles=[...g.fixedObstacles,g.help,f.landingNavigationCloseRect,...(f.landingShoppingRect?[f.landingShoppingRect]:[])];
  const safeBounds={...g.bounds,bottom:Math.min(g.bounds.bottom,d.height-d.insets.bottom)};
  const size=Math.max(44,Math.round(f.ctx.microSz*0.88)),rect=placeLandingAdmin({circles:g.obstacles,obstacles,bounds:safeBounds,size,mirrored:g.mirrored});
  assert.ok(rect,`${d.width} ${preset} ${profile} ${hand}`);assert.equal(rect.width,size);assert.equal(rect.height,size);assert.equal(JSON.stringify(g),before);
  assert.ok(rect.x>=g.bounds.left&&rect.y>=g.bounds.top&&rect.x+size<=g.bounds.right&&rect.y+size<=safeBounds.bottom);
  for(const c of g.obstacles)assert.ok(Math.hypot(rect.x+size/2-c.x-c.width/2,rect.y+size/2-c.y-c.height/2)>=(size+c.width)/2+1.999,`circle ${c.key}`);
  for(const o of obstacles)assert.ok(rect.x+size+1.999<=o.x||o.x+o.width+1.999<=rect.x||rect.y+size+1.999<=o.y||o.y+o.height+1.999<=rect.y);
  const settings=g.obstacles.find(c=>c.key==='settings'),shopping=g.obstacles.find(c=>c.key==='orbit-6');
  if(d.width===390&&preset==='estandar'){
   const gap=other=>Math.hypot(rect.x+size/2-other.x-other.width/2,rect.y+size/2-other.y-other.height/2)-(size+other.width)/2;
   assert.ok(gap(settings)>=2-0.001&&gap(settings)<3);
   assert.ok(gap(shopping)>=2-0.001&&gap(shopping)<3);
   assert.ok(rect.y+size/2<settings.y+settings.height/2);
  }
 }
});

test('GO Espacios uses the exterior AJUSTES–DEPORTE gap without colliding with ADMIN',()=>{
 for(const d of devices)for(const preset of ['compacto','estandar','grande'])for(const hand of ['right','left']){
  const f=fixture(d,preset,'ADMIN',hand),g=f.compactLandingGeometry;
  const size=Math.max(44,Math.round(f.ctx.microSz*0.88));
  const base=[...g.fixedObstacles,g.help,f.landingNavigationCloseRect,...(f.landingShoppingRect?[f.landingShoppingRect]:[])];
  const admin=placeLandingAdmin({circles:g.obstacles,obstacles:base,bounds:g.bounds,size,mirrored:g.mirrored});
  const settings=g.obstacles.find(c=>c.key==='settings'),sport=g.obstacles.find(c=>c.key==='orbit-5'),go=g.obstacles.find(c=>c.key==='GO');
  const placed=landingEspaciosPlacement(settings,sport,go,size,g.bounds,[...g.obstacles,...base,...(admin?[{...admin,key:'admin'}]:[])]);
  assert.ok(placed,`${d.width} ${preset} ${hand}`);
  assert.ok(placed.x>=g.bounds.left&&placed.y>=g.bounds.top&&placed.x+size<=g.bounds.right&&placed.y+size<=g.bounds.bottom);
  const pc={x:placed.x+size/2,y:placed.y+size/2};
  for(const c of [...g.obstacles,...(admin?[{...admin,key:'admin'}]:[])])
   assert.ok(Math.hypot(pc.x-c.x-c.width/2,pc.y-c.y-c.height/2)>=(size+c.width)/2+1.999,`${d.width} ${preset} ${hand} vs ${c.key}`);
 }
});

test('ADMIN and GO Espacios occupy the two exterior gaps on standard iPhones',()=>{
 for(const d of devices.filter(item=>[375,390,430].includes(item.width)))for(const hand of ['right','left']){
  const f=fixture(d,'estandar','ADMIN',hand),g=f.compactLandingGeometry;
  const obstacles=[...g.fixedObstacles,g.help,f.landingNavigationCloseRect,...(f.landingShoppingRect?[f.landingShoppingRect]:[])];
  const size=Math.max(44,Math.round(f.ctx.microSz*0.88));
  const settings=g.obstacles.find(c=>c.key==='settings'),shopping=g.obstacles.find(c=>c.key==='orbit-6'),sport=g.obstacles.find(c=>c.key==='orbit-5'),go=g.obstacles.find(c=>c.key==='GO');
  const admin=placeLandingAdmin({circles:g.obstacles,obstacles,bounds:g.bounds,size,mirrored:g.mirrored});
  const spaces=landingEspaciosPlacement(settings,sport,go,size,g.bounds,[...g.obstacles,...obstacles,{...admin,key:'admin'}]);
  assert.ok(admin&&spaces);
  const gap=(rect,other)=>Math.hypot(rect.x+size/2-other.x-other.width/2,rect.y+size/2-other.y-other.height/2)-(size+other.width)/2;
  for(const neighbour of [settings,shopping])assert.ok(gap(admin,neighbour)>=2-0.001&&gap(admin,neighbour)<3);
  for(const neighbour of [settings,sport])assert.ok(gap(spaces,neighbour)>=2-0.001&&gap(spaces,neighbour)<3);
  assert.ok(admin.y+size/2<settings.y+settings.height/2);
  assert.ok(spaces.y+size/2>settings.y+settings.height/2);
 }
});

test('the existing Admin GO panel, protected routes and user-switch wording remain the only entry contracts',()=>{
 assert.equal((source.match(/<GoAdminDashboard\b/g)??[]).length,1);
 assert.match(source,/adminAccess.allowed && goView.isAdminView && <GoAdminDashboard/);
 assert.match(source,/onClose=\{\(\) => setAdminDashOpen\(false\)\}/);
 assert.equal((source.match(/<LandingAdminShortcut\b/g)??[]).length,1);
 assert.match(source,/landingAdminAuthorized && landingAdminRect && <View testID="landing-admin-corner"/);
 assert.ok(!fs.existsSync('app/admin.tsx'),'No duplicate or unguarded direct route is introduced');
 const routes=fs.readFileSync('../api-server/src/routes/admin.ts','utf8');assert.match(routes,/router.use\(requireAdmin\)/);
 const server=fs.readFileSync('../api-server/src/middleware/requireAdmin.ts','utf8');assert.match(server,/\/auth\/v1\/user/);assert.match(server,/admin_memberships/);assert.match(server,/active !== true/);
 const translations=fs.readFileSync('i18n/translations.ts','utf8');assert.match(translations,/context_change: "Cambiar de usuario"/);assert.match(translations,/context_change: "Switch user"/);
 assert.ok(!translations.includes('context_change: "Cambiar de contexto"'));
 const ui=fs.readFileSync('components/landing/LandingAdminShortcut.tsx','utf8');assert.match(ui,/LandingFourthLevelShortcut/);assert.match(ui,/name="shield"/);assert.match(ui,/ADMIN<\/Text>/);
 const shared=fs.readFileSync('components/landing/LandingFourthLevelShortcut.tsx','utf8');assert.match(shared,/LANDING_SPECIAL_ORBIT_GRADIENT/);assert.match(fs.readFileSync("components/landing/landingOrbitPurpose.ts","utf8"),/"#DFE5EC"/);assert.match(shared,/width: touchSize/);
});
