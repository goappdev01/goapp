import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),h=require('./helpers/landing-qr-fixture.cjs'),{landingApprovedCornerControls:place}=h.load('components/landing/landingApprovedCornerControls.ts');
const base={qr:{x:14,y:772},admin:{x:55,y:762,width:44,height:44},qrSize:32,qrHit:6,physicalBottom:844};
test('small keeps QR and uses the same independent lower-left ADMIN column',()=>{const p=place({...base,preset:'compacto',leftEdge:8});assert.equal(p.qr,base.qr);assert.equal(p.admin.x,8);assert.equal(p.qr.y-base.qrHit-p.admin.y-p.admin.height,8);});
test('medium puts ADMIN centered just above QR with a positive full-touch gap and no resizing',()=>{const p=place({...base,preset:'estandar'});assert.equal(p.qr,base.qr);assert.equal(p.admin.x+p.admin.width/2,p.qr.x+base.qrSize/2);assert.equal(p.qr.y-base.qrHit-p.admin.y-p.admin.height,8);assert.equal(p.admin.width,base.admin.width);assert.equal(p.admin.height,base.admin.height);});
test('large lowers ADMIN six extra points without moving QR or changing sizes and alignment',()=>{const admin={x:8,y:714,width:44,height:44},p=place({...base,admin,preset:'grande'});assert.equal(p.qr.y-base.qr.y,8);assert.equal(p.admin.y-admin.y,14);assert.equal(p.admin.x,admin.x);assert.equal(p.qr.x,base.qr.x);assert.equal(p.qr.y-p.admin.y,base.qr.y-admin.y-6);});
test('large pair remains within the physical edge and absent ADMIN never becomes a new control',()=>{const p=place({...base,preset:'grande',physicalBottom:base.qr.y+base.qrSize+base.qrHit+10});assert.equal(p.qr.y-base.qr.y,2);assert.ok(p.qr.y+base.qrSize+base.qrHit<=base.qr.y+base.qrSize+base.qrHit+2);assert.equal(place({...base,admin:null,preset:'grande'}).admin,null);});

test('ADMIN remains lower-left even when handedness puts QR on the other side',()=>{for(const preset of ['compacto','estandar','grande']){const p=place({...base,preset,qr:{x:344,y:772},leftEdge:8});assert.equal(p.admin.x,8);assert.ok(p.admin.y>base.physicalBottom/2);}});

test('only large ADMIN changes compared with the physically approved version; QR, small and medium remain identical',async()=>{
 const {execFileSync}=await import('node:child_process'),prior={};new Function('exports',h.transpile(execFileSync('git',['show','dd801781e58f76f0572bf6f48da6b19804f96815:artifacts/go-app-mobile/components/landing/landingApprovedCornerControls.ts'],{encoding:'utf8'})))(prior);
 for(const d of h.devices.filter(d=>d.width<d.height))for(const preset of ['compacto','estandar','grande'])for(const hand of ['right','left']){
  const f=h.fixture(d,preset,'ADMIN',hand),input={preset,qr:f.landingQrPosition,admin:f.landingAdminRect,qrSize:f.closeQrSize,qrHit:f.closeQrHit,physicalBottom:d.height,leftEdge:d.insets.left+8},before=prior.landingApprovedCornerControls(input),after=place(input);
  assert.deepEqual({...after.qr},{...before.qr});assert.equal(after.admin.x,before.admin.x);assert.equal(after.admin.width,before.admin.width);assert.equal(after.admin.height,before.admin.height);
  if(preset==='grande'){assert.ok(after.admin.y>=before.admin.y&&after.admin.y-before.admin.y<=6);if(hand==='right')assert.ok(after.qr.y-f.closeQrHit-after.admin.y-after.admin.height>=1.999);}else assert.deepEqual({...after.admin},{...before.admin});
 }
});
