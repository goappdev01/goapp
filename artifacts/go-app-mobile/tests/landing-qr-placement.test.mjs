import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{fixture,devices,source,qrNode,load}=require('./helpers/landing-qr-fixture.cjs');
const relative=(f,r)=>({...r,x:Math.round((r.x-f.compactLandingGeometry.center.x)*1e6)/1e6,y:Math.round((r.y-f.compactLandingGeometry.center.y)*1e6)/1e6});
const overlaps=(a,b,gap=0)=>a.x<b.x+b.width+gap&&a.x+a.width+gap>b.x&&a.y<b.y+b.height+gap&&a.y+a.height+gap>b.y;
for(const profile of ['ADMIN','BUSINESS','USER'])for(const preset of ['compacto','estandar','grande'])for(const hand of ['right','left'])
 test(`${profile}/${preset}/${hand}: QR stays safe without colliding with controls`,()=>{
  for(const d of devices){
   const f=fixture(d,preset,profile,hand),button=f.render(),p=button.props.style,hit=button.props.hitSlop,host=f.host().props;
   assert.equal(f.landingQrPosition.x,hand==='right'?d.insets.left+8+f.closeQrHit:d.width-d.insets.right-8-f.closeQrSize-f.closeQrHit);
   const slop=typeof hit==='number'?{top:hit,bottom:hit,left:hit,right:hit}:hit;
   assert.equal(p.width,Math.round(32*f.scale));assert.equal(p.height,p.width);assert.equal(p.borderRadius,p.width/2);
   assert.ok(p.width+slop.left+slop.right>=44&&p.height+slop.top+slop.bottom>=44);
   assert.equal(host.testID,'landing-qr-fixed-host');
   const visual={x:host.style.left+p.left,y:host.style.top+p.top};
   assert.ok(visual.x!==f.closeQrX||visual.y!==f.closeQrY,'the former header location is not used');
   const touch={x:visual.x-slop.left,y:visual.y-slop.top,width:p.width+slop.left+slop.right,height:p.height+slop.top+slop.bottom};
   assert.ok(touch.x>=d.insets.left+8&&touch.x+touch.width<=d.width-d.insets.right-8);
   assert.ok(touch.y>=d.insets.top+8&&touch.y+touch.height<=d.height-d.insets.bottom);
   const root=r=>f.toLandingRootRect(r),move=r=>({...r,y:r.y+f.landingOffsetY});
   const commands=move(root(f.landingPanels.commands));
   const active=f.compactLandingGeometry.obstacles;
   const obstacles=[commands,move(root(f.landingPanels.region)),{x:f.landingDisplayCloseRect.x-8,y:f.landingDisplayCloseRect.y-8,width:56,height:56},f.supportRect,...(f.humanityPlacement?[move(f.humanityPlacement)]:f.landingInlineHumanity?[move(f.inlineHumanityRect)]:[])];
   for(const o of active)assert.ok(Math.hypot(touch.x+touch.width/2-o.x-o.width/2,touch.y+touch.height/2-o.y-o.height/2)>=(touch.width+o.width)/2,JSON.stringify({d,profile,preset,hand,touch,o}));
   for(const o of obstacles)assert.ok(!overlaps(touch,o),JSON.stringify({d,profile,preset,hand,touch,o}));
   for(const minimized of [true,false]){const other=fixture(d,preset,profile,hand,{nextAptMinimized:minimized,landingNextHeight:minimized?46:480,landingPendingHeight:400});assert.deepEqual({...other.landingQrPosition},{...f.landingQrPosition},'content/open panel cannot move QR or rings');}
  }
 });
