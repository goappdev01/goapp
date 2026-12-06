// ISOLATED TEST REPOSITORY ONLY. Never imported by production/mobile code.
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import * as contract from '../../../../lib/api-zod/src/pickup.ts';
export {contract};
const require=createRequire(import.meta.url),ts=require('typescript');
export function loadTs(url,imports={}){
 const module={exports:{}};const code=ts.transpileModule(readFileSync(url,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 vm.runInNewContext(code,{module,exports:module.exports,structuredClone,Date,JSON,URL,URLSearchParams,process:{env:{}},console,require:name=>name in imports?imports[name]:name==='@workspace/api-zod'?contract:require(name)});return module.exports;
}
export const {createPickupService}=loadTs(new URL('../../src/lib/pickupService.ts',import.meta.url));
export const customer={userId:'synthetic-customer',businessScopes:[]},merchant={userId:'synthetic-merchant',businessScopes:[{businessId:'synthetic-shop',branchId:'synthetic-branch'}]};
export const stranger={userId:'synthetic-stranger',businessScopes:[{businessId:'another-shop',branchId:'other-branch'}]};
export const now='2026-12-05T08:00:00.000Z';
export const config=()=>({version:1,businessId:'synthetic-shop',branchId:'synthetic-branch',revision:1,enabled:true,categories:['pescaderia','carniceria'],timezone:'Europe/Madrid',freeText:true,minimumLeadMinutes:30,windows:[{weekday:6,from:'10:00',to:'14:00',capacity:2}]});
export const business=()=>({id:'synthetic-shop',branchId:'synthetic-branch',name:'FIXTURE · Comercio sintético',location:'LOCALIDAD SINTÉTICA',config:config(),openingHours:[{weekday:6,from:'09:00',to:'15:00'}],products:[{id:'fish',businessId:'synthetic-shop',title:'Producto de prueba',active:true,unit:'kg',priceMinor:325}]});
export const draft=()=>({version:1,businessId:'synthetic-shop',branchId:'synthetic-branch',lines:[{id:'line-1',title:'Producto libre',quantity:'1,5',unit:'kg',approximate:true,preparation:'En filetes'}],window:{startsAt:'2026-12-05T10:00:00.000Z',endsAt:'2026-12-05T10:30:00.000Z'},notes:'Solo datos sintéticos',maxBudgetMinor:1000,currency:'EUR'});
export function fixture({capacity=2,initialBusiness=business()}={}){
 let state={business:structuredClone(initialBusiness),orders:[],usuals:[],projections:[]};state.business.config.windows[0].capacity=capacity;
 const keys=new Map();let queue=Promise.resolve(),writes=0,failCommit=false;
 const tx=s=>({businesses:async()=>[s.business],business:async(id,branch)=>s.business.id===id&&s.business.branchId===branch?s.business:null,
  orders:async()=>s.orders,order:async id=>s.orders.find(o=>o.id===id)??null,activeOrders:async()=>s.orders,
  save:async value=>{s.orders=s.orders.filter(o=>o.id!==value.id);s.orders.push(value);},saveConfig:async value=>{s.business.config=value;},
  usuals:async()=>s.usuals,saveUsual:async u=>{s.usuals=s.usuals.filter(v=>v.id!==u.id);s.usuals.push(u);},
  project:async(value,revision)=>{const key=value.sourceId+':'+revision;if(!s.projections.some(p=>p.key===key))s.projections.push({key,value});}});
 const repository={actor:async()=>customer,read:async(actor,work)=>work(tx(structuredClone(state))),
  transact(actor,key,fp,work){const job=queue.then(async()=>{const scoped=actor.userId+':'+key,prior=keys.get(scoped);if(prior){if(prior.fp!==fp)throw new contract.PickupError('IDEMPOTENCY_CONFLICT','La operación ya tiene otras condiciones.');return structuredClone(prior.result);}
   const next=structuredClone(state),result=await work(tx(next));if(failCommit){failCommit=false;throw Error('ISOLATED_COMMIT_FAILURE');}state=next;keys.set(scoped,{fp,result:structuredClone(result)});writes++;return structuredClone(result);});queue=job.catch(()=>{});return job;}};
 const service=createPickupService(repository,()=>now);
 let n=0;const create=(d=draft(),id='order-'+(++n),key='create-'+id)=>service.execute(customer,{type:'create',requestId:key,orderId:id,draft:d,confirmed:true});
 const action=(order,command,actor=merchant,key='action-'+(++n))=>service.execute(actor,{type:'action',requestId:key,orderId:order.id,expectedRevision:order.revision,command});
 return{repository,service,create,action,get state(){return structuredClone(state);},get writes(){return writes;},failNextCommit(){failCommit=true;}};
}
