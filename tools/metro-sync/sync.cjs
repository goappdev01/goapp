/** Standalone Metro checkout updater. No factory, production API, deployments or remote writes. */
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const {git,writeBuildInfo}=require('./build-info.cjs');
const shaPattern=/^[a-f0-9]{40}$/;
const normalized=text=>text.replace(/\r\n/g,'\n');
function run(root,args){const output=cp.execFileSync(process.env.GO_SYNC_GIT||'git',args,{cwd:root,encoding:'utf8',timeout:60000,maxBuffer:16*1024*1024,windowsHide:true,stdio:['ignore','pipe','pipe']});return args[0]==='show'?output:output.replace(/[\r\n]+$/,'');}
function ancestor(root,from,to){try{run(root,['merge-base','--is-ancestor',from,to]);return true;}catch{return false;}}
function clean(root){
 const changes=run(root,['status','--porcelain=v1','-uall']).split(/\r?\n/).filter(Boolean);
 return changes.every(line=>line.slice(3)==='artifacts/go-app-mobile/expo-env.d.ts'&&normalized(fs.readFileSync(path.join(root,line.slice(3)),'utf8')).trim()===normalized(run(root,['show','HEAD:'+line.slice(3)])).trim());
}
function plan(root,mode,target){
 const head=git(root,'rev-parse','HEAD');if(!clean(root))return {state:'local_changes',head,target};
 if(head===target)return {state:'current',head,target};
 if(mode==='development'&&ancestor(root,target,head))return {state:'development_ahead',head,target};
 if(!ancestor(root,head,target))return {state:'integration_required',head,target};
 return {state:'fast_forward',head,target};
}
const dependencyPaths=['pnpm-lock.yaml','pnpm-workspace.yaml','package.json','artifacts/go-app-mobile/package.json'];
function dependencyChange(root,from,to){return !!run(root,['diff','--name-only',from,to,'--',...dependencyPaths]);}
function acquire(file){
 fs.mkdirSync(path.dirname(file),{recursive:true});
 try{const fd=fs.openSync(file,'wx');fs.writeFileSync(fd,JSON.stringify({pid:process.pid}));fs.closeSync(fd);}catch(error){
  if(error.code!=='EEXIST')throw error;
  const pid=JSON.parse(fs.readFileSync(file,'utf8')).pid;let alive=true;try{process.kill(pid,0);}catch(e){if(e.code==='ESRCH')alive=false;}
  if(alive)throw Error('SYNC_ALREADY_RUNNING');fs.renameSync(file,file+'.stale-'+Date.now());return acquire(file);
 }
 return()=>{const owner=JSON.parse(fs.readFileSync(file,'utf8'));if(owner.pid===process.pid)fs.unlinkSync(file);};
}
async function request(url){const response=await fetch(url,{headers:{'expo-platform':'ios','expo-protocol-version':'0',accept:'application/expo+json'},signal:AbortSignal.timeout(90000)});if(!response.ok)throw Error('HTTP_'+response.status);return response;}
async function verify(target,head){
 const origin='http://'+target.host+':'+target.port;
 const manifest=await(await request(origin+'/')).json();
 const bundleURL=new URL(manifest.launchAsset.url);if(bundleURL.origin!==origin)throw Error('UNEXPECTED_BUNDLE_ORIGIN');
 const internalRoot=manifest.extra?.expoClient?._internal?.projectRoot;
 if(internalRoot&&path.resolve(internalRoot)!==path.resolve(target.workspace,'artifacts/go-app-mobile'))throw Error('WRONG_METRO_CHECKOUT');
 const bundle=await(await request(bundleURL)).text(),mapURL=[...bundle.matchAll(/^\/\/# sourceMappingURL=(.+)$/gm)].at(-1)?.[1]?.trim();
 if(!mapURL||new URL(mapURL).origin!==origin)throw Error('SOURCE_MAP_UNAVAILABLE');
 const map=await(await request(mapURL)).json(),sources=new Map();
 const collect=m=>{for(const section of m.sections??[])collect(section.map);for(let n=0;n<(m.sources??[]).length;n++)if(m.sourcesContent?.[n])sources.set(m.sources[n].replaceAll('\\','/'),m.sourcesContent[n]);};collect(map);
 const find=file=>[...sources].find(([name])=>name.endsWith('/'+file)||name===file)?.[1];
 const files=target.verifyPaths??['app/index.tsx','components/espacios/SpaceCapturePanel.tsx','components/empresa/EmpresaConfigScreen.tsx'];
 const deferredProofs=[];
 for(const file of target.deferredPaths??[]){
  if(!files.includes(file)||!/^([A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.tsx?$/.test(file))throw Error('INVALID_DEFERRED_SOURCE');
  if(find(file)!==undefined)continue;
  const entry=origin+'/artifacts/go-app-mobile/'+file.replace(/\.tsx?$/,'.bundle')+'?platform=ios&dev=true&minify=false&runModule=false&modulesOnly=true';
  const deferredBundle=await(await request(entry)).text();
  const deferredMapURL=[...deferredBundle.matchAll(/^\/\/# sourceMappingURL=(.+)$/gm)].at(-1)?.[1]?.trim();
  if(!deferredMapURL||new URL(deferredMapURL).origin!==origin)throw Error('DEFERRED_SOURCE_MAP_UNAVAILABLE');
  const deferredMap=await(await request(deferredMapURL)).json();let content;
  const collectDeferred=m=>{for(const section of m.sections??[])collectDeferred(section.map);for(let n=0;n<(m.sources??[]).length;n++){const name=m.sources[n].replaceAll('\\','/');if(name===file||name.endsWith('/'+file))content=m.sourcesContent?.[n];}};
  collectDeferred(deferredMap);if(typeof content==='string')sources.set(file,content);
  deferredProofs.push({file,bundleSha256:crypto.createHash('sha256').update(deferredBundle).digest('hex')});
 }

 const checks=files.map(file=>({file,exact:normalized(find(file)??'')===normalized(run(target.workspace,['show',head+':artifacts/go-app-mobile/'+file]))}));
 if(checks.some(check=>!check.exact))throw Object.assign(Error('STALE_BUNDLE_SOURCES'),{mismatches:checks.filter(c=>!c.exact).map(c=>c.file)});
 const stamp=find('lib/__generated__/goBuildInfo.js');
 if(!stamp||!stamp.includes('"sha":"'+head+'"'))throw Error('STALE_JS_VERSION');
 const server=await(await request(origin+'/__go/version')).json();if(server.sha!==head||server.dirty)throw Error('SERVER_VERSION_MISMATCH');
 const api=publicEnvironment(path.join(target.workspace,'artifacts/go-app-mobile')).EXPO_PUBLIC_API_URL;
 const apiSha256=crypto.createHash('sha256').update(api).digest('hex');
 if(!stamp.includes('\"apiSha256\":\"'+apiSha256+'\"')||server.apiSha256!==apiSha256)throw Error('STALE_JS_API_CONFIGURATION');
 if(!bundle.includes(api))throw Error('API_CONFIGURATION_MISSING');
 return{head,manifestStatus:200,bundleStatus:200,bundleSha256:crypto.createHash('sha256').update(bundle).digest('hex'),checkedSources:checks,deferredProofs,jsVersion:head,serverVersion:server.sha,apiSha256,verifiedAt:new Date().toISOString()};
}
function publicEnvironment(mobile){
 // Read only already-public, authorized destinations; never copy secrets or log dotenv content.
 const env={...process.env,NODE_USE_SYSTEM_CA:'1'};let api=env.EXPO_PUBLIC_API_URL;
 for(const name of ['.env.development.local','.env.local','.env.development','.env']){const file=path.join(mobile,name);if(!fs.existsSync(file))continue;
  for(const line of fs.readFileSync(file,'utf8').split(/\r?\n/)){const match=line.match(/^\s*(EXPO_PUBLIC_API_URL|EXPO_PUBLIC_GO_BRIDGE_URL)\s*=\s*["']?([^"'\r\n]+?)["']?\s*$/);if(match){if(match[1]==='EXPO_PUBLIC_API_URL'&&!api)api=match[2];else if(match[1]==='EXPO_PUBLIC_GO_BRIDGE_URL'&&!env[match[1]])env[match[1]]=match[2];}}
 }
 let destination;try{destination=new URL(api);}catch{throw Error('AUTHORIZED_DEV_API_CONFIGURATION_REQUIRED');}
 if(!['https:','http:'].includes(destination.protocol)||destination.username||destination.password||destination.search||destination.hash)throw Error('INVALID_DEV_API_CONFIGURATION');
 env.EXPO_PUBLIC_API_URL=api;
 return env;
}
function developmentEnvironment(mobile,host){
 const env={...publicEnvironment(mobile),REACT_NATIVE_PACKAGER_HOSTNAME:host};
 // Expo CI mode disables file watching: a new Git SHA would keep old transforms.
 delete env.CI;return env;
}

function validateTarget(target){
 if(![8088,8089,8090].includes(target.port)||!['tracking','development','published'].includes(target.mode)
  ||target.environment!=='development'||target.referenceBranch!=='desarrollo'
  ||!(target.branch==='desarrollo'||/^codex\/[A-Za-z0-9._/-]+$/.test(target.branch??''))
  ||target.mode==='published'&&!/^origin\/codex\/[A-Za-z0-9._/-]+$/.test(target.publishedRef??''))throw Error('DEV_TARGET_REQUIRED');
}
function assertDevelopmentCheckout(target){
 validateTarget(target);
 if(git(target.workspace,'branch','--show-current')!==target.branch)throw Error('UNEXPECTED_BRANCH');
 if(!ancestor(target.workspace,'origin/desarrollo','HEAD')&&!ancestor(target.workspace,'HEAD','origin/desarrollo'))throw Error('INTEGRATION_REQUIRED');
 if(target.mode==='published'&&git(target.workspace,'rev-parse','HEAD')!==git(target.workspace,'rev-parse',target.publishedRef))throw Error('PUBLISHED_REFERENCE_REQUIRED');
}

async function start(target,stateDir){
 const busy=await new Promise(resolve=>{const socket=require('node:net').connect({host:'127.0.0.1',port:target.port});const done=value=>{socket.destroy();resolve(value);};socket.setTimeout(800,()=>done(false));socket.once('connect',()=>done(true));socket.once('error',()=>done(false));});
 if(busy)throw Error('METRO_PORT_ALREADY_ACTIVE');
 assertDevelopmentCheckout(target);
 const mobile=path.join(target.workspace,'artifacts/go-app-mobile'),cli=path.join(mobile,'node_modules/expo/bin/cli');if(!fs.existsSync(cli))throw Error('DEPENDENCIES_REQUIRED');
 const log=fs.openSync(path.join(stateDir,'metro-'+target.port+'.log'),'a');
 const nodeFlags=process.allowedNodeEnvironmentFlags.has('--use-system-ca')?['--use-system-ca']:[];
 const metroEnvironment={...developmentEnvironment(mobile,target.host),RCT_METRO_PORT:String(target.port)};
 const child=cp.spawn(process.execPath,[...nodeFlags,cli,'start','--lan','--port',String(target.port),'--clear'],{cwd:mobile,env:metroEnvironment,windowsHide:true,detached:true,stdio:['ignore',log,log]});
 child.unref();fs.closeSync(log);return child.pid;
}
function statusFile(dir,port){return path.join(dir,'metro-'+port+'-status.json');}
function save(dir,port,value){fs.writeFileSync(statusFile(dir,port),JSON.stringify(value,null,2));}
async function syncTarget(target,dir,{allowDependencies=false,verifyOnly=false}={}){
 validateTarget(target);
 const remote=git(target.workspace,'remote','get-url','origin');if(!/github\.com[/:]goappdev01\/goapp(?:\.git)?$/.test(remote))throw Error('UNEXPECTED_REPOSITORY');
 const branch=git(target.workspace,'rev-parse','--abbrev-ref','HEAD');if(branch!==target.branch)throw Error('UNEXPECTED_BRANCH');
 let before={};try{before=JSON.parse(fs.readFileSync(statusFile(dir,target.port),'utf8'));}catch{}
 if(!verifyOnly)run(target.workspace,['fetch','--no-tags','origin','desarrollo']);
 if(!verifyOnly&&target.mode==='published')run(target.workspace,['fetch','--no-tags','origin',target.publishedRef.slice(7)]);
 const reference=git(target.workspace,'rev-parse',target.mode==='published'?target.publishedRef:'origin/desarrollo');
 if(target.mode==='published'&&!ancestor(target.workspace,'origin/desarrollo',reference))throw Error('PUBLISHED_DEVELOPMENT_BASE_REQUIRED');if(!shaPattern.test(reference))throw Error('INVALID_DEVELOPMENT_REFERENCE');
 const decision=plan(target.workspace,target.mode,reference);
 if(!['fast_forward','current','development_ahead'].includes(decision.state)){save(dir,target.port,decision);return decision;}
 if(decision.state==='fast_forward'){
  if(verifyOnly)throw Error('CHECKOUT_BEHIND_DEVELOPMENT');
  if(dependencyChange(target.workspace,decision.head,reference)&&!allowDependencies){const blocked={...decision,state:'dependencies_required'};save(dir,target.port,blocked);return blocked;}
  if(git(target.workspace,'rev-parse','HEAD')!==decision.head||!clean(target.workspace))throw Error('CONCURRENT_CHANGES');
  run(target.workspace,['update-ref','refs/teso-metro-checkpoints/'+target.port+'/'+Date.now(),decision.head]);
  run(target.workspace,['merge','--ff-only',reference]);
 }
 const head=git(target.workspace,'rev-parse','HEAD');
 const apiSha256=crypto.createHash('sha256').update(publicEnvironment(path.join(target.workspace,'artifacts/go-app-mobile')).EXPO_PUBLIC_API_URL).digest('hex');
 // No package installs or implicit process kills. A required restart is an explicit managed operation.
 if(before.head===head&&before.proof?.apiSha256===apiSha256&&!verifyOnly){
  const server=await(await request('http://'+target.host+':'+target.port+'/__go/version')).json();
  if(server.sha!==head||server.dirty||server.apiSha256!==apiSha256)throw Error('SERVER_VERSION_MISMATCH');return before;
 }
 const proof=await verify(target,head),result={state:'verified',head,reference,referenceBranch:'desarrollo',mode:target.mode,proof};save(dir,target.port,result);return result;
}
async function main(){
 const args=process.argv.slice(2),at=flag=>args[args.indexOf(flag)+1];if(!args.includes('--config'))throw Error('CONFIG_REQUIRED');
 const configFile=path.resolve(at('--config')),config=JSON.parse(fs.readFileSync(configFile,'utf8')),dir=path.dirname(configFile);
 if(config.gitExecutable){if(!fs.existsSync(config.gitExecutable))throw Error('GIT_EXECUTABLE_MISSING');process.env.GO_SYNC_GIT=config.gitExecutable;}
 const release=acquire(path.join(dir,'sync.lock'));process.once('exit',release);
 const targets=config.targets.filter(t=>!args.includes('--port')||t.port===Number(at('--port')));
 targets.forEach(validateTarget);
 if(args.includes('--start')){for(const target of targets){const pid=await start(target,dir);save(dir,target.port,{state:'starting',pid,head:git(target.workspace,'rev-parse','HEAD')});console.log(JSON.stringify({port:target.port,state:'starting',pid}));}return;}
 // Explicit local opt-in. Reuse the official start guard: occupied ports are
 // never killed or replaced. Checkout updates still pass syncTarget's guards.
 if(args.includes('--watch')&&config.startMissingMetros===true){
  const starts=await Promise.allSettled(targets.map(async target=>{
   try{const pid=await start(target,dir);save(dir,target.port,{state:'starting',pid,head:git(target.workspace,'rev-parse','HEAD')});console.log(JSON.stringify({port:target.port,state:'starting',pid}));}
   catch(error){if(error.message!=='METRO_PORT_ALREADY_ACTIVE')throw error;}
  }));
  for(let n=0;n<starts.length;n++)if(starts[n].status==='rejected'){
   const error=starts[n].reason;save(dir,targets[n].port,{state:'blocked',reason:/^[A-Z_0-9]+$/.test(error.message)?error.message:'METRO_START_FAILED',time:new Date().toISOString()});
  }
 }
 const once=async()=>{for(const target of targets){try{const result=await syncTarget(target,dir,{allowDependencies:args.includes('--allow-dependency-update'),verifyOnly:args.includes('--verify-only')});console.log(JSON.stringify({port:target.port,state:result.state,head:result.head,reference:result.reference}));if(result.state!=='verified'&&!args.includes('--watch'))process.exitCode=1;}catch(error){const detail=error.code??error.cause?.code;const code=/^[A-Z_0-9]+$/.test(error.message)?error.message:/^[A-Z_0-9]+$/.test(detail??'')?'SYNC_'+detail:'SYNC_FAILED';save(dir,target.port,{state:'blocked',reason:code,files:error.mismatches,time:new Date().toISOString()});console.log(JSON.stringify({port:target.port,state:'blocked',reason:code}));if(!args.includes('--watch'))process.exitCode=1;}}};
 do{await once();if(!args.includes('--watch'))break;await new Promise(r=>setTimeout(r,Math.max(30000,config.intervalMs??60000)));}while(true);
}
module.exports={plan,clean,ancestor,dependencyChange,acquire,verify,syncTarget,start,publicEnvironment,validateTarget};
if(require.main===module)main().catch(error=>{console.error(/^[A-Z_0-9]+$/.test(error.message)?error.message:'SYNC_FAILED');process.exitCode=1;});
