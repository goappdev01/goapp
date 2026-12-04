import test from 'node:test';
import assert from 'node:assert/strict';
import {compatibleIncident,compatibleModelIncident,legacyModelAnchorValid} from '../components/espacios/incidentCompatibility.ts';
import {validSpatialAnchor} from '../components/espacios/spaceAssetContract.ts';
import {createIncident,updateIncident,changeIncidentStatus} from '../components/espacios/incidentWorkflow.ts';
const anchor={homeId:'h',modelVersion:'colmap-0123456789abcdef',surfaceId:'wall',point:{x:1,y:2,z:3},normal:{x:0,y:1,z:0},camera:{position:{x:4,y:5,z:6},yaw:.5,pitch:.1}};
const row={id:'old',space_id:'s',revision:4,record:{id:'old',title:'Registro anterior',description:'Original',anchor,attachments:[{id:'foto',fileKey:'original'}],extra:'Conservar'}};
test('missing and partial anchors return false instead of throwing on old records',()=>{
 for(const a of [null,undefined,{}, {spaceId:'s',versionId:'v',location:{mode:'mesh3d',frameId:'f'}}])assert.equal(validSpatialAnchor(a),false);
 assert.equal(legacyModelAnchorValid(anchor),true);
});
test('old model edit projection recovers the exact version and coordinates without mutating any data',()=>{
 const raw=JSON.stringify(row),next=compatibleModelIncident(row,[{spaceId:'s',versionId:'v',modelVersion:anchor.modelVersion}]);
 assert.equal(next.record.spatialAnchor.versionId,'v');assert.deepEqual(next.record.spatialAnchor.location.point,anchor.point);assert.deepEqual(next.record.attachments,row.record.attachments);assert.equal(next.record.extra,'Conservar');assert.deepEqual(next.record.history,[]);assert.equal(JSON.stringify(row),raw);
 assert.deepEqual(compatibleIncident({...row.record,history:[{id:'history'}]}).history,[{id:'history'}]);
});
test('ambiguous or missing model mappings never invent an anchor',()=>{
 assert.equal(compatibleModelIncident(row,[]).record.spatialAnchor,undefined);
 const m={spaceId:'s',versionId:'v',modelVersion:anchor.modelVersion};assert.equal(compatibleModelIncident(row,[m,{...m,versionId:'other'}]).record.spatialAnchor,undefined);
});
const draft={title:'Grieta',description:'Texto',category:'acabados',priority:'media',status:'resuelta',responsibleId:'ana',plannedFor:null,dueOn:null};
test('every new record is pending even with responsible, solution choice or a supplied solved status',()=>{
 const r=createIncident(anchor,1,draft,'2026-12-04T10:00:00Z');assert.equal(r.status,'pendiente');assert.equal(r.resolvedAt,null);
 const next=updateIncident(r,{...draft,status:'pendiente',description:'Editada'},'2026-12-04T10:01:00Z');assert.equal(next.status,'pendiente');assert.deepEqual(next.anchor,r.anchor);
});
test('old history is optional on edit; existing history/photos/unknown data survive red to yellow to green and reopen',()=>{
 const current={...createIncident(anchor,1,{...draft,status:'pendiente'},'2026-12-04T10:00:00Z'),history:undefined,extra:'old',attachments:row.record.attachments};
 const active=changeIncidentStatus(current,'en_proceso','2026-12-04T10:01:00Z');const done=changeIncidentStatus(active,'resuelta','2026-12-04T10:02:00Z');const opened=changeIncidentStatus(done,'reabierta','2026-12-04T10:03:00Z');
 assert.equal(active.status,'en_proceso');assert.equal(done.status,'resuelta');assert.equal(opened.status,'reabierta');assert.equal(opened.resolvedAt,null);assert.deepEqual(opened.anchor,anchor);assert.equal(opened.extra,'old');assert.deepEqual(opened.attachments,row.record.attachments);assert.equal(opened.history.length,3);
});