test('ADMIN keeps USER AYUDA in the approved USER-OTHER gap and QR clear of its extra satellites',()=>{
 for(const d of devices.filter(device=>device.width>=375&&device.width<500))for(const hand of ['right','left']){
  const f=fixture(d,'estandar','ADMIN',hand),user=fixture(d,'estandar','USER',hand),h=f.supportRect,q=f.landingQrPosition;
  assert.deepEqual(JSON.parse(JSON.stringify(relative(f,h))),JSON.parse(JSON.stringify(relative(user,user.supportRect))));
  assert.deepEqual({...h},{...f.compactLandingGeometry.anchored.help});
  assert.ok(hand==='right'?h.x<d.width/2:h.x>=d.width/2);
  assert.ok(h.y>=d.height/2&&q.y>=d.height/2);
  assert.ok(!overlaps({x:q.x-f.closeQrHit,y:q.y-f.closeQrHit,width:f.closeQrSize+2*f.closeQrHit,height:f.closeQrSize+2*f.closeQrHit},h));
 }
});
test('the common Landing buttons and AYUDA retain the same geometry across profiles, scales and hands',()=>{
 const common=['bell','list','calendar','settings','mas'];
 for(const d of devices)for(const preset of ['compacto','estandar','grande'])for(const hand of ['right','left']){
  const user=fixture(d,preset,'USER',hand),admin=fixture(d,preset,'ADMIN',hand);
  assert.deepEqual(JSON.parse(JSON.stringify(relative(admin,admin.supportRect))),JSON.parse(JSON.stringify(relative(user,user.supportRect))));
  assert.deepEqual(JSON.parse(JSON.stringify(admin.landingCenter)),JSON.parse(JSON.stringify(user.landingCenter)));
  const rows=f=>f.compactLandingGeometry.obstacles;
  for(const key of common){const u=rows(user).find(r=>r.key===key),a=rows(admin).find(r=>r.key===key);if(!u||!a)continue;
    assert.deepEqual(JSON.parse(JSON.stringify(relative(admin,a))),JSON.parse(JSON.stringify(relative(user,u))),key);
  }
 }
});
test('the photographed 393 x 852 Landing keeps QR fixed and AYUDA in its approved orbital gap',()=>{
 const d={width:393,height:852,insets:{top:59,bottom:34,left:0,right:0}};
 for(const hand of ['right','left']){
  const f=fixture(d,'estandar','USER',hand),help=f.supportRect,button=f.render(),hit=button.props.hitSlop;
  const slop=typeof hit==='number'?{top:hit,bottom:hit,left:hit,right:hit}:hit;
  const qr={x:f.landingQrPosition.x-slop.left,y:f.landingQrPosition.y-slop.top,
    width:button.props.style.width+slop.left+slop.right,height:button.props.style.height+slop.top+slop.bottom};
  assert.ok(f.landingCornerPair,'both targets fit without moving an active orbit');
  assert.deepEqual({...help},{...f.compactLandingGeometry.anchored.help});
  assert.ok(hand==='right'?help.x<d.width/2:help.x>=d.width/2);
  assert.ok(help.y>=d.height*.5&&qr.y>=d.height*.85);
  assert.ok(help.y+help.height<=d.height-d.insets.bottom,'AYUDA preserves the measured safe bottom');
  assert.equal(f.landingQrPosition.y,780,'QR shares the measured safe floor');
  assert.ok(help.y+help.height<=d.height-d.insets.bottom&&qr.y+qr.height<=d.height-d.insets.bottom);
  assert.ok(!overlaps(help,qr));
  assert.deepEqual(JSON.parse(JSON.stringify(f.landingArrangement.offsets)),
    JSON.parse(JSON.stringify(fixture(d,'estandar','USER',hand).landingArrangement.offsets)));
 }
});
test('ADMIN and USER share the fixed QR corner without covering CONTACTOS',()=>{
 const d={width:393,height:852,insets:{top:59,bottom:34,left:0,right:0}};
 for(const hand of ['right','left']){
  const user=fixture(d,'estandar','USER',hand),admin=fixture(d,'estandar','ADMIN',hand),i=admin.cornerSatelliteKeys.indexOf('contacts');
  const contact=admin.compactLandingGeometry.obstacles.find(r=>r.key==='contacts'),qr={x:admin.landingQrPosition.x-admin.closeQrHit,
    y:admin.landingQrPosition.y-admin.closeQrHit,width:admin.closeQrSize+2*admin.closeQrHit,height:admin.closeQrSize+2*admin.closeQrHit};
  assert.deepEqual(JSON.parse(JSON.stringify(relative(admin,admin.supportRect))),JSON.parse(JSON.stringify(relative(user,user.supportRect))));
  assert.deepEqual({...admin.landingQrPosition},{...user.landingQrPosition});
  assert.ok(!overlaps(qr,contact,2));
 }
});
test('the unique original QR keeps its appearance and exact action; overlays still hide it',()=>{
 assert.equal(source.split('key="qr-permanent-btn"').length-1,1);
 const f=fixture(devices[2]),b=f.render(),style=b.props.style;
 assert.equal(style.backgroundColor,'rgba(8,12,28,0.92)');assert.equal(style.borderColor,'rgba(147,197,253,0.55)');assert.equal(style.borderWidth,1.2);assert.equal(style.shadowColor,'#93c5fd');assert.equal(b.props.activeOpacity,.8);
 assert.equal(b.children[0].props.name,'grid');assert.equal(b.children[0].props.color,'#ffffff');
 b.props.onPress();assert.deepEqual(f.effects,['haptic',['qr',true]]);assert.equal(f.render(true),null);
 assert.ok(!qrNode.getText().includes('clampLandingControlBottom'));
});
test('the Landing QR is fixed, keeps its full touch area, and a tap still opens it',()=>{
 const f=fixture(devices[2]),button=f.render(),host=f.host().props;
 assert.equal(host.testID,'landing-qr-fixed-host');
 assert.equal(host.style.width,button.props.style.width+2*button.props.hitSlop);
 assert.equal(host.style.height,host.style.width);
 assert.equal(host.onDragStart,undefined);assert.equal(host.onDragEnd,undefined);
 assert.equal(button.props.onLongPress,undefined);
 assert.ok(!qrNode.getText().includes('GoNavigationFloating'));
 button.props.onPress();assert.deepEqual(f.effects,['haptic',['qr',true]]);
});
test('QR placement never mutates any existing control and retains a safe no-slot fallback',()=>{
 const {placeLandingQr}=load('components/landing/landingQrPlacement.ts');
 const input={company:{x:50,y:100,width:50,height:50},size:32,hitSlop:6,bounds:{x:0,y:0,width:150,height:150},obstacles:[{x:0,y:0,width:150,height:150}]},before=JSON.stringify(input);
 assert.equal(placeLandingQr(input),null);assert.equal(JSON.stringify(input),before);
});
test('QR prefers the configured dominant lower corner when it is free',()=>{
 const {placeLandingQr}=load('components/landing/landingQrPlacement.ts');
 const base={company:{x:80,y:120,width:50,height:50},size:32,hitSlop:6,bounds:{x:0,y:0,width:320,height:640},obstacles:[]};
 const right=placeLandingQr({...base,handedness:'right'}),left=placeLandingQr({...base,handedness:'left'});
 assert.equal(right.x+32+6,320);assert.equal(right.y+32+6,640);
 assert.equal(left.x,6);assert.equal(left.y+32+6,640);
});
