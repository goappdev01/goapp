const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),http=require('node:http');
const {plan,clean,dependencyChange,acquire,verify,start,syncTarget,publicEnvironment,validateTarget}=require('./sync.cjs');const {readBuildInfo,writeBuildInfo,withBuildInfo}=require('./build-info.cjs');
function fixture(){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'go-sync-test-'));const git=(...args)=>cp.execFileSync('git',args,{cwd:dir,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();git('init','-b','desarrollo');git('config','user.name','Isolated test');git('config','user.email','test@example.invalid');
 fs.writeFileSync(path.join(dir,'.gitignore'),'artifacts/go-app-mobile/lib/__generated__/goBuildInfo.js\n.env.local\n');fs.mkdirSync(path.join(dir,'artifacts/go-app-mobile'),{recursive:true});fs.writeFileSync(path.join(dir,'artifacts/go-app-mobile/expo-env.d.ts'),'type Existing = string;\n');fs.writeFileSync(path.join(dir,'data.txt'),'first');git('add','.');git('commit','-m','Initial');fs.writeFileSync(path.join(dir,'artifacts/go-app-mobile/.env.local'),'EXPO_PUBLIC_API_URL=https://api-dev.example.invalid/api\n');const first=git('rev-parse','HEAD');git('update-ref','refs/remotes/origin/desarrollo',first);return{dir,git,first,remove:()=>fs.rmSync(dir,{recursive:true,force:true})};}
test('real Git: current, clean fast-forward, owned development commits and divergence remain distinct',()=>{const f=fixture();try{assert.equal(plan(f.dir,'tracking',f.first).state,'current');fs.writeFileSync(path.join(f.dir,'data.txt'),'second');f.git('commit','-am','Second');const second=f.git('rev-parse','HEAD');assert.equal(plan(f.dir,'development',f.first).state,'development_ahead');assert.equal(plan(f.dir,'tracking',f.first).state,'integration_required');f.git('switch','--detach',f.first);assert.equal(plan(f.dir,'tracking',second).state,'fast_forward');f.git('switch','-c','codex/isolated');fs.writeFileSync(path.join(f.dir,'local.txt'),'own');f.git('add','.');f.git('commit','-m','Own work');assert.equal(plan(f.dir,'development',second).state,'integration_required');}finally{f.remove();}});
test('tracked/untracked work blocks updates; generated line endings and ignored environment are preserved',()=>{const f=fixture();try{fs.writeFileSync(path.join(f.dir,'artifacts/go-app-mobile/expo-env.d.ts'),'type Existing = string;\r\n');fs.writeFileSync(path.join(f.dir,'.env.local'),'SECRET=not-exported');assert.equal(clean(f.dir),true);fs.writeFileSync(path.join(f.dir,'pending.txt'),'do not lose');assert.equal(plan(f.dir,'tracking',f.first).state,'local_changes');fs.unlinkSync(path.join(f.dir,'pending.txt'));fs.writeFileSync(path.join(f.dir,'data.txt'),'uncommitted');assert.equal(clean(f.dir),false);}finally{f.remove();}});
test('lock denies duplicate updater and releases only its own live claim',()=>{const f=fixture();try{const file=path.join(f.dir,'state/lock');const release=acquire(file);assert.throws(()=>acquire(file),/SYNC_ALREADY_RUNNING/);release();const next=acquire(file);next();}finally{f.remove();}});
test('dependency changes are detected without running package scripts or installing automatically',()=>{const f=fixture();try{fs.writeFileSync(path.join(f.dir,'pnpm-lock.yaml'),'lockfileVersion: 9');f.git('add','.');f.git('commit','-m','Dependency');assert.equal(dependencyChange(f.dir,f.first,f.git('rev-parse','HEAD')),true);}finally{f.remove();}});
test('JS version is stamped from actual Git, not credentials, runtime network data or a hardcoded revision',()=>{const f=fixture();try{const mobile=path.join(f.dir,'artifacts/go-app-mobile');const v=writeBuildInfo(mobile,8088);assert.equal(v.sha,f.first);assert.equal(v.dirty,false);const file=path.join(mobile,'lib/__generated__/goBuildInfo.js');const before=fs.readFileSync(file,'utf8');writeBuildInfo(mobile,8088);assert.equal(fs.readFileSync(file,'utf8'),before);assert.equal(clean(f.dir),true);fs.writeFileSync(path.join(f.dir,'data.txt'),'local');assert.equal(readBuildInfo(f.dir,8088).dirty,true);assert.equal(before.includes('SECRET'),false);}finally{f.remove();}});
test('Metro metadata endpoint preserves the original middleware and never returns private paths',()=>{const f=fixture();try{let original=0;const config=withBuildInfo({},path.join(f.dir,'artifacts/go-app-mobile'));const middleware=config.server.enhanceMiddleware(()=>original++);let body;middleware({url:'/__go/version'},{setHeader(){},end(text){body=JSON.parse(text);}},()=>{});assert.equal(body.sha,f.first);assert.equal(JSON.stringify(body).includes(f.dir),false);middleware({url:'/status'},{},()=>{});assert.equal(original,1);}finally{f.remove();}});
test('served proof rejects stale source code despite HTTP 200 and verifies both JS and server revision',async()=>{const f=fixture();let server;try{const file='app/index.tsx',mobile=path.join(f.dir,'artifacts/go-app-mobile');fs.mkdirSync(path.join(mobile,'app'));const actualSource='export const trueVersion = 2;\n/*'+'x'.repeat(1100000)+'*/\n';fs.writeFileSync(path.join(mobile,file),actualSource);f.git('add','.');f.git('commit','-m','Mobile');const head=f.git('rev-parse','HEAD');let stale=true;let origin;const apiSha256=require('node:crypto').createHash('sha256').update('https://api-dev.example.invalid/api').digest('hex');
 server=http.createServer((req,res)=>{res.setHeader('content-type','application/json');if(req.url==='/')return res.end(JSON.stringify({launchAsset:{url:origin+'/index.bundle'}}));if(req.url==='/index.bundle')return res.end('https://api-dev.example.invalid/api\n//# sourceMappingURL='+origin+'/index.map');if(req.url==='/index.map')return res.end(JSON.stringify({sources:['root/'+file,'root/lib/__generated__/goBuildInfo.js'],sourcesContent:[stale?'old source':actualSource,'exports.goBuildInfo={"sha":"'+head+'","apiSha256":"'+apiSha256+'"}']}));res.end(JSON.stringify({sha:head,dirty:false,apiSha256}));});await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;origin='http://127.0.0.1:'+port;const target={workspace:f.dir,host:'127.0.0.1',port,verifyPaths:[file]};await assert.rejects(verify(target,head),/STALE_BUNDLE_SOURCES/);stale=false;const proof=await verify(target,head);assert.equal(proof.jsVersion,head);assert.equal(proof.checkedSources[0].exact,true);
 }finally{if(server)await new Promise(r=>server.close(r));f.remove();}});

test('starting a managed Metro refuses an occupied port instead of launching a duplicate',async()=>{const server=http.createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));try{await assert.rejects(start({port:server.address().port},os.tmpdir()),/METRO_PORT_ALREADY_ACTIVE/);}finally{await new Promise(r=>server.close(r));}});

