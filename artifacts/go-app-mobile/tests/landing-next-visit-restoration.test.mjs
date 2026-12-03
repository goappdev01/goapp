import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
const require=createRequire(path.join(process.cwd(),'package.json')),ts=require('typescript');
process.env.TZ='Europe/Madrid';
const source=fs.readFileSync('app/index.tsx','utf8'),ast=ts.createSourceFile('home.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),nodes=[];
(function walk(n){nodes.push(n);ts.forEachChild(n,walk)})(ast);
const declaration=name=>nodes.find(n=>ts.isVariableDeclaration(n)&&n.name.getText(ast)===name);
const baseline=JSON.parse(fs.readFileSync('tests/fixtures/landing-next-visit-frozen.json','utf8'));
const hash=text=>createHash('sha256').update(text.replace(/\s+/g,'')).digest('hex');
const compile=code=>ts.transpileModule(code,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText;
const next=nodes.find(n=>ts.isJsxElement(n)&&n.openingElement.attributes.properties.some(p=>p.name?.getText(ast)==='key'&&p.initializer?.getText(ast)==='"proxima-abs-block"'));
const mounts=nodes.filter(n=>ts.isJsxSelfClosingElement(n)&&n.tagName.getText(ast)==='LandingActionCompletion');

test('the entire next-visit panel matches frozen 6c834db, including every original child',()=>{
 assert.equal(baseline.commit,'6c834db0d02a9ad3d1efc7825287d40767dafdd8');assert.ok(next);
 assert.equal(hash(next.getText(ast)),baseline.nextPanel,'no exclusions: no added completion controls inside the frozen card');
});
test('the lower Próxima visita command, original closing system and shared geometry remain frozen',()=>{
 const commands=nodes.find(n=>ts.isJsxSelfClosingElement(n)&&n.tagName.getText(ast)==='LandingPanelCommands');assert.equal(hash(commands.getText(ast)),baseline.commands);
 const close=nodes.find(n=>ts.isIfStatement(n)&&n.expression.getText(ast)==='!nextAptMinimized || cambiosOpen');assert.equal(hash(close.getText(ast)),baseline.closeBranch);
 for(const [name,expected]of Object.entries(baseline.geometry))assert.equal(hash(declaration(name).getText(ast)),expected,name);
});
function completionPresentation(source){
 const parsed=ts.createSourceFile("completion.tsx",source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),all=[];
 (function visit(node){all.push(node);ts.forEachChild(node,visit);})(parsed);
 const frame=all.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==="completionFrame");
 const component=all.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==="LandingActionCompletion");
 const outer=component.body.statements.filter(ts.isReturnStatement).at(-1);
 const controls=all.find(n=>ts.isVariableDeclaration(n)&&n.name.getText(parsed)==="controls").initializer;
 const row=all.find(n=>ts.isJsxElement(n)&&n.children.some(c=>ts.isJsxExpression(c)&&c.expression?.getText(parsed).replace(/\s+/g,"").includes('[{status:"done"')));
 assert.ok(row,"one existing decision row");
 const edits=[{start:row.getStart(parsed),end:row.end,text:"<DecisionControls />"}];
 for(const child of controls.body.children){
  if(ts.isJsxExpression(child)&&/^!!model\.(savingCount|failedDecisions)/.test(child.expression?.getText(parsed)||""))edits.push({start:child.getStart(parsed),end:child.end,text:""});
 }
 let text=controls.getText(parsed),offset=controls.getStart(parsed);
 for(const edit of edits.sort((a,b)=>b.start-a.start))text=text.slice(0,edit.start-offset)+edit.text+text.slice(edit.end-offset);
 return {frame:hash(frame.getText(parsed)),outer:hash(outer.getText(parsed)),controls:hash(text)};
}

