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
function triangleKeys(indices){
 const keys=[];
 for(let i=0;i<indices.length;i+=3){const a=indices.subarray(i,i+3);const j=a[0]<=a[1]&&a[0]<=a[2]?0:a[1]<=a[2]?1:2;
  keys.push(`${a[j]},${a[(j+1)%3]},${a[(j+2)%3]}`);}
 return keys.sort();
}
/** Change storage order only, retaining every oriented triangle and UV seam. */
export async function reorderVerifiedMesh(doc){
 await MeshoptEncoder.ready;let vertices=0,triangles=0;
 for(const mesh of doc.getRoot().listMeshes())for(const primitive of mesh.listPrimitives()){
  if(primitive.getMode()!==4||primitive.listTargets().length)throw Error('Unsupported primitive for exact reorder');
  const index=primitive.getIndices(), original=index.getArray(), reordered=Uint32Array.from(original);
  const count=primitive.getAttribute('POSITION').getCount();
  const [remap,unique]=MeshoptEncoder.reorderMesh(reordered,true,true);
  if(unique!==count||remap.length!==count)throw Error('Reorder would remove or add vertices');
  const inverse=new Uint32Array(count),seen=new Uint8Array(count);
  for(let i=0;i<count;i++){const next=remap[i];if(next>=count||seen[next])throw Error('Invalid vertex bijection');seen[next]=1;inverse[next]=i;}
  const recovered=Uint32Array.from(reordered,i=>inverse[i]);
  const before=triangleKeys(original),after=triangleKeys(recovered);
  if(before.length!==after.length||before.some((key,i)=>key!==after[i]))throw Error('Reorder changed oriented triangles');
  for(const accessor of primitive.listAttributes()){
   if(accessor.getCount()!==count)throw Error('Inconsistent vertex stream');
   const data=accessor.getArray(),size=accessor.getElementSize(),out=new data.constructor(data.length);
   for(let i=0;i<count;i++)for(let j=0;j<size;j++)out[remap[i]*size+j]=data[i*size+j];
   for(let i=0;i<count;i++)for(let j=0;j<size;j++)if(!Object.is(data[i*size+j],out[remap[i]*size+j]))throw Error('Reorder changed vertex attributes');
   accessor.setArray(out);
  }
  index.setArray(reordered);vertices+=count;triangles+=original.length/3;
 }
 return {storageOrderOnly:true,vertexAttributesPreservedByBijection:true,orientedTriangleMultisetExact:true,
  materialAssignmentsUnchanged:true,texturePixelsChanged:false,vertices,triangles,trianglesRemoved:0};
}
export async function encodeVerifiedMeshopt(io,doc){
 await registerMeshopt(io);const before=geometryFingerprint(doc);
 doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method:EXTMeshoptCompression.EncoderMethod.QUANTIZE});
 const bytes=await io.writeBinary(doc),decoded=await io.readBinary(bytes);
 if(geometryFingerprint(decoded)!==before)throw Error('Compression changed stored geometry, orientation, UVs or photographs');
 return {bytes,proof:{codec:'EXT_meshopt_compression',storedAttributesExact:true,orientedTrianglesExact:true,texturesExact:true,worldTransformsExact:true,trianglesRemoved:0,furtherQuantization:false}};
}
