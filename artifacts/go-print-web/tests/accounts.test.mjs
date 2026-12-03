import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import path from 'node:path';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.resolve('react-dom/server')),React=require('react');
const root=fileURLToPath(new URL('../../../',import.meta.url)),dir=await mkdtemp(path.join(root,'.cache/go-print-web-accounts-'));
after(()=>rm(dir,{recursive:true,force:true}));
await build({stdin:{contents:'export * from "./src/accounts";export * from "./src/api";export * from "./src/orbit-model";export * from "../../lib/api-zod/src/go-print/accounts";',resolveDir:path.join(root,'artifacts/go-print-web'),loader:'tsx'},outfile:path.join(dir,'accounts.mjs'),bundle:true,platform:'node',format:'esm',jsx:'automatic',alias:{'@workspace/api-zod/go-print':path.join(root,'lib/api-zod/src/go-print/index.ts')},plugins:[{name:'single-react',setup(b){b.onResolve({filter:/^react(?:\/jsx-runtime)?$/},a=>({path:pathToFileURL(require.resolve(a.path)).href,external:true}));b.onResolve({filter:/^qrcode$/},()=>({path:pathToFileURL(createRequire(path.join(root,'artifacts/go-print-web/package.json')).resolve('qrcode')).href,external:true}));}}]});
const m=await import(pathToFileURL(path.join(dir,'accounts.mjs')));
const render=(C,p)=>renderToStaticMarkup(React.createElement(C,p));
const id='11111111-1111-4111-8111-111111111111';
const controller={user:null,capabilities:{accounts:false,registration:false,recovery:false},send(){throw Error('SSR must not contact Auth');}};
test('an older server returning HTML, null or malformed capabilities cannot blank the guest application or enable accounts',()=>{
 for(const value of [null,undefined,'<!doctype html>',{accounts:'true'},{registration:true}])assert.deepEqual(m.accountCapabilities(value),{accounts:false,registration:false,recovery:false});
 assert.deepEqual(m.accountCapabilities({accounts:true,registration:false,recovery:false}),{accounts:true,registration:false,recovery:false});
});
test('professional registration remains distinct from access and never exposes administrative settings before authorization',()=>{
 const tree=m.staffOrbitTree(false);assert.deepEqual(tree.children.map(n=>n.id),['login','register']);assert.doesNotMatch(JSON.stringify(tree),/"(?:products|printers|tariffs|shop)"/);
});
test('unconfigured account UI says registration cannot complete and cannot submit, without faking verified mail',()=>{
 for(const professional of [false,true])for(const lang of ['es','en']){
  const html=render(m.AccountWorkspace,{lang,professional,controller,onClose(){}});assert.match(html,/type="email"/);assert.match(html,/minLength="12"/);assert.match(html,/disabled=""/);assert.match(html,/floating-navigation/);assert.doesNotMatch(html,/verified="true"|Cuenta creada|Account created|token=|type="file"/);
 }
});
test('registration schemas reject invalid addresses, weak passwords and client-supplied roles or company approvals',()=>{
 const good={email:'test@example.invalid',password:'test-only-password',full_name:'Synthetic',kind:'customer'};
 assert.equal(m.printAccountRegistrationSchema.safeParse(good).success,true);
 for(const data of [{...good,email:'invalid'},{...good,password:'short'},{...good,role:'admin'},{...good,verified:true}])assert.equal(m.printAccountRegistrationSchema.safeParse(data).success,false);
 assert.equal(m.printEnrollmentSchema.safeParse({legal_name:'Test',tax_id:'FAKE',address:'Test',owner_id:id}).success,false);
});
test('auth return parsing is separate from guest private links and never treats mail links as company approval',()=>{
 assert.equal(m.parseAccountReturn('#business='+id+'&order='+id+'&token='+'a'.repeat(43)),null);
 assert.deepEqual(m.parseAccountReturn('#error_code=expired'),{invalid:true});
 assert.deepEqual(m.parseAccountReturn('#type=signup&access_token=secret&refresh_token=refresh'),{});
 const state={received:'a'.repeat(43),expected:'a'.repeat(43),expires:200,now:100};
 assert.deepEqual(m.parseAccountReturn('#type=recovery&access_token=secret&refresh_token=refresh',state),{recovery:{access_token:'secret',refresh_token:'refresh'}});
 for(const context of [undefined,{...state,received:'b'.repeat(43)},{...state,expires:99},{...state,expires:NaN},{...state,expires:Infinity},{...state,expires:'future'}])assert.deepEqual(m.parseAccountReturn('#type=recovery&access_token=secret&refresh_token=refresh',context),{invalid:true});
 assert.deepEqual(m.parseAccountReturn('#type=recovery&access_token=secret'),{invalid:true});
});
test('one personal identity is attached only to own-origin creation commands across different shops',()=>{
 m.setPersonalOrderIdentity(id,'personal-access');
 for(const business of [id,'22222222-2222-4222-8222-222222222222'])for(const route of ['orders','pricing/orders','immediate/drafts'])assert.equal(m.personalOrderHeaders(`/api/go-print/businesses/${business}/${route}`).get('Authorization'),'Bearer personal-access');
 for(const path of ['https://untrusted.invalid/api/go-print/businesses/'+id+'/orders','/api/go-print/shops/test','/api/supabase/auth/login'])assert.equal(m.personalOrderHeaders(path).has('Authorization'),false);
 m.setPersonalOrderIdentity(null,null);assert.equal(m.personalOrderHeaders(`/api/go-print/businesses/${id}/orders`).has('Authorization'),false);
});
test('responses completing after an account change cannot repopulate previous personal or order data',async()=>{
 const original=globalThis.fetch;let finish;
 globalThis.fetch=()=>new Promise(resolve=>{finish=resolve;});m.setPersonalOrderIdentity(id,'old');
 try{const pending=m.request('/api/go-print/accounts/orders');m.setPersonalOrderIdentity('22222222-2222-4222-8222-222222222222','new');finish(Response.json({orders:[{private:true}]}));await assert.rejects(pending,e=>e.code==='ACCOUNT_SESSION_CHANGED');}
 finally{globalThis.fetch=original;m.setPersonalOrderIdentity(null,null);}
});
test('deleted originals have metadata only and never produce download or reuse controls',()=>{
 const html=render(m.PersonalOrderDetails,{lang:'es',row:{id,business_id:id,shop_name:'Synthetic print shop',order:{status:'entregado',created_at:'2026-10-18T10:00:00Z',copies:2,options_snapshot:{paper_size:'A4',color_mode:'black_white',sides:'single'},requested_deadline_at:null,confirmed_deadline_at:null,price_minor:100,currency:'EUR'},configuration:null,documents:[{id,original_name:'Blank.pdf',status:'deleted',retained:false}]}});
 assert.match(html,/Documento eliminado o caducado/);assert.match(html,/A4/);assert.doesNotMatch(html,/<a |<img|<iframe|Descargar|Reutilizar|storage_key/);
});
