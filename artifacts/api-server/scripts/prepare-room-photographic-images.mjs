#!/usr/bin/env node
/** Separate photographic derivative. Native dimensions/poses, no geometry, source writes or network. */
import fs from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const [rootArg,outArg]=process.argv.slice(2),root=resolve(rootArg||''),out=resolve(outArg||'');
if(!rootArg||!outArg||root===out)throw Error('Use an independent output directory.');
const tools=process.env.GO_VIDEO_TOOLS_DIR;
if(!tools)throw Error('GO_VIDEO_TOOLS_DIR required');
const hash=b=>createHash('sha256').update(b).digest('hex');
const hdrFilter='zscale=t=linear:npl=1000,format=gbrpf32le,zscale=p=bt709,tonemap=mobius:desat=2,zscale=t=bt709:m=bt709:r=full,format=yuvj444p';
const run=(bin,args)=>{const r=spawnSync(join(tools,bin+'.exe'),args,{encoding:'utf8',windowsHide:true,timeout:600000,maxBuffer:16000000});if(r.error||r.status!==0)throw Error(r.error?.message||r.stderr);return r.stdout;};
const manifest=JSON.parse(await fs.readFile(join(root,'recordings.json'),'utf8'));
if(manifest.awaitingAudits?.length||!manifest.recordings?.length)throw Error('Incomplete source manifest');
await fs.mkdir(out,{recursive:true});
const records=[];
const balanced=a=>a.length===1?a[0]:`(${balanced(a.slice(0,Math.floor(a.length/2)))}+${balanced(a.slice(Math.floor(a.length/2)))})`;
for(const r of manifest.recordings){
 if(hash(await fs.readFile(r.source))!==r.sourceSha256)throw Error('Changed original');
 const receipt=join(out,r.sourceId+'.json');
 try{
  const prior=JSON.parse(await fs.readFile(receipt,'utf8'));
  if(prior.sourceSha256!==r.sourceSha256||prior.images.length!==r.selected.length||prior.filter!==(prior.hdr?hdrFilter:null))throw Error('Different source or photographic recipe');
  for(const image of prior.images)if(hash(await fs.readFile(join(out,image.name)))!==image.sha256)throw Error('Changed photographic derivative');
  records.push(prior);continue;
 }catch(e){if(e.code!=='ENOENT')throw e;}
 const p=JSON.parse(run('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=width,height,pix_fmt,color_transfer,color_primaries,color_space:stream_side_data=rotation','-of','json',r.source])).streams[0];
 const hdr=['arib-std-b67','smpte2084'].includes(p.color_transfer);
 const dir=join(out,r.sourceId);await fs.mkdir(dir,{recursive:true});
 const filter=hdr?hdrFilter:null;
 if(hdr){
  const select=`select='${balanced(r.selected.map(f=>`eq(n,${f.index})`))}'`;
  run('ffmpeg',['-hide_banner','-loglevel','error','-nostdin','-threads','1','-filter_threads','1','-i',r.source,'-map','0:v:0','-an','-vf',select+','+filter,'-fps_mode','vfr','-q:v','2','-n',join(dir,'frame-%05d.jpg')]);
 }else for(const f of r.selected)await fs.copyFile(join(root,'images',f.name),join(out,f.name),1);
 const names=(await fs.readdir(dir)).filter(n=>n.endsWith('.jpg'));
 if(names.length!==r.selected.length)throw Error('Photographic frame count mismatch');
 const images=[];
 for(const f of r.selected){const bytes=await fs.readFile(join(out,f.name));images.push({name:f.name,index:f.index,time:f.time,bytes:bytes.length,sha256:hash(bytes)});}
 if(hash(await fs.readFile(r.source))!==r.sourceSha256)throw Error('Changed original');
 const result={sourceId:r.sourceId,sourceSha256:r.sourceSha256,sourceColor:p,hdr,filter,images,geometryChanged:false,nativeResolutionPreserved:true,orientationAppliedOnce:true,metricColorCalibration:false};
 await fs.writeFile(receipt,JSON.stringify(result,null,2),{flag:'wx'});records.push(result);
 console.log(JSON.stringify({source:r.sourceId,hdr,images:images.length}));
}
const summary=JSON.stringify({records,geometryChanged:false,originalsPreserved:true},null,2),summaryFile=join(out,'PHOTOGRAPHIC_IMAGES.json');
try{await fs.writeFile(summaryFile,summary,{flag:'wx'});}catch(e){if(e.code!=='EEXIST'||await fs.readFile(summaryFile,'utf8')!==summary)throw e;}