test('scheduled execution finds the existing explicit Git without Codex PATH',()=>{const f=fixture(),beforePath=process.env.PATH,beforeGit=process.env.GO_SYNC_GIT;try{const executable=cp.execFileSync(process.platform==='win32'?'where.exe':'which',['git'],{encoding:'utf8'}).trim().split(/\r?\n/)[0];process.env.GO_SYNC_GIT=executable;process.env.PATH='';assert.equal(readBuildInfo(f.dir,8088).sha,f.first);}finally{process.env.PATH=beforePath;if(beforeGit===undefined)delete process.env.GO_SYNC_GIT;else process.env.GO_SYNC_GIT=beforeGit;f.remove();}});


// Simulate an available port while exercising the official supported-port checks.
// The separate occupied-port test still uses a real listening socket.
async function waitForFixtureExit(pid) {
  if (!pid) return;
  const deadline = Date.now() + 10000;
  for (;;) {
    try { process.kill(pid, 0); } catch (error) {
      if (error.code === 'ESRCH') return;
      throw error;
    }
    if (Date.now() >= deadline) throw Error('The fixture process did not exit');
    await new Promise(resolve => setTimeout(resolve, 30));
  }
}

function startWithFreePort(expectedPort) {
  const { EventEmitter } = require('node:events');
  const vm = require('node:vm');
  const scope = { module: { exports: {} }, process, URL, setTimeout, console, require(name) {
    if (name !== 'node:net') return require(name);
    return { connect({ host, port }) {
      assert.equal(host, '127.0.0.1');
      assert.equal(port, expectedPort);
      const socket = new EventEmitter();
      socket.setTimeout = () => {};
      socket.destroy = () => {};
      queueMicrotask(() => socket.emit('error', Error('Fixture: connection refused')));
      return socket;
    } };
  } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'sync.cjs'), 'utf8'), scope);
  return scope.module.exports.start;
}

