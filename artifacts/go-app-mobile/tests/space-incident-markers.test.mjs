import test from 'node:test';
import assert from 'node:assert/strict';
import { imageIncidentPoints,containedImageRect,INCIDENT_IMAGE_DIAMETER } from '../components/espacios/incidentImageProjection.ts';
import { incidentPresentation,INCIDENT_MARKER_SCALE } from '../components/espacios/incidentPresentation.ts';
import {subscribeSpaceIncidentUpdates,notifySpaceIncidentUpdate} from '../components/espacios/spaceIncidentUpdates.ts';
const row=(mode='photograph',extra={})=>({id:'i',status:'pendiente',anchor:{spaceId:'s',versionId:'v',location:{mode,assetId:'a',u:.25,v:.75,...extra}}});
test('all existing statuses use central colors and visual growth is exactly 15 percent',()=>{
 assert.equal(INCIDENT_MARKER_SCALE,1.15);assert.equal(INCIDENT_IMAGE_DIAMETER,18.4);
 assert.deepEqual(['pendiente','reabierta','asignada','en_proceso','resuelta'].map(s=>incidentPresentation(s).color),['#d52f40','#d52f40','#e4a300','#e4a300','#15945b']);
});
test('media markers retain anchor coordinates and identity when the real status changes',()=>{
 const original=row(),json=JSON.stringify(original);const a=imageIncidentPoints([original],'s','a','photograph')[0];
 const b=imageIncidentPoints([{...original,status:'resuelta'}],'s','a','photograph')[0];
 assert.equal(a.color,'#d52f40');assert.equal(b.color,'#15945b');assert.deepEqual([a.id,a.u,a.v],[b.id,b.u,b.v]);assert.equal(JSON.stringify(original),json);
});
test('foreign assets, spaces, modes, invalid coordinates and uncalibrated mesh points are never guessed onto images',()=>{
 for(const r of [row('mesh3d'),row('panorama'),row('photograph',{u:NaN}),row('photograph',{v:1.1}),{...row(),anchor:{...row().anchor,spaceId:'other'}}])assert.equal(imageIncidentPoints([r],'s','a','photograph').length,0);
 assert.equal(imageIncidentPoints([row()],'s','different','photograph').length,0);
});
test('a plan point belongs exclusively to its recorded page',()=>{
 assert.equal(imageIncidentPoints([row('plan2d',{page:2})],'s','a','plan2d',undefined,1).length,0);
 assert.equal(imageIncidentPoints([row('plan2d',{page:2})],'s','a','plan2d',undefined,2).length,1);
});
test('video never invents tracking or time; only the recorded instant and UV are visible',()=>{
 const rows=[row('video',{timeSeconds:12})];
 for(const time of [undefined,0,11,13,NaN])assert.equal(imageIncidentPoints(rows,'s','a','video',time).length,0);
 assert.equal(imageIncidentPoints(rows,'s','a','video',12)[0].u,.25);
 assert.equal(imageIncidentPoints([row('video')],'s','a','video',12).length,0);
});
test('aspect fit keeps markers inside image coordinates through portrait/landscape resizing',()=>{
 assert.deepEqual(containedImageRect(400,400,800,400),{x:0,y:100,width:400,height:200});
 assert.deepEqual(containedImageRect(400,400,400,800),{x:100,y:0,width:200,height:400});
 assert.equal(containedImageRect(0,400,800,400),null);
});
test('repository notifications are transient, isolated by listeners and safely unsubscribed',()=>{
 const received=[],stop=subscribeSpaceIncidentUpdates(x=>received.push(x));const bad=subscribeSpaceIncidentUpdates(()=>{throw Error('view failure');});
 const event={userId:'owner',spaceId:'s',incident:{id:'i',revision:2,record:{status:'resuelta'}}};notifySpaceIncidentUpdate(event);assert.equal(received[0],event);stop();bad();notifySpaceIncidentUpdate(event);assert.equal(received.length,1);
});

import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),h=require('./helpers/react-lifecycle.cjs');
test('rendered media point opens its own record and repaints without moving after a status change',async()=>{
 const {React,createRoot,document,evaluate,rn}=h,records=new Map(),clicked=[];
 const native=props=>{if(props.testID)records.set(props.testID,props);return React.createElement('div',null,props.children);};
 const api={...rn,View:native,Image:native};
 const component=evaluate('components/espacios/SpaceIncidentImage.tsx',{'react-native':api,'@/components/ui/GoPressable':{GoPressable:native},'./incidentImageProjection':{containedImageRect,imageIncidentPoints,INCIDENT_IMAGE_DIAMETER}});
 const root=createRoot(document.createElement('div'));
 const render=status=>root.render(React.createElement(component.SpaceImageIncidentOverlay,{width:400,height:400,imageWidth:800,imageHeight:400,incidents:[{...row(),status}],spaceId:'s',assetId:'a',onIncident:id=>clicked.push(id)}));
 try{await React.act(async()=>render('pendiente'));const red=records.get('space-media-incident-i');red.onPress();assert.deepEqual(clicked,['i']);
 await React.act(async()=>render('resuelta'));const green=records.get('space-media-incident-i');assert.equal(green.style.backgroundColor,'#15945b');assert.equal(green.style.left,red.style.left);assert.equal(green.style.top,red.style.top);assert.equal(green.style.width,18.4);
 }finally{await React.act(async()=>root.unmount());}
});