test('the legitimate overdue panel keeps its existing component, tabs, reminder controls and own close',()=>{
 const component=fs.readFileSync('components/landing/LandingActionCompletion.tsx','utf8');
 const approved=fs.readFileSync("tests/fixtures/landing-action-completion-approved.tsx.txt","utf8");
 assert.equal(createHash("sha256").update(approved).digest("hex"),baseline.independentCompletionComponent,"the original approved baseline is retained");
 assert.deepEqual(completionPresentation(component),completionPresentation(approved),"only authorized decision controls and per-task saving/retry notices may change; tabs, reminders, identity, navigation and outer frame stay frozen");
 for(const feature of ['REALIZADO','PENDIENTE','PROPONER','Recordatorios y duración','Historial personal','Cerrar confirmación','onPendingList()','model.unresolved','model.pending'])assert.ok(component.includes(feature),feature);
});
test('exactly one independent completion host exists; no duplicated controls in visits or the Pending list',()=>{
 assert.equal(mounts.length,1);assert.ok(mounts[0].pos>next.end);
 const props=mounts[0].attributes.properties;
 assert.equal(props.find(p=>p.name?.getText(ast)==='model').initializer.expression.getText(ast),'actionCompletion');
 assert.ok(props.find(p=>p.name?.getText(ast)==='frame').initializer.getText(ast).includes('completionFrame('));
 assert.equal(props.some(p=>p.name?.getText(ast)==='entry'),false,'the original independent panel chooses its own current action');
 assert.equal(source.includes('proposeActionCompletion'),false,'no second proposal/navigation handler');
 assert.equal(next.getText(ast).includes('LandingActionCompletion'),false);
});

const now=Date.parse('2030-01-07T12:00:00+01:00');
class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
const entry=(id,extra={})=>({id,kind:'sent',type:'GO',dateISO:'2030-01-07',time:'09:00',estado:'aceptado',...extra});
function nextRows({log=[],candidates=[],unresolved=[],status=()=>undefined,profile='USER'}={}){
 const context={exports:{},Date:Clock,__DEV__:false,useMemo:fn=>fn(),goLog:log,actionCompletion:{candidates,unresolved,status},isUserMode:profile==='USER',isBusinessMode:profile==='BUSINESS',formatISODate:d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-'),getToday:()=>new Clock()};
 vm.runInNewContext(compile('const '+declaration('goDateTime').getText(ast)+';const '+declaration('nextAppointments').getText(ast)+';exports.rows=nextAppointments;'),context);return Array.from(context.exports.rows,r=>r.g);
}
for(const profile of ['ADMIN','USER','BUSINESS']){
 test(profile+': future visits and overdue requests remain separate, with no implicit decisions',()=>{
  const elapsed=entry('elapsed'),future=entry('future',{time:'16:00'}),later=entry('later',{dateISO:'2030-01-08',time:'09:00'}),unresolved=[elapsed],before=JSON.stringify([elapsed,future,later]);
  const rows=nextRows({log:[later,elapsed,future],candidates:[elapsed],unresolved,profile});
  assert.deepEqual(rows.map(e=>e.id),['future','later']);assert.equal(rows[0],future);assert.equal(unresolved[0],elapsed);assert.equal(unresolved.length,1);assert.equal(JSON.stringify([elapsed,future,later]),before);
 });
 test(profile+': no future visits never suppresses or consumes the independent overdue source',()=>{
  const elapsed=entry('elapsed'),unresolved=[elapsed];assert.deepEqual(nextRows({log:[elapsed],unresolved,profile}),[]);assert.equal(unresolved.length,1);assert.equal(elapsed.estado,'aceptado');
 });
}
test('pending/done responses and client/provider perspective filters preserve the original future-visit rules',()=>{
 const cli=entry('go_booking_cli_one',{kind:'received',type:'GO_BOOKING',time:'16:00'}),prv=entry('go_booking_prv_one',{kind:'received',type:'GO_BOOKING',time:'16:00'}),deleted=entry('deleted',{time:'17:00',deleted:true}),cancelled=entry('cancelled',{time:'17:00',bookingStatus:'cancelada'});
 for(const [profile,expected]of [['USER',cli.id],['BUSINESS',prv.id]])assert.deepEqual(nextRows({log:[cli,prv,deleted,cancelled],profile}).map(e=>e.id),[expected]);
 for(const response of ['pending','done'])assert.deepEqual(nextRows({log:[cli],status:()=>response}),[]);assert.equal(cli.estado,'aceptado');
});
test('the independent completion UI still reuses the existing final-confirmation proposal workflow',()=>{
 const props=mounts[0].attributes.properties,proposal=props.find(p=>p.name?.getText(ast)==='onPropose').initializer.expression.body.getText(ast);
 for(const check of ['calFlow.open','onSave:r=>Alert.alert','assertTaskUser(scope.userId)','actionCompletion.active(scope)','repository.proposeChange','completionSchedule(latest)!==completionSchedule(entry)','sendSuggestChangeFromCal(r)'])assert.ok(proposal.includes(check),check);
 const pending=props.find(p=>p.name?.getText(ast)==='onPendingList').initializer.expression.getText(ast);assert.ok(pending.includes('setListFilter("pendiente")'));assert.ok(pending.includes('setListOpen(true)'));
});
