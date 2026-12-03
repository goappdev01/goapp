#!/usr/bin/env node
/** Texture an EXISTING estimated ceiling from registered private photographs.
 * No mesh reconstruction, new objects, incident migration, network calls or source writes.
 */
import fs from 'node:fs/promises';import path from 'node:path';import{createHash,randomUUID}from'node:crypto';import{createRequire}from'node:module';
import{NodeIO}from'@gltf-transform/core';import{ALL_EXTENSIONS}from'@gltf-transform/extensions';import{registerMeshopt,encodeVerifiedMeshopt}from'./space-model-meshopt.mjs';
import * as T from '../../go-app-mobile/node_modules/three/build/three.module.js';
const jpeg=createRequire(new URL('../../go-app-mobile/package.json',import.meta.url))('jpeg-js');
const[sourceArg,configArg,outArg]=process.argv.slice(2);if(!outArg)throw Error('Usage: source-model private-registered-photo-config independent-output');
const source=path.resolve(sourceArg),out=path.resolve(outArg),config=JSON.parse((await fs.readFile(configArg,'utf8')).replace(/^\uFEFF/,''));
if(out===source||out.startsWith(source+path.sep)||source.startsWith(out+path.sep))throw Error('Independent output required');
const hash=b=>createHash('sha256').update(b).digest('hex'),meta=JSON.parse(await fs.readFile(path.join(source,'manifest.json'),'utf8')),bytes=await fs.readFile(path.join(source,'model.glb'));
if(hash(bytes)!==meta.sha256||config.sourceSha256!==meta.sha256||!meta.provenance.simulated)throw Error('Source identity mismatch');
if(hash(await fs.readFile(config.sourceVideo))!==config.sourceVideoSha256)throw Error('Original video changed');
const io=await registerMeshopt(new NodeIO().registerExtensions(ALL_EXTENSIONS)),doc=await io.readBinary(bytes),root=doc.getRoot();
const geometry=()=>JSON.stringify(root.listNodes().map(n=>({matrix:n.getWorldMatrix(),mesh:n.getMesh()?.listPrimitives().map(p=>({mode:p.getMode(),indices:hash(Buffer.from(p.getIndices().getArray().buffer)),attributes:p.listSemantics().sort().map(key=>({key,normalized:p.getAttribute(key).getNormalized(),hash:hash(Buffer.from(p.getAttribute(key).getArray().buffer))})),photo:n.getExtras().geometryOrigin==='estimated'?null:hash(p.getMaterial().getBaseColorTexture().getImage())}))}))),before=geometry();
const ceiling=root.listNodes().find(n=>n.getName()==='techo'&&n.getExtras().geometryOrigin==='estimated');if(!ceiling||ceiling.getMesh().listPrimitives().length!==1)throw Error('Existing estimated ceiling required');
const primitive=ceiling.getMesh().listPrimitives()[0],pos=primitive.getAttribute('POSITION'),uv=primitive.getAttribute('TEXCOORD_0'),corners=[],matrix=new T.Matrix4().fromArray(ceiling.getWorldMatrix());
for(const target of[[0,1],[1,1],[1,0],[0,0]]){let found=-1;for(let i=0;i<uv.getCount();i++){const a=[];uv.getElement(i,a);if(Math.hypot(a[0]-target[0],a[1]-target[1])<.00001){found=i;break;}}if(found<0)throw Error('Missing semantic UV corner');const p=[];pos.getElement(found,p);corners.push(new T.Vector3(...p).applyMatrix4(matrix));}
const at=(u,v)=>corners[0].clone().lerp(corners[1],u).lerp(corners[3].clone().lerp(corners[2],u),v),normal=new T.Vector3(0,-1,0);
const alignment=new T.Quaternion().fromArray(root.listScenes()[0].listChildren()[0].getRotation()),inverseAlignment=alignment.clone().invert();
const calibrations=new Map();for(const line of(await fs.readFile(path.join(config.calibration,'cameras.txt'),'utf8')).split(/\r?\n/)){if(!line||line[0]==='#')continue;const a=line.trim().split(/\s+/);if(a[1]!=='SIMPLE_RADIAL')throw Error('Unsupported calibration');calibrations.set(a[0],a.slice(2).map(Number));}
const sparse=new Map();for(const line of(await fs.readFile(path.join(config.calibration,'points3D.txt'),'utf8')).split(/\r?\n/)){if(!line||line[0]==='#')continue;const a=line.trim().split(/\s+/);sparse.set(+a[0],new T.Vector3(...a.slice(1,4).map(Number)));}
const lines=(await fs.readFile(path.join(config.calibration,'images.txt'),'utf8')).split(/\r?\n/).filter(l=>!l.startsWith('#')),cameras=[];
const median=a=>[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)];
function rawProjection(p,c){const q=p.clone().applyQuaternion(c.q).add(c.t),x=q.x/q.z,y=q.y/q.z,k=1+c.k*(x*x+y*y);return{x:c.cx+c.f*x*k,y:c.cy+c.f*y*k,z:q.z};}
// Privately reviewed masks identify visible ceiling, not reconstructed coverage.
function maskWeight(r,c){if(c.artifacts?.[Math.floor(r.y)*c.w+Math.floor(r.x)])return 0;let inside=false,distance=Infinity;const p=c.mask;
 for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[j],b=p[i],x=r.x/c.w,y=r.y/c.h;
  if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  const ax=a[0]*c.w,ay=a[1]*c.h,dx=(b[0]-a[0])*c.w,dy=(b[1]-a[1])*c.h,t=T.MathUtils.clamp(((r.x-ax)*dx+(r.y-ay)*dy)/(dx*dx+dy*dy),0,1);
  distance=Math.min(distance,Math.hypot(r.x-ax-t*dx,r.y-ay-t*dy));
 }return inside?Math.min(1,distance/80):0;
}
function project(p,c){const q=rawProjection(p.clone().applyQuaternion(inverseAlignment),c);return q.z>.08&&q.x>12&&q.y>12&&q.x<c.w-12&&q.y<c.h-12&&maskWeight(q,c)>0?q:null;}
for(let i=0;i<lines.length;i+=2){if(!lines[i].trim())continue;const a=lines[i].trim().split(/\s+/),name=a.slice(9).join(' ');if(!name.startsWith(config.sourcePrefix))continue;
 const mask=config.reviewedCeilingMasks?.[name];if(!Array.isArray(mask)||mask.length<3||mask.some(p=>p.length!==2||p.some(v=>!Number.isFinite(v)||v<0||v>1)))continue;
 const[w,h,f,cx,cy,k]=calibrations.get(a[8]),q=new T.Quaternion(+a[2],+a[3],+a[4],+a[1]),t=new T.Vector3(...a.slice(5,8).map(Number)),center=t.clone().negate().applyQuaternion(q.clone().invert()).applyQuaternion(alignment),camera={name,w,h,f,cx,cy,k,q,t,center,mask};
 const observations=lines[i+1].trim().split(/\s+/).map(Number),errors=[];
 for(let j=0;j<observations.length;j+=3){const p=sparse.get(observations[j+2]);if(!p)continue;const r=rawProjection(p,camera);errors.push(Math.hypot(r.x-observations[j],r.y-observations[j+1]));}
 if(errors.length<30)continue;errors.sort((a,b)=>a-b);camera.trackCount=errors.length;camera.medianError=median(errors);camera.p95Error=errors[Math.floor(errors.length*.95)];
 const bounds=meta.provenance.bounds,angle=meta.provenance.yawDegrees*Math.PI/180,u=center.x*Math.cos(angle)+center.z*Math.sin(angle),v=-center.x*Math.sin(angle)+center.z*Math.cos(angle);
 camera.inlierTracks=errors.filter(e=>e<=4).length;camera.inlierFraction=camera.inlierTracks/errors.length;
 if(camera.medianError>2.5||camera.inlierTracks<30||camera.inlierFraction<.8||center.y>=at(.5,.5).y||u<bounds.u0-.5||u>bounds.u1+.5||v<bounds.v0-.5||v>bounds.v1+.5)continue;
 camera.coverage=[];camera.score=0;
 for(let v=0;v<40;v++)for(let u=0;u<20;u++){const p=at((u+.5)/20,(v+.5)/40),r=project(p,camera);if(!r)continue;const facing=center.clone().sub(p).normalize().dot(normal);if(facing<.2)continue;camera.coverage.push(v*20+u);camera.score+=facing*camera.f/r.z;}
 if(camera.coverage.length>25)cameras.push(camera);
}
if(!cameras.length)throw Error('No sufficiently verified new ceiling cameras');
const chosen=[],covered=new Set();
while(chosen.length<Math.min(4,Math.max(1,cameras.length-1))){let best,score=0;for(const c of cameras){if(chosen.includes(c))continue;const fresh=c.coverage.filter(i=>!covered.has(i)).length,s=fresh*(c.score/c.coverage.length);if(s>score){best=c;score=s;}}if(!best)break;chosen.push(best);best.coverage.forEach(i=>covered.add(i));}
if(chosen.length<3)for(const c of [...cameras].sort((a,b)=>b.score-a.score))if(!chosen.includes(c)){chosen.push(c);if(chosen.length>=3)break;}
for(const c of chosen){const imageBytes=await fs.readFile(path.join(config.images,c.name));c.photoSha256=hash(imageBytes);c.image=jpeg.decode(imageBytes,{useTArray:true,maxMemoryUsageInMB:200});if(c.image.width!==c.w||c.image.height!==c.h)throw Error('Photograph orientation/resolution differs from calibration');
 // This opt-in mask is valid only after reviewing a plain painted ceiling with green lens ghosts.
 c.artifactPixels=0;if(config.excludeGreenLensGhosts===true){const seeds=[];for(let y=1;y<c.h-1;y++)for(let x=1;x<c.w-1;x++){const i=(y*c.w+x)*4,[r,g,b]=c.image.data.subarray(i,i+3);if(g-Math.max(r,b)>8&&g>r*1.07&&g>b*1.07&&maskWeight({x,y},c)>.5)seeds.push(y*c.w+x);}
 const excluded=new Uint8Array(c.w*c.h);for(const index of seeds){const x=index%c.w,y=Math.floor(index/c.w);for(let dy=-12;dy<=12;dy++)for(let dx=-12;dx<=12;dx++){if(dx*dx+dy*dy>144||x+dx<0||x+dx>=c.w||y+dy<0||y+dy>=c.h)continue;excluded[(y+dy)*c.w+x+dx]=1;}}c.artifactPixels=excluded.reduce((s,v)=>s+v,0);c.artifacts=excluded;
 }
}
const rgb=(c,r)=>{const xx=Math.min(c.w-1,Math.max(0,r.x-.5)),yy=Math.min(c.h-1,Math.max(0,r.y-.5)),x=Math.floor(xx),y=Math.floor(yy),fx=xx-x,fy=yy-y;return[0,1,2].map(channel=>{const pixel=(dx,dy)=>c.image.data[(Math.min(c.h-1,y+dy)*c.w+Math.min(c.w-1,x+dx))*4+channel];return(pixel(0,0)*(1-fx)+pixel(1,0)*fx)*(1-fy)+(pixel(0,1)*(1-fx)+pixel(1,1)*fx)*fy;});};
const luma=a=>a[0]*.2126+a[1]*.7152+a[2]*.0722,plain=a=>Math.min(...a)>90&&Math.max(...a)<238&&(Math.max(...a)-Math.min(...a))/Math.max(...a)<.18;
const overlap=[];
for(let i=0;i<chosen.length;i++)for(let j=i+1;j<chosen.length;j++){const differences=[];for(let v=0;v<40;v++)for(let u=0;u<20;u++){const p=at((u+.5)/20,(v+.5)/40),a=project(p,chosen[i]),b=project(p,chosen[j]);if(!a||!b)continue;const ca=rgb(chosen[i],a),cb=rgb(chosen[j],b);if(plain(ca)&&plain(cb))differences.push(Math.log(luma(ca)/luma(cb)));}if(differences.length>=20)overlap.push({i,j,samples:differences.length,delta:median(differences)});}
const offsets=chosen.map(()=>0);for(let iteration=0;iteration<30;iteration++)for(let i=1;i<chosen.length;i++){let sum=0,weight=0;for(const edge of overlap){if(edge.i===i){sum+=(offsets[edge.j]-edge.delta)*edge.samples;weight+=edge.samples;}if(edge.j===i){sum+=(offsets[edge.i]+edge.delta)*edge.samples;weight+=edge.samples;}}if(weight)offsets[i]=T.MathUtils.clamp(sum/weight,Math.log(.75),Math.log(1.35));}
chosen.forEach((c,i)=>c.gain=Math.exp(offsets[i]));
const plainColors=[];for(const c of chosen)for(let y=40;y<c.h;y+=40)for(let x=40;x<c.w;x+=40){const r={x,y};if(maskWeight(r,c)<.9)continue;const color=rgb(c,r).map(v=>Math.min(255,v*c.gain));if(plain(color))plainColors.push(color);}
if(plainColors.length<50)throw Error('Insufficient ceiling paint support');const fallback=[0,1,2].map(k=>median(plainColors.map(c=>c[k])));
// Fit only low-frequency paint illumination. Extrapolated pixels remain estimates.
const paintSamples=[];
for(let v=0;v<40;v++)for(let u=0;u<20;u++){const uu=(u+.5)/20,vv=(v+.5)/40,p=at(uu,vv);for(const c of chosen){const r=project(p,c);if(!r||maskWeight(r,c)<.9)continue;const color=rgb(c,r).map(v=>Math.min(255,v*c.gain));if(plain(color))paintSamples.push({basis:[1,uu-.5,vv-.5],color});}}
if(paintSamples.length<30)throw Error('Insufficient observed paint for continuous illumination');
const solve=(matrix,rhs)=>{const a=matrix.map((row,i)=>[...row,rhs[i]]);for(let i=0;i<3;i++){let pivot=i;for(let j=i+1;j<3;j++)if(Math.abs(a[j][i])>Math.abs(a[pivot][i]))pivot=j;[a[i],a[pivot]]=[a[pivot],a[i]];if(Math.abs(a[i][i])<1e-10)throw Error('Degenerate paint fit');const d=a[i][i];for(let k=i;k<4;k++)a[i][k]/=d;for(let j=0;j<3;j++)if(j!==i){const f=a[j][i];for(let k=i;k<4;k++)a[j][k]-=f*a[i][k];}}return a.map(r=>r[3]);};
const illumination=[0,1,2].map(channel=>{let coefficients=[fallback[channel],0,0];for(let iteration=0;iteration<5;iteration++){const m=Array.from({length:3},()=>[0,0,0]),b=[0,0,0];for(const s of paintSamples){const error=Math.abs(s.color[channel]-s.basis.reduce((sum,v,i)=>sum+v*coefficients[i],0)),weight=iteration?Math.min(1,12/Math.max(1,error)):1;for(let i=0;i<3;i++){b[i]+=weight*s.basis[i]*s.color[channel];for(let j=0;j<3;j++)m[i][j]+=weight*s.basis[i]*s.basis[j];}}m[1][1]+=paintSamples.length*.015;m[2][2]+=paintSamples.length*.015;coefficients=solve(m,b);}return coefficients;});
const paintRange=[0,1,2].map(k=>{const a=paintSamples.map(s=>s.color[k]).sort((a,b)=>a-b);return[a[Math.floor(a.length*.05)]-5,a[Math.floor(a.length*.95)]+5];});
const background=(u,v)=>illumination.map((a,k)=>T.MathUtils.clamp(a[0]+a[1]*(u-.5)+a[2]*(v-.5),...paintRange[k]));
const width=1024,height=2048,data=Buffer.alloc(width*height*4,255),used=new Map();let realPixels=0,disagreementPixels=0;
for(let y=0;y<height;y++)for(let x=0;x<width;x++){
 const p=at((x+.5)/width,1-(y+.5)/height),samples=[];
 for(const c of chosen){const r=project(p,c);if(!r)continue;const facing=c.center.clone().sub(p).normalize().dot(normal),edge=Math.min(r.x/c.w,1-r.x/c.w,r.y/c.h,1-r.y/c.h);if(facing<.2)continue;const feather=maskWeight(r,c),weight=Math.pow(facing,2)*Math.pow(c.f/r.z,2)*Math.min(1,edge/.15)**2*feather**2,color=rgb(c,r).map(v=>T.MathUtils.clamp(v*c.gain,0,255));samples.push({c,weight,color,feather});}
 const paint=background((x+.5)/width,1-(y+.5)/height);let color=paint;
 if(samples.length){realPixels++;const winner=samples.reduce((a,b)=>a.weight>b.weight?a:b);used.set(winner.c.name,(used.get(winner.c.name)||0)+1);const values=samples.map(s=>luma(s.color));
  if(Math.max(...values)-Math.min(...values)>22){color=winner.color;disagreementPixels++;}
  else{const total=samples.reduce((s,v)=>s+v.weight,0);color=[0,1,2].map(k=>samples.reduce((s,v)=>s+v.color[k]*v.weight,0)/total);}
  const feather=Math.max(...samples.map(s=>s.feather));color=color.map((v,k)=>v*feather+paint[k]*(1-feather));
 }const offset=(y*width+x)*4;for(let k=0;k<3;k++)data[offset+k]=Math.round(color[k]);
}
if(realPixels/(width*height)<.2)throw Error('Insufficient directly projected ceiling coverage');
const previousImage=jpeg.decode(primitive.getMaterial().getBaseColorTexture().getImage(),{useTArray:true,maxMemoryUsageInMB:200}),holdout=[];
for(const c of cameras.filter(c=>!chosen.includes(c)).sort((a,b)=>b.score-a.score).slice(0,4)){
 const imageBytes=await fs.readFile(path.join(config.images,c.name));c.image=jpeg.decode(imageBytes,{useTArray:true,maxMemoryUsageInMB:200});let oldError=0,newError=0,n=0;
 const old={image:previousImage,w:previousImage.width,h:previousImage.height},next={image:{data,width,height},w:width,h:height};
 for(let v=0;v<40;v++)for(let u=0;u<20;u++){const uu=(u+.5)/20,vv=(v+.5)/40,p=at(uu,vv),r=project(p,c);if(!r)continue;const reference=rgb(c,r),before=rgb(old,{x:uu*old.w,y:(1-vv)*old.h}),after=rgb(next,{x:uu*width,y:(1-vv)*height});for(let k=0;k<3;k++){oldError+=Math.abs(reference[k]-before[k]);newError+=Math.abs(reference[k]-after[k]);n++;}}
 if(n)holdout.push({image:c.name,channelSamples:n,beforeMeanAbsoluteError:oldError/n,afterMeanAbsoluteError:newError/n});delete c.image;
}
await fs.mkdir(out,{recursive:false});const correctionDir=path.join(out,'appearance-images');
for(const c of chosen){const image={width:c.w,height:c.h,data:Buffer.from(c.image.data)};for(let i=0;i<image.data.length;i+=4)for(let k=0;k<3;k++)image.data[i+k]=Math.round(Math.min(255,image.data[i+k]*c.gain));const dest=path.join(correctionDir,c.name);await fs.mkdir(path.dirname(dest),{recursive:true});await fs.writeFile(dest,jpeg.encode(image,97).data,{flag:'wx'});}
const textureBytes=jpeg.encode({width,height,data},96).data,texture=doc.createTexture('Techo: fotografías registradas de la nueva grabación').setMimeType('image/jpeg').setImage(textureBytes);primitive.setMaterial(primitive.getMaterial().clone().setBaseColorTexture(texture));ceiling.setExtras({...ceiling.getExtras(),appearanceOrigin:'registered-photographs-on-estimated-ceiling',sourceVideoSha256:config.sourceVideoSha256,metricAccuracyVerified:false});
if(before!==geometry())throw Error('Geometry, UVs, transforms or original photographic meshes changed');
const result=await encodeVerifiedMeshopt(io,doc),digest=hash(result.bytes),id=randomUUID(),versionId=randomUUID();if(result.bytes.length>40000000)throw Error('Mobile private model limit');
const report={id,versionId,sourceSha256:meta.sha256,sha256:digest,bytes:result.bytes.length,sourceVideoSha256:config.sourceVideoSha256,newSourceId:config.sourcePrefix.replace(/\/$/,''),registeredEligibleViews:cameras.length,
 views:chosen.map(c=>({name:c.name,photoSha256:c.photoSha256,tracks:c.trackCount,inlierTracks:c.inlierTracks,inlierFraction:c.inlierFraction,medianReprojectionErrorPixels:c.medianError,p95ReprojectionErrorPixels:c.p95Error,reviewedCeilingMask:c.mask,excludedLensGhostPixels:c.artifactPixels,exposureGain:c.gain,gridCoverage:c.coverage.length,winningPixels:used.get(c.name)||0})),
 texture:{width,height,sha256:hash(textureBytes),projectedPixels:realPixels,totalPixels:width*height,estimatedPlainPaintPixels:width*height-realPixels,disagreementPixels,estimatedFallbackColor:fallback},
 exposureOverlap:overlap,estimatedPaintIllumination:{observations:paintSamples.length,coefficients:illumination,clampedObservedRanges:paintRange},holdoutPhotometricComparison:holdout,holdoutPhotometricIsMetricCalibration:false,geometryExact:true,originalMeshPhotographsExact:true,allUVsExact:true,ceilingGeometryRemainsEstimated:true,metricAccuracyVerified:false,originalIncidentsMigrated:false,paidCalls:0,physicalIPhonePending:true};
