#!/usr/bin/env node
/** Private derivative only: preserve the complete OBJ and full-resolution atlases. */
import {readFile,writeFile,mkdir,copyFile}from'node:fs/promises';
import{constants}from'node:fs';
import{join,resolve,dirname}from'node:path';
import{createHash}from'node:crypto';
import{execFileSync,spawnSync}from'node:child_process';
const[sourceArg,outputArg,ffmpegArg]=process.argv.slice(2),source=resolve(sourceArg),output=resolve(outputArg),ffmpeg=resolve(ffmpegArg);
if(source===output)throw Error('The mobile derivative must be separate.');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
await mkdir(output,{recursive:true});
const copy=async name=>{
 const bytes=await readFile(join(source,name));
 try{await copyFile(join(source,name),join(output,name),constants.COPYFILE_EXCL);}
 catch(error){if(error.code!=='EEXIST'||hash(await readFile(join(output,name)))!==hash(bytes))throw error;}
 return hash(bytes);
};
const objSha256=await copy('salon-reference.obj'),mtlSha256=await copy('salon-reference.mtl');
const names=[...new Set((await readFile(join(source,'salon-reference.mtl'),'utf8')).split(/\r?\n/).filter(line=>line.startsWith('map_Kd ')).map(line=>line.slice(7).trim()))];
const atlases=[];
for(const name of names){
 if(!/^[a-zA-Z0-9_.-]+\.jpg$/.test(name))throw Error('Unsafe photographic atlas name.');
 const original=await readFile(join(source,name));
 const probe=JSON.parse(execFileSync(join(dirname(ffmpeg),'ffprobe.exe'),['-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','json',join(source,name)],{encoding:'utf8',windowsHide:true,timeout:30000})).streams[0];
 const width=Math.min(2048,probe.width),height=Math.round(probe.height*width/probe.width/2)*2;
 // Never replace an existing derivative with different bytes silently.
 let prepared;try{prepared=await readFile(join(output,name));}catch(error){if(error.code!=='ENOENT')throw error;
 execFileSync(ffmpeg,['-hide_banner','-loglevel','error','-nostdin','-threads','1','-filter_threads','1','-i',join(source,name),'-vf',`scale=${width}:${height}:flags=lanczos`,'-pix_fmt','yuvj444p','-q:v','2','-n',join(output,name)],{windowsHide:true,timeout:120000});prepared=await readFile(join(output,name));}
 const measure=spawnSync(ffmpeg,['-hide_banner','-nostdin','-threads','1','-i',join(source,name),'-threads','1','-i',join(output,name),'-filter_complex_threads','1','-filter_complex',`[1:v]scale=${probe.width}:${probe.height}:flags=lanczos[up];[0:v][up]psnr`,'-frames:v','1','-f','null','NUL'],{windowsHide:true,timeout:120000,encoding:'utf8'});
 if(measure.error||measure.status!==0)throw Error('Photographic quality measurement failed; originals and partial copies retained.');
 const average=Number(measure.stderr.match(/average:([\d.]+)/)?.[1]);
 if(!Number.isFinite(average))throw Error('PSNR measurement unavailable.');
 atlases.push({name,sourceSha256:hash(original),preparedSha256:hash(prepared),sourceBytes:original.length,preparedBytes:prepared.length,sourceWidth:probe.width,sourceHeight:probe.height,width,height,psnrAgainstNativeAfterUpscalingDb:average});
 console.log(JSON.stringify(atlases.at(-1)));
}
const receipt={version:1,sourceDirectory:source,objSha256,mtlSha256,maxTextureDimension:2048,texturePixelsResampled:true,trianglesRemoved:0,
 qualityCaveat:'PSNR compares each complete native atlas with the upscaled mobile derivative, including unused pixels; it does not certify full-room reconstruction quality.',
 sourceDecodedTextureBytes:atlases.reduce((n,a)=>n+a.sourceWidth*a.sourceHeight*4,0),preparedDecodedTextureBytes:atlases.reduce((n,a)=>n+a.width*a.height*4,0),atlases};
await writeFile(join(output,'texture-preparation.json'),JSON.stringify(receipt,null,2),{flag:'wx'});
console.log(JSON.stringify({sourcePreserved:true,sourceAtlasBytes:atlases.reduce((n,a)=>n+a.sourceBytes,0),preparedAtlasBytes:atlases.reduce((n,a)=>n+a.preparedBytes,0),sourceDecodedTextureBytes:receipt.sourceDecodedTextureBytes,preparedDecodedTextureBytes:receipt.preparedDecodedTextureBytes}));