test('managed development Metro removes inherited CI and keeps API and LAN configuration',async()=>{const f=fixture();let child;const inherited=process.env.CI;try{const mobile=path.join(f.dir,'artifacts/go-app-mobile'),cli=path.join(mobile,'node_modules/expo/bin/cli'),result=path.join(mobile,'observed-environment.json');fs.mkdirSync(path.dirname(cli),{recursive:true});fs.writeFileSync(path.join(mobile,'.env.local'),'EXPO_PUBLIC_API_URL=https://api-dev.example.invalid/api\n');fs.writeFileSync(cli,'require("node:fs").writeFileSync('+JSON.stringify(result)+',JSON.stringify({ci:process.env.CI??null,api:process.env.EXPO_PUBLIC_API_URL,host:process.env.REACT_NATIVE_PACKAGER_HOSTNAME}));');const port=8088;process.env.CI='1';child=await startWithFreePort(port)({workspace:f.dir,host:'127.0.0.1',port,branch:'desarrollo',mode:'development',environment:'development',referenceBranch:'desarrollo'},f.dir);for(let n=0;n<40&&!fs.existsSync(result);n++)await new Promise(r=>setTimeout(r,50));assert.equal(fs.existsSync(result),true);assert.deepEqual(JSON.parse(fs.readFileSync(result,'utf8')),{ci:null,api:'https://api-dev.example.invalid/api',host:'127.0.0.1'});assert.equal(process.env.CI,'1');}finally{if(inherited===undefined)delete process.env.CI;else process.env.CI=inherited;await waitForFixtureExit(child);f.remove();}});
test('official start works on the existing Node without unsupported flags and preserves explicit port/API',async()=>{
 const f=fixture();let child;try{
  const mobile=path.join(f.dir,'artifacts/go-app-mobile'),cli=path.join(mobile,'node_modules/expo/bin/cli'),result=path.join(f.dir,'started.json');
  fs.mkdirSync(path.dirname(cli),{recursive:true});fs.writeFileSync(path.join(mobile,'.env.example'),'EXPO_PUBLIC_API_URL=https://api-dev.example.invalid/api\n');
  fs.writeFileSync(cli,`require('node:fs').writeFileSync(${JSON.stringify(result)},JSON.stringify({args:process.execArgv,port:process.env.RCT_METRO_PORT,api:process.env.EXPO_PUBLIC_API_URL,ci:process.env.CI??null}));`);
  const port=8088;
  child=await startWithFreePort(port)({workspace:f.dir,host:'127.0.0.1',port,branch:'desarrollo',mode:'development',environment:'development',referenceBranch:'desarrollo'},f.dir);
  const deadline=Date.now()+10000;while(!fs.existsSync(result)&&Date.now()<deadline)await new Promise(r=>setTimeout(r,30));
  const actual=JSON.parse(fs.readFileSync(result,'utf8'));assert.equal(actual.port,String(port));assert.equal(actual.api,'https://api-dev.example.invalid/api');
  assert.equal(actual.args.includes('--use-system-ca'),process.allowedNodeEnvironmentFlags.has('--use-system-ca'));
  assert.equal(actual.ci,null,'Resident Metro must retain file watching even when the parent runs unattended');
 }finally{await waitForFixtureExit(child);f.remove();}
});

