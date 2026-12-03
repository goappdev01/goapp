import { spawn,execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp,writeFile,rm,mkdir } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { fileURLToPath,pathToFileURL } from 'node:url';
import path from 'node:path';
const run=promisify(execFile);
export async function localPrintPostgres(root) {
  const {default:pg}=await import(pathToFileURL(path.join(root,'.cache/go-print-native/node_modules/pg/lib/index.js')));
  const cache=path.resolve(root,'.cache');await mkdir(cache,{recursive:true});
  const directory=await mkdtemp(path.join(cache,'go-print-run-'));
  const platform=process.platform==='win32'?'windows':process.platform;
  const modulePath=process.env.GO_PRINT_NATIVE_MODULE ?? path.join(root,'.cache/go-print-native/node_modules/@embedded-postgres',`${platform}-${process.arch}`,'dist/index.js');
  const binaries=await import(pathToFileURL(modulePath));
  const probe=createServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));
  const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
  const password=randomBytes(24).toString('hex'),passwordFile=path.join(directory,'test-password');
  await writeFile(passwordFile,password,{mode:0o600});
  const data=path.join(directory,'data');
  const pool=new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',max:8,connectionTimeoutMillis:500});
  let processHandle,logs='';
  async function stop() {
    await pool.end();
    if(processHandle)await run(binaries.pg_ctl,['-D',data,'stop','-m','fast','-w'],{windowsHide:true,timeout:15000});
    // Only remove this helper's newly-created, absolute, workspace-local cluster.
    const resolved=path.resolve(directory);
    if(!resolved.startsWith(cache+path.sep)||!path.basename(resolved).startsWith('go-print-run-'))throw new Error('Unexpected test directory');
    await rm(resolved,{recursive:true,force:true});
  }
  try {
    await run(binaries.initdb,['-D',data,'--username=postgres',`--pwfile=${passwordFile}`,'--auth=scram-sha-256','--encoding=UTF8','--locale=C'],{windowsHide:true,timeout:30000});
    processHandle=spawn(binaries.postgres,['-D',data,'-h','127.0.0.1','-p',String(port),'-c','timezone=UTC','-c','fsync=off','-c','synchronous_commit=off'],{windowsHide:true,stdio:['ignore','pipe','pipe']});
    processHandle.stdout.on('data',chunk=>{logs=(logs+chunk.toString()).slice(-4000)});
    processHandle.stderr.on('data',chunk=>{logs=(logs+chunk.toString()).slice(-4000)});
    processHandle.on('error',error=>{logs+=error.message});
    let ready=false;
    for(let attempt=0;attempt<40;attempt++) {
      try {await pool.query('select 1');ready=true;break;} catch {await new Promise(resolve=>setTimeout(resolve,100));}
    }
    if(!ready)throw new Error('Local PostgreSQL failed to start: '+logs);
    return {pool,stop,version:(await pool.query('select version()')).rows[0].version};
  }catch(error){await stop().catch(()=>undefined);throw error;}
}
