import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, writeFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
test('a discarded approximate layout cannot generate furniture again without verified multi-view placement', async()=>{
 const root=await mkdtemp(join(tmpdir(),'go-hybrid-layout-guard-'));
 try{
  const input=join(root,'input'),output=join(root,'output');await mkdir(input);
  await writeFile(join(input,'manifest.json'),'{}');await writeFile(join(input,'model.glb'),'not a model: guard must reject before decoding');
  const profile=join(root,'profile.json');await writeFile(profile,JSON.stringify({layoutEvidenceStatus:'rejected-by-physical-review',furniture:[]}));
  const result=spawnSync(process.execPath,[fileURLToPath(new URL('../scripts/build-salon-hybrid.mjs',import.meta.url)),input,root,output,profile,'--rapid-only'],{encoding:'utf8',windowsHide:true,timeout:15000});
  assert.equal(result.status,1);assert.match(result.stderr,/Rapid layout is not verified/);
  assert.deepEqual(await readdir(output),[],'no replacement geometry, textures, models or incidents were produced');
 }finally{assert.ok(resolve(root).startsWith(resolve(tmpdir())+sep));await rm(root,{recursive:true,force:true});}
});