test('real isolated upstream publication fast-forwards desarrollo; pending work and development divergence remain intact',async()=>{
 const f=fixture(),area=fs.mkdtempSync(path.join(os.tmpdir(),'go-sync-upstream-')),beforeFetch=global.fetch;
 const execute=(cwd,...args)=>cp.execFileSync('git',args,{cwd,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']}).trim();
 try{
  const mobile=path.join(f.dir,'artifacts/go-app-mobile'),source='app/index.tsx';fs.mkdirSync(path.join(mobile,'app'));fs.writeFileSync(path.join(mobile,source),'export const published = 1;\n');f.git('add','.');f.git('commit','-m','Initial mobile');
  const bare=path.join(area,'upstream.git');execute(area,'init','--bare','--initial-branch=desarrollo',bare);f.git('push',bare,'desarrollo');
  const peer=path.join(area,'publisher');execute(area,'clone',bare,peer);execute(peer,'config','user.name','Isolated publisher');execute(peer,'config','user.email','test@example.invalid');
  f.git('remote','add','origin','https://github.com/goappdev01/goapp.git');
  // Keep the repository guard intact. This test transport redirects only fetch
  // to a disposable local upstream; all Git ancestry/writes are real and isolated.
  const scope={module:{exports:{}},process,URL,AbortSignal,Buffer,console,setTimeout,fetch:(...args)=>global.fetch(...args),
   require:name=>name==='node:child_process'?{...cp,execFileSync:(exe,args,options)=>{
    if(options?.cwd===f.dir&&args[0]==='fetch'){assert.deepEqual(Array.from(args),['fetch','--no-tags','origin','desarrollo']);return cp.execFileSync(exe,['fetch',bare,'desarrollo:refs/remotes/origin/desarrollo'],options);}
    return cp.execFileSync(exe,args,options);
   }}:name==='./build-info.cjs'?require('./build-info.cjs'):require(name)};
  require('node:vm').runInNewContext(fs.readFileSync(path.join(__dirname,'sync.cjs'),'utf8'),scope);
  const isolatedSync=scope.module.exports.syncTarget;
  const state=path.join(area,'state');fs.mkdirSync(state);const origin='http://127.0.0.1:8088';
  global.fetch=async input=>{
   const url=String(input);assert.ok(url.startsWith(origin));const head=f.git('rev-parse','HEAD');let body;
   if(url===origin+'/'){const previous=process.env.EXPO_PUBLIC_API_URL;process.env.EXPO_PUBLIC_API_URL='https://api-dev.example.invalid/api';writeBuildInfo(mobile,8088);if(previous===undefined)delete process.env.EXPO_PUBLIC_API_URL;else process.env.EXPO_PUBLIC_API_URL=previous;body={launchAsset:{url:origin+'/index.bundle'}};}
   else if(url===origin+'/index.bundle')return new Response('https://api-dev.example.invalid/api\n//# sourceMappingURL='+origin+'/index.map');
   else if(url===origin+'/index.map')body={sources:['root/'+source,'root/lib/__generated__/goBuildInfo.js'],sourcesContent:[fs.readFileSync(path.join(mobile,source),'utf8'),fs.readFileSync(path.join(mobile,'lib/__generated__/goBuildInfo.js'),'utf8')]};
   else if(url===origin+'/__go/version')body={sha:head,dirty:false,apiSha256:require('node:crypto').createHash('sha256').update('https://api-dev.example.invalid/api').digest('hex')};else throw Error('Unexpected fixture request');
   return new Response(JSON.stringify(body),{headers:{'content-type':'application/json'}});
  };
  const publish=number=>{fs.writeFileSync(path.join(peer,'artifacts/go-app-mobile',source),`export const published = ${number};\n`);execute(peer,'commit','-am','Published '+number);execute(peer,'push','origin','desarrollo');return execute(peer,'rev-parse','HEAD');};
  const next=publish(2),target={workspace:f.dir,branch:'desarrollo',mode:'tracking',environment:'development',referenceBranch:'desarrollo',host:'127.0.0.1',port:8088,verifyPaths:[source]};
  const updated=await isolatedSync(target,state);assert.equal(updated.state,'verified');assert.equal(f.git('rev-parse','HEAD'),next);assert.equal(updated.proof.checkedSources[0].exact,true);
  fs.writeFileSync(path.join(f.dir,'pending.txt'),'Keep this');publish(3);assert.equal((await isolatedSync(target,state)).state,'local_changes');assert.equal(f.git('rev-parse','HEAD'),next);assert.equal(fs.readFileSync(path.join(f.dir,'pending.txt'),'utf8'),'Keep this');
  f.git('switch','-c','codex/independent');f.git('add','pending.txt');f.git('commit','-m','Independent work');const own=f.git('rev-parse','HEAD');
  assert.equal((await isolatedSync({...target,branch:'codex/independent',mode:'development'},state)).state,'integration_required');assert.equal(f.git('rev-parse','HEAD'),own);
 }finally{global.fetch=beforeFetch;f.remove();assert.ok(path.resolve(area).startsWith(path.resolve(os.tmpdir())+path.sep));fs.rmSync(area,{recursive:true,force:true});}
});


test('only development targets are allowed, including an independently published 8090',()=>{
 const t={port:8088,branch:'desarrollo',mode:'tracking',environment:'development',referenceBranch:'desarrollo'};
 assert.doesNotThrow(()=>validateTarget(t));
 assert.doesNotThrow(()=>validateTarget({...t,port:8090,branch:'codex/pc3-published',mode:'published',publishedRef:'origin/codex/pc3-published'}));
 for(const change of [{referenceBranch:'main'},{branch:'main'},{environment:'production'},{port:8091},{mode:'main'},{port:8090,mode:'published'}])assert.throws(()=>validateTarget({...t,...change}),/DEV_TARGET_REQUIRED/);
});
test('environment never silently falls back to example endpoints or accepts credentials in an API URL',()=>{
 const f=fixture(),previous=process.env.EXPO_PUBLIC_API_URL;delete process.env.EXPO_PUBLIC_API_URL;
 try{const mobile=path.join(f.dir,'artifacts/go-app-mobile');fs.unlinkSync(path.join(mobile,'.env.local'));fs.writeFileSync(path.join(mobile,'.env.example'),'EXPO_PUBLIC_API_URL=https://example.invalid/api');
  assert.throws(()=>publicEnvironment(mobile),/AUTHORIZED_DEV_API_CONFIGURATION_REQUIRED/);
  fs.writeFileSync(path.join(mobile,'.env.local'),'EXPO_PUBLIC_API_URL=https://account:secret@example.invalid/api');assert.throws(()=>publicEnvironment(mobile),/INVALID_DEV_API_CONFIGURATION/);
 }finally{if(previous!==undefined)process.env.EXPO_PUBLIC_API_URL=previous;f.remove();}
});
test('published viewer refuses an unpublished local commit before launching',async()=>{
 const f=fixture();try{f.git('switch','-c','codex/pc3-view');f.git('update-ref','refs/remotes/origin/codex/pc3-view',f.first);
 fs.writeFileSync(path.join(f.dir,'data.txt'),'not published');f.git('commit','-am','Own work');
 await assert.rejects(startWithFreePort(8090)({workspace:f.dir,port:8090,branch:'codex/pc3-view',mode:'published',publishedRef:'origin/codex/pc3-view',environment:'development',referenceBranch:'desarrollo'},f.dir),/PUBLISHED_REFERENCE_REQUIRED/);
 }finally{f.remove();}
});
