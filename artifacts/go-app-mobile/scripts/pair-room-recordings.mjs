#!/usr/bin/env node
/** Propose pairs cheaply; COLMAP must verify actual features/geometry before any union. */
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
const root = resolve(process.argv[2] || ''), manifest = JSON.parse(await readFile(join(root,'recordings.json'),'utf8'));
if (manifest.room !== 'SALÓN' || manifest.awaitingAudits.length) throw Error('Wait for all authorised room recordings to be analysed.');
const ffmpeg = join(process.env.GO_VIDEO_TOOLS_DIR,'ffmpeg.exe'), frames=[];
for (const record of manifest.recordings) {
  const cache = join(root, record.sourceId+'.rgb32'); let pixels;
  try { pixels = await readFile(cache); }
  catch(error) {
    if(error.code!=='ENOENT')throw error;
    pixels=execFileSync(ffmpeg,['-hide_banner','-loglevel','error','-threads','1','-filter_threads','1',
      '-i',join(root,'images',record.sourceId,'frame-%05d.jpg'),'-vf','scale=32:32','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],
    { windowsHide:true,timeout:240000,maxBuffer:16000000 });
    await writeFile(cache,pixels,{flag:'wx'});
  }
  if(pixels.length!==record.selected.length*32*32*3)throw Error('Thumbnail sequence mismatch.');
  for(const [index,frame]of record.selected.entries()){
    const image=pixels.subarray(index*3072,(index+1)*3072), signature=new Float32Array(8*8*3), hist=new Float32Array(48);
    for(let y=0;y<32;y++)for(let x=0;x<32;x++)for(let c=0;c<3;c++){
      const value=image[(y*32+x)*3+c]/255;
      signature[(Math.floor(y/4)*8+Math.floor(x/4))*3+c]+=value/16;
      hist[c*16+Math.min(15,Math.floor(value*16))]+=1/1024;
    }
    const rotations=[];
    for(let turn=0;turn<4;turn++){
      const out=new Float32Array(signature.length);
      for(let y=0;y<8;y++)for(let x=0;x<8;x++){
        const [u,v]=turn===0?[x,y]:turn===1?[7-y,x]:turn===2?[7-x,7-y]:[y,7-x];
        for(let c=0;c<3;c++)out[(v*8+u)*3+c]=signature[(y*8+x)*3+c];
      }
      rotations.push(out);
    }
    frames.push({...frame,sourceId:record.sourceId,index,signature,rotations,hist});
  }
}
const pairs=new Set(), reasons={temporal:0,retrieval:0,loop:0};
const add=(a,b,reason)=>{if(a===b)return;const key=[a.name,b.name].sort().join(' ');if(!pairs.has(key)){pairs.add(key);reasons[reason]++;}};
const distance=(a,b)=>{
  let best=Infinity;
  for(const rotation of b.rotations){let sum=0;for(let i=0;i<rotation.length;i++)sum+=(a.signature[i]-rotation[i])**2;best=Math.min(best,sum/rotation.length);}
  let colour=0;for(let i=0;i<48;i++)colour+=Math.abs(a.hist[i]-b.hist[i]);
  return best+colour*.04;
};
for(const a of frames){
  const groups=new Map();
  for(const b of frames){
    if(a.sourceId===b.sourceId&&Math.abs(a.index-b.index)<=4){add(a,b,'temporal');continue;}
    if(a===b)continue;
    const group=groups.get(b.sourceId)||[];group.push({b,score:distance(a,b)});groups.set(b.sourceId,group);
  }
  for(const [source,group]of groups)for(const {b}of group.sort((a,b)=>a.score-b.score).slice(0,source===a.sourceId?6:3))
    add(a,b,source===a.sourceId?'loop':'retrieval');
}
await writeFile(join(root,'candidate-pairs.txt'),[...pairs].sort().join('\n')+'\n');
const result={version:1,recordings:manifest.recordings.length,frames:frames.length,pairs:pairs.size,reasons,
  allPossiblePairs:frames.length*(frames.length-1)/2,correspondencesVerified:false,
  note:'Thumbnails select candidates only. SIFT matching and geometric verification in COLMAP determine actual correspondences. No geometry is merged by timestamp, colour or orientation.'};
await writeFile(join(root,'pair-selection.json'),JSON.stringify(result,null,2));
console.log(JSON.stringify(result));
