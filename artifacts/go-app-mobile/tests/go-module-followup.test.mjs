import test from 'node:test';
import assert from 'node:assert/strict';
import { projectGoModuleFollowup } from '../lib/goModuleFollowup.ts';
import { goModuleSourceId } from '../lib/goModuleHandoff.ts';
const origin={module:'spaces',spaceId:'space',incidentId:'incident',versionId:'version'};
const source={version:1,userId:'owner',sourceId:goModuleSourceId(origin),requestId:'request-1',source:origin,kind:'quote',evidence:'channel_opened'};
const entry=(patch={})=>({id:'go-1',ownerUserId:'owner',moduleOrigin:source,kind:'sent',intentKey:'generico',intentLabel:'GO',color:'#fff',place:'',date:'',dateISO:'',time:'',duration:'',contactName:'',phone:'',estado:'pendiente',notes:'Solicitud de prueba',...patch});
const options={today:'2026-12-04',now:Date.parse('2026-12-04T12:00:00Z')};
test('followup reads canonical GO entries, preserves their IDs and does not create calendar duplicates',()=>{
 const row=entry({dateISO:'2026-12-05',assignedTo:'Responsable autorizado'}), result=projectGoModuleFollowup([row],'owner',options);
 assert.equal(result.entries[0],row);assert.equal(result.calendarEntries[0],row);assert.equal(result.pendingCount,1);assert.deepEqual(result.notices,[]);
});
test('missing date and responsible are facts; invalid calendar days are not normalized into invented dates',()=>{
 const result=projectGoModuleFollowup([entry({dateISO:'2026-02-30'})],'owner',options);
 assert.deepEqual(result.notices.map(n=>n.code),['missing_date','missing_responsible']);assert.equal(result.calendarEntries.length,0);
});
test('overdue is derived from the actual date and keeps a stable source-bound notice ID',()=>{
 const row=entry({dateISO:'2026-12-03',assignedTo:'Yo'}), a=projectGoModuleFollowup([row],'owner',options), b=projectGoModuleFollowup([row],'owner',{...options,now:options.now+1000});
 assert.equal(a.notices[0].code,'overdue');assert.equal(a.notices[0].id,b.notices[0].id);assert.deepEqual(a.notices[0].source.source,origin);
});
test('opening WhatsApp, scheduled or internal recording never invents a delivery or no-response alert',()=>{
 for(const evidence of ['channel_opened','scheduled','recorded_internal']) {
  const result=projectGoModuleFollowup([entry({createdAt:0,sentAt:0,moduleOrigin:{...source,evidence},dateISO:'2026-12-05',assignedTo:'Yo'})],'owner',options);
  assert.equal(result.notices.some(n=>n.code==='response_due'),false);
 }
});
test('response alert requires one verified receipt and explicit due time for this exact request',()=>{
 const row=entry({dateISO:'2026-12-05',assignedTo:'Yo',moduleOrigin:{...source,evidence:'recorded_internal'}}), receipt={entryId:row.id,requestId:source.requestId,messageId:'server-message',verification:'server_receipt',sentAt:options.now-60000,responseDueAt:options.now-1000};
 const result=projectGoModuleFollowup([row],'owner',{...options,deliveries:[receipt]});assert.equal(result.notices[0].code,'response_due');
 for(const deliveries of [[{...receipt,requestId:'other'}],[{...receipt,responseDueAt:undefined}],[{...receipt,responseAt:options.now-500}],[receipt,receipt]])
  assert.equal(projectGoModuleFollowup([row],'owner',{...options,deliveries}).notices.length,0);
});
test('cross-account, malformed origin, duplicate IDs and terminal GO states do not leak or generate notices',()=>{
 for(const rows of [[entry({ownerUserId:'other'})],[entry({moduleOrigin:{...source,userId:'other'}})],[entry({moduleOrigin:{...source,sourceId:'forged'}})],[entry(),entry()],[entry({deleted:true})],[entry({estado:'rechazado'})],[entry({localResolutionStatus:'done'})]])
  assert.equal(projectGoModuleFollowup(rows,'owner',options).notices.length,0);
});

test('a channel-opened source cannot produce no-response even if an untrusted caller supplies a receipt',()=>{
 const row=entry({dateISO:'2026-12-05',assignedTo:'Yo'}), receipt={entryId:row.id,requestId:source.requestId,messageId:'server-message',verification:'server_receipt',sentAt:options.now-60000,responseDueAt:options.now-1000};
 assert.equal(projectGoModuleFollowup([row],'owner',{...options,deliveries:[receipt]}).notices.length,0);
});
