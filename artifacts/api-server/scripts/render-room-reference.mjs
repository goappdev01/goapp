#!/usr/bin/env node
/** Deterministic CPU appearance audit. Not an interactive viewer or proof of mobile performance. */
import fs from 'node:fs/promises';import path from 'node:path';import {createHash}from'node:crypto';import{createRequire}from'node:module';
import{NodeIO}from'@gltf-transform/core';import{ALL_EXTENSIONS}from'@gltf-transform/extensions';import{registerMeshopt}from'./space-model-meshopt.mjs';
import * as T from '../../go-app-mobile/node_modules/three/build/three.module.js';
const jpeg=createRequire(new URL('../../go-app-mobile/package.json',import.meta.url))('jpeg-js');
const[folder,out,viewArg]=process.argv.slice(2);if(!out)throw Error('Usage: model-folder output.jpg [camera.json]');
const meta=JSON.parse(await fs.readFile(path.join(folder,'manifest.json'),'utf8')),bytes=await fs.readFile(path.join(folder,'model.glb'));
if(createHash('sha256').update(bytes).digest('hex')!==meta.sha256)throw Error('Model changed');
const view=viewArg?JSON.parse((await fs.readFile(viewArg,'utf8')).replace(/^\uFEFF/,'')):meta.initialCamera,width=view.width||960,height=view.height||720;
const position=new T.Vector3(view.position.x,view.position.y,view.position.z),rotation=new T.Quaternion().setFromEuler(new T.Euler(view.pitch,Math.PI+view.yaw,0,'YXZ')),inverse=new T.Matrix4().compose(position,rotation,new T.Vector3(1,1,1)).invert(),f=height/(2*Math.tan(Math.PI/6));
const image={width,height,data:Buffer.alloc(width*height*4,255)},depth=new Float64Array(width*height).fill(Infinity),surface=new Uint16Array(width*height),textures=new Map();let serial=0,triangles=0;
for(let i=0;i<width*height;i++){image.data.set([19,33,57,255],i*4);}
const io=await registerMeshopt(new NodeIO().registerExtensions(ALL_EXTENSIONS)),doc=await io.readBinary(bytes);
for(const node of doc.getRoot().listNodes())if(node.getMesh())for(const primitive of node.getMesh().listPrimitives()){
 serial++;const material=primitive.getMaterial(),texture=material.getBaseColorTexture();if(!texture)throw Error('Photo required');
 if(!textures.has(texture))textures.set(texture,jpeg.decode(texture.getImage(),{useTArray:true,maxMemoryUsageInMB:400}));const photo=textures.get(texture);
 const pos=primitive.getAttribute('POSITION'),uv=primitive.getAttribute('TEXCOORD_0'),idx=primitive.getIndices().getArray(),matrix=inverse.clone().multiply(new T.Matrix4().fromArray(node.getWorldMatrix())),points=[],coordinates=[];
 for(let i=0;i<pos.getCount();i++){const p=[],tc=[];pos.getElement(i,p);uv.getElement(i,tc);const v=new T.Vector3(...p).applyMatrix4(matrix),z=-v.z;points.push({x:width/2+f*v.x/z,y:height/2-f*v.y/z,z,xc:v.x,yc:v.y});coordinates.push(tc);}
 for(let face=0;face<idx.length;face+=3){triangles++;const ids=[idx[face],idx[face+1],idx[face+2]],q=ids.map(i=>points[i]),t=ids.map(i=>coordinates[i]);
  let polygon=q.map((v,i)=>({...v,tc:t[i]}));if(q.some(v=>v.z<.01)){const clipped=[];for(let j=0;j<3;j++){const a=polygon[j],b=polygon[(j+1)%3];if(a.z>=.01)clipped.push(a);if((a.z>=.01)!==(b.z>=.01)){const r=(.01-a.z)/(b.z-a.z),xc=a.xc+(b.xc-a.xc)*r,yc=a.yc+(b.yc-a.yc)*r;clipped.push({x:width/2+f*xc/.01,y:height/2-f*yc/.01,z:.01,xc,yc,tc:a.tc.map((v,k)=>v+(b.tc[k]-v)*r)});}}polygon=clipped;}
  for(let fan=1;fan<polygon.length-1;fan++){
  const [a,b,c]=[polygon[0],polygon[fan],polygon[fan+1]],t=[a.tc,b.tc,c.tc],x0=Math.max(0,Math.floor(Math.min(a.x,b.x,c.x))),x1=Math.min(width-1,Math.ceil(Math.max(a.x,b.x,c.x))),y0=Math.max(0,Math.floor(Math.min(a.y,b.y,c.y))),y1=Math.min(height-1,Math.ceil(Math.max(a.y,b.y,c.y)));
  const d=(b.y-c.y)*(a.x-c.x)+(c.x-b.x)*(a.y-c.y);if(Math.abs(d)<1e-8)continue;
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const aa=((b.y-c.y)*(x+.5-c.x)+(c.x-b.x)*(y+.5-c.y))/d,bb=((c.y-a.y)*(x+.5-c.x)+(a.x-c.x)*(y+.5-c.y))/d,cc=1-aa-bb;if(Math.min(aa,bb,cc)<0)continue;
   const z=1/(aa/a.z+bb/b.z+cc/c.z),i=y*width+x;if(z>=depth[i])continue;depth[i]=z;surface[i]=serial;
   const weights=[aa/a.z*z,bb/b.z*z,cc/c.z*z],u=weights.reduce((sum,w,k)=>sum+w*t[k][0],0),v=weights.reduce((sum,w,k)=>sum+w*t[k][1],0),xx=Math.max(0,Math.min(photo.width-1,u*photo.width-.5)),yy=Math.max(0,Math.min(photo.height-1,v*photo.height-.5)),px=Math.floor(xx),py=Math.floor(yy),fx=xx-px,fy=yy-py;
   for(let channel=0;channel<3;channel++){const at=(dx,dy)=>photo.data[(Math.min(photo.height-1,py+dy)*photo.width+Math.min(photo.width-1,px+dx))*4+channel];image.data[i*4+channel]=Math.round((at(0,0)*(1-fx)+at(1,0)*fx)*(1-fy)+(at(0,1)*(1-fx)+at(1,1)*fx)*fy);}
  }
 }}
}
await fs.writeFile(out,jpeg.encode(image,96).data,{flag:'wx'});await fs.writeFile(out+'.surface.bin',Buffer.from(surface.buffer),{flag:'wx'});
console.log(JSON.stringify({modelSha256:meta.sha256,width,height,triangles,output:out,comparisonOnly:true,camera:view}));
