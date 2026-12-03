import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import path from 'node:path';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.resolve('react-dom/server')),React=require('react');
const root=fileURLToPath(new URL('../../../',import.meta.url)),dir=await mkdtemp(path.join(root,'.cache/go-print-web-qr-'));
after(()=>{if(!path.resolve(dir).startsWith(path.join(root,'.cache')+path.sep))throw Error('Unexpected test directory');return rm(dir,{recursive:true,force:true});});
await build({stdin:{contents:'export * from "./src/qr-links";export * from "./src/qr-camera";export * from "./src/qr";export * from "./src/order-access";export * from "./src/api";',resolveDir:path.join(root,'artifacts/go-print-web'),loader:'tsx'},outfile:path.join(dir,'qr.mjs'),bundle:true,platform:'node',format:'esm',jsx:'automatic',alias:{'@workspace/api-zod/go-print':path.join(root,'lib/api-zod/src/go-print/index.ts')},plugins:[{name:'single-react',setup(b){b.onResolve({filter:/^react(?:\/jsx-runtime)?$/},a=>({path:pathToFileURL(require.resolve(a.path)).href,external:true}));b.onResolve({filter:/^qrcode$/},()=>({path:pathToFileURL(createRequire(path.join(root,'artifacts/go-print-web/package.json')).resolve('qrcode')).href,external:true}));}}]});
const m=await import(pathToFileURL(path.join(dir,'qr.mjs')));
const qr=createRequire(path.join(root,'artifacts/go-print-web/package.json'))('qrcode');
const origin='https://print.example.invalid',business='11111111-1111-4111-8111-111111111111',order='22222222-2222-4222-8222-222222222222';
const grant={business,order,token:'a'.repeat(43),control:'b'.repeat(43),pickup:'ABCDEF1234567890',lang:'es'};
const render=(C,p)=>renderToStaticMarkup(React.createElement(C,p));
const settle=()=>new Promise(setImmediate);

