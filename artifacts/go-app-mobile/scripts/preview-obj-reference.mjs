#!/usr/bin/env node
/** Independent OBJ/MTL reference. Loopback only; preserves every source byte. */
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { join,resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import { randomBytes } from 'node:crypto';
const requireApi=createRequire(new URL('../../api-server/package.json',import.meta.url));
const {build}=requireApi('esbuild');
const [photoArg,modelArg]=process.argv.slice(2),photo=resolve(photoArg),model=resolve(modelArg);
const metadata=JSON.parse(await readFile(join(model,'manifest.json'),'utf8'));
const bytes=await readFile(join(model,'model.glb'));
const json=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
const rotation=json.nodes.find(node=>node.rotation)?.rotation||[0,0,0,1];
const prefix='/'+randomBytes(24).toString('hex');
const bundle=await build({stdin:{contents:`import * as THREE from 'three';
import{OBJLoader}from'three/examples/jsm/loaders/OBJLoader.js';
import{MTLLoader}from'three/examples/jsm/loaders/MTLLoader.js';
import{OrbitControls}from'three/examples/jsm/controls/OrbitControls.js';
const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setSize(innerWidth,innerHeight);renderer.setClearColor(0x15243a);document.body.appendChild(renderer.domElement);
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(60,innerWidth/innerHeight,.0001,10000),controls=new OrbitControls(camera,renderer.domElement);
const materials=await new MTLLoader().loadAsync('${prefix}/salon-reference.mtl');materials.preload();
const object=await new OBJLoader().setMaterials(materials).loadAsync('${prefix}/salon-reference.obj');
object.traverse(node=>{if(node.isMesh){const list=Array.isArray(node.material)?node.material:[node.material];
const replace=material=>new THREE.MeshBasicMaterial({map:material.map,side:THREE.DoubleSide});node.material=Array.isArray(node.material)?list.map(replace):replace(node.material);}});
const group=new THREE.Group();group.quaternion.fromArray(${JSON.stringify(rotation)});group.add(object);scene.add(group);
const box=new THREE.Box3().setFromObject(group),center=box.getCenter(new THREE.Vector3()),radius=box.getSize(new THREE.Vector3()).length()/2;
function overview(){camera.position.copy(center).add(new THREE.Vector3(radius*1.3,radius*.8,radius*1.3));controls.target.copy(center);controls.update();}
function interior(){const p=${JSON.stringify(metadata.initialCamera)};camera.position.set(p.position.x,p.position.y,p.position.z);controls.target.copy(camera.position).add(new THREE.Vector3(Math.sin(p.yaw)*Math.cos(p.pitch),Math.sin(p.pitch),Math.cos(p.yaw)*Math.cos(p.pitch)));controls.update();}
document.getElementById('overview').onclick=overview;document.getElementById('interior').onclick=interior;
renderer.domElement.addEventListener('pointerdown',event=>{
 const ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2(event.clientX/innerWidth*2-1,-event.clientY/innerHeight*2+1),camera);
 const hit=ray.intersectObject(group,true)[0];if(!hit?.uv)return;
 const material=Array.isArray(hit.object.material)?hit.object.material[hit.face.materialIndex]:hit.object.material;
 const image=material.map?.image;if(!image)return;const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
 const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
 const x=Math.min(image.width-1,Math.max(0,Math.floor(hit.uv.x*image.width))),y=Math.min(image.height-1,Math.max(0,Math.floor((1-hit.uv.y)*image.height)));
 const pixel=[...ctx.getImageData(x,y,1,1).data];
 document.getElementById('status').textContent=JSON.stringify({face:hit.faceIndex,uv:hit.uv.toArray(),material:hit.face.materialIndex,pixel,atlas:image.src.split('/').at(-1)});
});
interior();document.getElementById('status').textContent='OBJ original · fotografías sin conversión GLB';
function frame(){requestAnimationFrame(frame);renderer.render(scene,camera);}frame();
addEventListener('resize',()=>{renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();});`,resolveDir:fileURLToPath(new URL('../',import.meta.url)),loader:'js'},bundle:true,write:false,platform:'browser',format:'esm'});
const server=http.createServer((req,res)=>{
 const name=req.url?.startsWith(prefix+'/')?req.url.slice(prefix.length+1):null;
 if(name===''){res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});res.end(`<!doctype html><title>SALÓN — OBJ original</title><body style="margin:0"><div style="position:fixed;right:10px;top:10px;z-index:2"><button id="overview">Vista general</button><button id="interior">Interior</button></div><div id="status" style="position:fixed;bottom:0;color:white">Cargando OBJ original…</div><script type="module" src="${prefix}/reference.js"></script>`);}
 else if(name==='reference.js'){res.writeHead(200,{'Content-Type':'text/javascript'});res.end(bundle.outputFiles[0].text);}
 else if(name&&/^(salon-reference\.(obj|mtl)|salon-reference_material_\d+_map_Kd\.jpg)$/.test(name)){
  res.writeHead(200,{'Content-Type':name.endsWith('.jpg')?'image/jpeg':'text/plain','Cache-Control':'no-store'});
  const stream=createReadStream(join(photo,name));stream.on('error',()=>res.destroy());stream.pipe(res);
 }else{res.writeHead(404);res.end();}
});
server.listen(0,'127.0.0.1',()=>console.log(JSON.stringify({url:'http://127.0.0.1:'+server.address().port+prefix+'/',reference:'OBJLoader/MTLLoader, source photographs unchanged'})));
