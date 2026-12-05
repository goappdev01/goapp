const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),os=require('node:os'),crypto=require('node:crypto');
const git=(cwd,...args)=>cp.execFileSync(process.env.GO_SYNC_GIT||'git',args,{cwd,encoding:'utf8',timeout:20000,windowsHide:true,stdio:['ignore','pipe','pipe']}).trim();
function readBuildInfo(root,port){
 let sha='unavailable',branch='unavailable',developmentBase=null,dirty=true;
 try{
  sha=git(root,'rev-parse','HEAD');if(!/^[a-f0-9]{40}$/.test(sha))throw Error('Invalid commit');
  try{branch=git(root,'symbolic-ref','--short','-q','HEAD');}catch{branch='detached';}
  try{developmentBase=git(root,'merge-base','HEAD','origin/desarrollo');}catch{}
  const status=cp.execFileSync(process.env.GO_SYNC_GIT||'git',['status','--porcelain=v1','-uall'],{cwd:root,encoding:'utf8',timeout:20000,windowsHide:true});
  dirty=status.split(/\r?\n/).some(line=>{
   if(!line)return false;const name=line.slice(3);
   if(name==='artifacts/go-app-mobile/expo-env.d.ts'){
    try{return fs.readFileSync(path.join(root,name),'utf8').replace(/\r\n/g,'\n').trim()!==git(root,'show','HEAD:'+name).replace(/\r\n/g,'\n').trim();}catch{return true;}
   }return true;
  });
 }catch{const fromBuild=process.env.EAS_BUILD_GIT_COMMIT_HASH;if(/^[a-f0-9]{40}$/.test(fromBuild??'')){sha=fromBuild;branch='build';dirty=false;}}
 const host=os.hostname().toUpperCase(),machine=host==='DESKTOP-CES4UCF'?'PC1':host==='DESKTOP-D05P009'?'PC2':'local';
 const api=process.env.EXPO_PUBLIC_API_URL;
 const apiSha256=api?crypto.createHash('sha256').update(api).digest('hex'):null;
 return {schema:1,sha,branch,developmentBase,apiSha256,dirty,machine,port:Number(port)||null};
}
function writeBuildInfo(mobile,port){
 const info=readBuildInfo(path.resolve(mobile,'../..'),port??process.env.RCT_METRO_PORT);
 const file=path.join(mobile,'lib/__generated__/goBuildInfo.js');
 const text='// Generated locally by the Metro version adapter. Never contains environment secrets.\nexports.goBuildInfo = Object.freeze('+JSON.stringify(info)+');\n';
 fs.mkdirSync(path.dirname(file),{recursive:true});if(!fs.existsSync(file)||fs.readFileSync(file,'utf8')!==text)fs.writeFileSync(file,text);
 return info;
}
function withBuildInfo(config,mobile){
 writeBuildInfo(mobile);const previous=config.server?.enhanceMiddleware;let checked=0,last;
 config.server={...config.server,enhanceMiddleware:(middleware,server)=>{
  const nextMiddleware=previous?previous(middleware,server):middleware;
  return(req,res,next)=>{
   const url=new URL(req.url,'http://localhost');
   if(url.pathname==='/__go/version'||url.pathname.endsWith('.bundle')||url.pathname==='/'){
    if(!last||Date.now()-checked>1000){last=writeBuildInfo(mobile);checked=Date.now();}
    res.setHeader('X-GO-Commit',last.sha);res.setHeader('Cache-Control','no-store');
    if(url.pathname==='/__go/version'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify(last));return;}
   }return nextMiddleware(req,res,next);
  };
 }};return config;
}
module.exports={git,readBuildInfo,writeBuildInfo,withBuildInfo};