function printRuntime(decode=async()=>{}) {
 const body={children:[],append(node){this.children.push(node);node.parent=this;}};
 const document={body,createElement(tag){return {tag,style:{},children:[],append(...nodes){this.children.push(...nodes);},remove(){this.parent.children.splice(this.parent.children.indexOf(this),1);},decode};}};
 return {document,openDialog(){}};
}
test('shop print sheet contains only the unchanged QR image, isolated from the application with physical margins',async()=>{
 const image='data:image/png;base64,AAAA',runtime=printRuntime();
 runtime.openDialog=()=>{const sheet=runtime.document.body.children[0];assert.equal(sheet.id,'go-shop-qr-print');assert.equal(sheet.style.display,'none');assert.deepEqual(sheet.children.map(n=>n.tag),['style','img']);assert.equal(sheet.children[1].src,image);
  const css=sheet.children[0].textContent;assert.match(css,/@media print/);assert.match(css,/body > :not\(#go-shop-qr-print\)/);assert.match(css,/padding: 15mm/);assert.match(css,/width: 80mm/);assert.match(css,/max-width: 100%/);
 };
 await m.printQrImage(image,runtime);assert.equal(runtime.document.body.children.length,0);
});
test('QR printing waits for image decoding, opens one dialog and cancellation returns no completion state',async()=>{
 let ready,calls=0;const runtime=printRuntime(()=>new Promise(resolve=>{ready=resolve;}));runtime.openDialog=()=>{calls++;};
 const printing=m.printQrImage('data:image/png;base64,AAAA',runtime);assert.equal(calls,0);ready();assert.equal(await printing,undefined);assert.equal(calls,1);assert.equal(runtime.document.body.children.length,0);
 const retry=printRuntime();retry.openDialog=()=>{calls++;};await m.printQrImage('data:image/png;base64,AAAA',retry);assert.equal(calls,2);
});
test('a QR image that cannot decode never opens a print dialog',async()=>{
 const runtime=printRuntime(async()=>{throw Error('decode failed');});runtime.openDialog=()=>assert.fail('Must not print an unavailable image');
 await assert.rejects(m.printQrImage('data:image/png;base64,AAAA',runtime),/decode failed/);assert.equal(runtime.document.body.children.length,0);
 await assert.rejects(m.printQrImage('https://external.invalid/image.png',runtime),/QR_IMAGE_REQUIRED/);
});

test('the same shop reference has one canonical public URL and no registration or secret',()=>{
 const url=m.shopQrLink(origin,'test-shop');assert.equal(url,origin+'/imprimir/test-shop');assert.deepEqual(m.parsePrintQr(url,origin),{kind:'shop',slug:'test-shop'});
});
test('private order QR preserves only its existing read grant; personal references require identity instead',()=>{
 const url=m.orderQrLink(grant,origin,'test-shop'),ref=m.parsePrintQr(url,origin);assert.deepEqual(ref,{kind:'order',slug:'test-shop',business,order,token:grant.token});
 assert.ok(!url.includes(grant.control)&&!url.includes(grant.pickup));
 const personal=m.parsePrintQr(m.orderQrLink({business,order,lang:'es'},origin,'test-shop'),origin);assert.equal(personal.token,undefined);assert.equal(personal.order,order);
 assert.equal(m.parsePrivateLink(new URL(m.qrDestination(personal,origin,'es')).hash).token,undefined);
});
test('legacy management links are recognized but their control and pickup secrets are never forwarded by the reader',()=>{
 const value=m.privateLink(grant,origin,'test-shop');assert.deepEqual(m.parsePrintQr(value,origin),{kind:'order',slug:'test-shop',business,order,token:grant.token});
});
test('untrusted origins, executable URLs, duplicate fragments and non-GO payloads never navigate',()=>{
 const good=m.orderQrLink(grant,origin,'test-shop');
 for(const value of ['javascript:alert(1)','https://evil.invalid/imprimir/test-shop',origin+'/imprimir/cuenta',origin+'/imprimir/test-shop?redirect=https://evil.invalid',good+'&token=other',good+'&unknown=1',origin+'/imprimir/test-shop#business='+business+'&order='+order,JSON.stringify({go_print_pickup:1,business,code:grant.pickup})])assert.throws(()=>m.parsePrintQr(value,origin),e=>e.code==='INVALID_PRINT_QR');
});
test('professional navigation strips the guest grant and requires an authenticated panel route',()=>{
 const ref=m.parsePrintQr(m.orderQrLink(grant,origin,'test-shop'),origin),url=new URL(m.qrDestination(ref,origin,'es',true));assert.equal(url.pathname,'/imprimir/test-shop/panel');assert.equal(new URLSearchParams(url.hash.slice(1)).get('account'),'1');assert.ok(!url.href.includes(grant.token));
});
test('server resolution is mandatory; old HTML servers and mismatched order responses fail closed',async()=>{
 const ref={kind:'order',slug:'test-shop',business,order,token:grant.token};let posted;
 const valid=await m.resolvePrintQr(ref,'staff',async(p,init)=>{posted={p,body:JSON.parse(init.body)};return {kind:'order',slug:'test-shop',business,order};});assert.equal(valid.order,order);assert.equal(posted.body.reference.token,undefined);assert.equal(posted.p,'/api/go-print/qr/resolve');
 for(const value of [null,'<!doctype html>',{kind:'order',slug:'other',business,order}])await assert.rejects(m.resolvePrintQr(ref,'client',async()=>value),e=>e.code==='PRINT_QR_NOT_CONFIGURED');
});
test('a personal session never replaces explicit professional credentials when scanning',()=>{
 m.setPersonalOrderIdentity(business,'personal-session');
 try {assert.equal(m.personalOrderHeaders('/api/go-print/qr/resolve',{Authorization:'Bearer staff-session'}).get('Authorization'),'Bearer staff-session');assert.equal(m.personalOrderHeaders('/api/go-print/qr/resolve').get('Authorization'),'Bearer personal-session');}
 finally{m.setPersonalOrderIdentity(null,null);}
});
test('a QR response completing after a change of personal identity cannot open the former account order',async()=>{
 const original=globalThis.fetch;let finish;globalThis.fetch=()=>new Promise(r=>{finish=r;});m.setPersonalOrderIdentity(business,'old');
 try{const pending=m.request('/api/go-print/qr/resolve',m.json({}));m.setPersonalOrderIdentity(order,'new');finish(Response.json({kind:'order',slug:'private',business,order}));await assert.rejects(pending,e=>e.code==='ACCOUNT_SESSION_CHANGED');}
 finally{globalThis.fetch=original;m.setPersonalOrderIdentity(null,null);}
});
test('generated QR pixels are actually decoded locally by jsQR',async()=>{
 const value=m.orderQrLink(grant,origin,'test-shop'),matrix=qr.create(value,{errorCorrectionLevel:'M'}).modules,scale=5,margin=4,size=(matrix.size+2*margin)*scale,data=new Uint8ClampedArray(size*size*4).fill(255);
 for(let y=0;y<matrix.size;y++)for(let x=0;x<matrix.size;x++)if(matrix.get(y,x))for(let dy=0;dy<scale;dy++)for(let dx=0;dx<scale;dx++){const i=(((y+margin)*scale+dy)*size+(x+margin)*scale+dx)*4;data[i]=data[i+1]=data[i+2]=0;}
 assert.equal(await m.decodeQrPixels(data,size,size),value);
});
function camera(overrides={}){
 const callbacks=[],values=[],errors=[],cancelled=[];let stopped=0,requests=0;
 const stream={getTracks:()=>[{stop(){stopped++;}}]},video={srcObject:null,readyState:2,play:async()=>{}};
 const runtime={secure:true,media:{async getUserMedia(options){requests++;assert.equal(options.audio,false);return stream;}},frame:()=>origin+'/imprimir/test-shop',schedule(fn){callbacks.push(fn);return callbacks.length;},cancel(id){cancelled.push(id);},...overrides};
 const stop=m.startQrCamera(video,v=>values.push(v),e=>errors.push(e),runtime);
 return {callbacks,values,errors,cancelled,video,stop,stream,get stopped(){return stopped;},get requests(){return requests;}};
}
test('camera is requested only on reader activation, decodes once and stops every track on success',async()=>{
 const c=camera();await settle();assert.equal(c.requests,1);assert.equal(c.callbacks.length,1);await c.callbacks[0](200);await c.callbacks[0](400);c.stop();assert.equal(c.values.length,1);assert.equal(c.stopped,1);assert.equal(c.video.srcObject,null);
});
test('denied, missing and insecure cameras produce useful errors without repeated permission prompts',async()=>{
 for(const overrides of [{secure:false},{media:undefined},{media:{async getUserMedia(){throw Object.assign(Error(),{name:'NotAllowedError'});}}}]){const c=camera(overrides);await settle();assert.equal(c.values.length,0);assert.equal(c.errors.length,1);assert.ok(m.qrCameraMessage(c.errors[0],'es').length>0);c.stop();}
});
test('closing an insecure browser reader preserves the Window receiver of native frame APIs',async()=>{
 const names=['window','navigator','isSecureContext','requestAnimationFrame','cancelAnimationFrame'],original=new Map(names.map(n=>[n,Object.getOwnPropertyDescriptor(globalThis,n)]));let cancelled=0;
 const browser={requestAnimationFrame(){assert.equal(this,browser);return 1;},cancelAnimationFrame(){assert.equal(this,browser);cancelled++;}};
 try{
  for(const [name,value] of Object.entries({window:browser,navigator:{mediaDevices:undefined},isSecureContext:false,requestAnimationFrame:browser.requestAnimationFrame,cancelAnimationFrame:browser.cancelAnimationFrame}))Object.defineProperty(globalThis,name,{value,configurable:true});
  const stop=m.startQrCamera({srcObject:null},()=>assert.fail('Insecure camera cannot scan'),()=>{});await settle();assert.doesNotThrow(stop);assert.equal(cancelled,1);
 }finally{for(const name of names){const descriptor=original.get(name);if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}}
});
test('closing the reader while permission is pending immediately stops a late stream',async()=>{
 let permit;const c=camera({media:{getUserMedia:()=>new Promise(r=>{permit=r;})}});c.stop();permit(c.stream);await settle();assert.equal(c.stopped,1);assert.equal(c.callbacks.length,0);assert.equal(c.values.length,0);
});
test('closing an active reader or video failure releases the camera without submitting an order',async()=>{
 const c=camera();await settle();c.stop();c.callbacks[0](200);assert.equal(c.stopped,1);assert.equal(c.values.length,0);
 const failed=camera();failed.video.play=async()=>{throw Object.assign(Error(),{name:'NotReadableError'});};await settle();assert.deepEqual(failed.errors,['NotReadableError']);assert.equal(failed.stopped,1);
});
test('a decoder completing after close cannot navigate or deliver a second scan',async()=>{
 let decoded;const c=camera({frame:()=>new Promise(r=>{decoded=r;})});await settle();const frame=c.callbacks[0](200);c.stop();decoded(origin+'/imprimir/test-shop');await frame;assert.equal(c.values.length,0);assert.equal(c.stopped,1);
});
test('client and staff use the same accessible reader with no manual code fields or automatic collection confirmation',()=>{
 for(const audience of ['client','staff'])for(const lang of ['es','en']){
  const html=render(m.QrReader,{audience,lang,onRead:async()=>{},onClose(){}});assert.match(html,/role="dialog"/);assert.match(html,/<video/);assert.match(html,/floating-navigation/);assert.doesNotMatch(html,/<input|textarea|token=|Confirmar recogida|Entregado/);
 }
});
test('private access revocation is a separate professional action and never runs on display',()=>{
 const html=render(m.QrAccessControl,{lang:'es',onRevoke:()=>assert.fail('Display must not revoke any access')});assert.match(html,/Revocar QR y enlaces/);assert.doesNotMatch(html,/Confirmar revocación|revocados|<input/);
});
