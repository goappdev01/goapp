/** OpenMVS --empty-color 16711935: unobserved faces share one atlas texel.
 * JPEG chroma subsampling mixes the tiny magenta tile with its border. Require
 * both collapsed UVs and magenta dominance, never just a purple photographed pixel.
 */
export function isOpenMvsPlaceholderFace(coordinates,image){
  if(coordinates.length!==3||!coordinates.every(uv=>uv?.length===2&&uv.every(Number.isFinite)))throw Error('Invalid face UVs.');
  const first=coordinates[0];
  if(!coordinates.every(uv=>Math.abs(uv[0]-first[0])<1e-8&&Math.abs(uv[1]-first[1])<1e-8))return false;
  const x=Math.max(0,Math.min(image.width-1,Math.floor(first[0]*image.width)));
  const y=Math.max(0,Math.min(image.height-1,Math.floor((1-first[1])*image.height))),index=(y*image.width+x)*4;
  const [r,g,b]=image.data.subarray(index,index+3),minimum=Math.min(r,b);
  return minimum>90&&Math.max(r,b)>150&&g<minimum*.55;
}
