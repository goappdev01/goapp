import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { createRequire } from "node:module";
const require=createRequire(path.join(process.cwd(),"package.json")),ts=require("typescript");
const policySource=fs.readFileSync("data/reservationCardPolicy.ts","utf8");
const policy={exports:{},require(name){if(name==="@/constants/colors")return {GO_PENDING_ACTION_YELLOW:"#ffe000"};throw Error(name);}};
vm.runInNewContext(ts.transpileModule(policySource,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,policy);
const landing={exports:{},require(name){if(name==="@/components/AgendaOperativa")return {};if(name==="./reservationCardPolicy")return policy.exports;throw Error(name);}};
vm.runInNewContext(ts.transpileModule(fs.readFileSync("data/landingVisitPolicy.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,landing);
const canCancel=landing.exports.canCancelLandingVisit;

test("Landing cancel appears only while the existing activity lifecycle permits it",()=>{
  const appointment={id:"visit",estado:"aceptado",kind:"sent",localResolutionStatus:undefined};
  assert.equal(canCancel(appointment),true);
  assert.equal(canCancel({...appointment,deleted:true}),false);
  assert.equal(canCancel({...appointment,estado:"rechazado"}),false);
  assert.equal(canCancel({...appointment,localResolutionStatus:"done"}),false);
  assert.equal(canCancel({...appointment,changeProposal:{id:"proposal"},estado:"propuesto"}),true);
  const booking={id:"booking",reservationId:"123",customerBooking:true,bookingStatus:"confirmada",estado:"aceptado"};
  assert.equal(canCancel(booking),true);
  assert.equal(canCancel({...booking,bookingServerStatus:"CANCELLED"}),false);
});

test("Landing keeps the six existing operation actions and uses one small cancellation beside informational state",()=>{
  const source=fs.readFileSync("app/index.tsx","utf8");
  assert.match(source,/testID="landing-date-status"[\s\S]*?testID="landing-visit-cancel"[\s\S]*?renderEntryQuickActions\(g,true,true,undefined,undefined,true\)/);
  assert.match(source,/actions=\{null\}/);
  const gridStart=source.indexOf("const renderLandingOperations = (entry: typeof goLog[number]) => {");
  const gridEnd=source.indexOf("const toLandingRootRect =",gridStart);
  assert.ok(gridStart>=0&&gridEnd>gridStart);
  const grid=source.slice(gridStart,gridEnd);
  for(const action of ['aChange','aLate','aHere','aGo','aWA','aCall'])assert.ok(grid.includes(action),action);
  assert.match(source,/const cancelLandingVisit = \(entry: GoEntry\): Promise<void>/);
  assert.match(source,/customerBookings\.mutate\(booking, "cancel"\)/);
  assert.match(source,/else if \(!entryIsInternal\(entry\) && entry\.businessBooking\)[\s\S]*?negotiateRealBooking\(bookingId, "cancel", \{ expectedRevision: entry\.bookingChangeRevision \?\? 0 \}, entry\.ownerUserId\)/);
  assert.match(source,/repository\.cancelBooking\(bookingId\)/);
  assert.match(source,/booking could not be verified|No se pudo verificar la reserva/);
});
