/** Compress stored buffers without simplification, resampling, or further quantisation. */
import {createHash} from 'node:crypto';
import {EXTMeshoptCompression} from '@gltf-transform/extensions';
import {MeshoptEncoder,MeshoptDecoder} from 'meshoptimizer';
const hash=b=>createHash('sha256').update(b).digest('hex');
const arrayHash=a=>hash(Buffer.from(a.buffer,a.byteOffset,a.byteLength));
function orientedIndices(a){
 const canonical=new Uint32Array(a.length);
 for(let i=0;i<a.length;i+=3){const j=a[i]<=a[i+1]&&a[i]<=a[i+2]?0:a[i+1]<=a[i+2]?1:2;
  canonical[i]=a[i+j];canonical[i+1]=a[i+(j+1)%3];canonical[i+2]=a[i+(j+2)%3];}
 return arrayHash(canonical);
}
export function geometryFingerprint(doc){
 return JSON.stringify({meshes:doc.getRoot().listMeshes().map(m=>m.listPrimitives().map(p=>({mode:p.getMode(),indices:orientedIndices(p.getIndices().getArray()),
  attributes:p.listSemantics().sort().map(key=>{const a=p.getAttribute(key);return {key,type:a.getType(),normalized:a.getNormalized(),hash:arrayHash(a.getArray())};})}))),
  nodes:doc.getRoot().listNodes().map(n=>({name:n.getName(),matrix:n.getWorldMatrix()})),textures:doc.getRoot().listTextures().map(t=>hash(t.getImage()))});
}
export async function registerMeshopt(io){await Promise.all([MeshoptEncoder.ready,MeshoptDecoder.ready]);return io.registerDependencies({'meshopt.encoder':MeshoptEncoder,'meshopt.decoder':MeshoptDecoder});}
export async function encodeVerifiedMeshopt(io,doc){
 await registerMeshopt(io);const before=geometryFingerprint(doc);
 doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method:EXTMeshoptCompression.EncoderMethod.QUANTIZE});
 const bytes=await io.writeBinary(doc),decoded=await io.readBinary(bytes);
 if(geometryFingerprint(decoded)!==before)throw Error('Compression changed stored geometry, orientation, UVs or photographs');
 return {bytes,proof:{codec:'EXT_meshopt_compression',storedAttributesExact:true,orientedTrianglesExact:true,texturesExact:true,worldTransformsExact:true,trianglesRemoved:0,furtherQuantization:false}};
}