const next={...meta,id,versionId,name:'SALÓN — REALISTA SIMULADO · techo y entrada',modelVersion:'hybrid-'+digest.slice(0,32),bytes:result.bytes.length,sha256:digest,createdAt:new Date().toISOString(),provenance:{...meta.provenance,parentVersionId:meta.versionId,parentModelSha256:meta.sha256,sourceVideoHashes:[...new Set([...(meta.provenance.sourceVideoHashes||[]),config.sourceVideoSha256])],ceilingPhotoRefinement:report,compression:result.proof,reviewState:'awaiting-owner-physical-review'}};
delete next.reviewDisposition;delete next.provenance.reviewDisposition;
await fs.writeFile(path.join(out,'model.glb'),result.bytes,{flag:'wx'});await fs.writeFile(path.join(out,'manifest.json'),JSON.stringify(next,null,2),{flag:'wx'});await fs.writeFile(path.join(out,'CEILING_REVIEW.json'),JSON.stringify(report,null,2),{flag:'wx'});await fs.writeFile(path.join(out,'ceiling-texture.jpg'),textureBytes,{flag:'wx'});
if(hash(await fs.readFile(path.join(source,'model.glb')))!==meta.sha256||hash(await fs.readFile(config.sourceVideo))!==config.sourceVideoSha256)throw Error('Source changed');console.log(JSON.stringify(report));
