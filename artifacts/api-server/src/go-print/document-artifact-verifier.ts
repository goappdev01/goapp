import { inflateSync } from "node:zlib";
import { DOCUMENT_SECURITY, normalizedDocumentMetadataSchema, type NormalizedDocumentMetadata } from "@workspace/api-zod/go-print";
import { preflightPrintFile } from "./files";

const invalid=():never=>{throw Error("INVALID_NORMALIZED_DOCUMENT");};
const same=(a:Buffer,b:string|Buffer)=>{if(!a.equals(typeof b==="string"?Buffer.from(b):b))invalid();};

// This is NOT a general PDF renderer/parser. It accepts only our deliberately
// tiny output grammar: RGB Flate image, fixed paint command, fixed page/catalog.
// All offsets, lengths and references must be canonical. Nothing from an
// untrusted converter is trusted merely because its manifest says "raster".
export function verifyNormalizedPdf(pdf:Buffer,input:NormalizedDocumentMetadata){
  const metadata=normalizedDocumentMetadataSchema.parse(input),pages=metadata.pages.length;
  if(pdf.length>DOCUMENT_SECURITY.maxArtifactBytes)invalid();
  const header=Buffer.from('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n','latin1');same(pdf.subarray(0,header.length),header);
  const tail=/startxref\n([0-9]{1,9})\n%%EOF\n$/.exec(pdf.subarray(-100).toString('ascii'));if(!tail)invalid();
  const start=Number(tail![1]);if(start<header.length||start>=pdf.length)invalid();
  const table=/^xref\n0 ([0-9]+)\n0000000000 65535 f \n((?:[0-9]{10} 00000 n \n)+)trailer\n<< \/Size ([0-9]+) \/Root 1 0 R >>\nstartxref\n([0-9]+)\n%%EOF\n$/.exec(pdf.subarray(start).toString('ascii'));
  const count=pages*3+3;
  if(!table||Number(table[1])!==count||Number(table[3])!==count||Number(table[4])!==start)invalid();
  const offsets=table![2].trimEnd().split('\n').map(line=>Number(line.slice(0,10)));if(offsets.length!==count-1)invalid();
  const physical=[...Array.from({length:pages*3},(_,i)=>i+3),1,2],objects=new Map<number,Buffer>();let expected=header.length;
  for(const [i,id] of physical.entries()){
    const offset=offsets[id-1],next=i===physical.length-1?start:offsets[physical[i+1]-1];
    if(offset!==expected||next<=offset||next>start)invalid();objects.set(id,pdf.subarray(offset,next));expected=next;
  }
  same(objects.get(1)!,"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  same(objects.get(2)!,`2 0 obj\n<< /Type /Pages /Count ${pages} /Kids [${metadata.pages.map((_,i)=>`${3+i*3} 0 R`).join(' ')}] >>\nendobj\n`);
  for(const [index,page] of metadata.pages.entries()){
    const id=3+index*3,definition=objects.get(id)!.toString('ascii');
    const match=new RegExp(`^${id} 0 obj\\n<< /Type /Page /Parent 2 0 R /MediaBox \\[0 0 ([0-9]+\\.[0-9]{4}) ([0-9]+\\.[0-9]{4})\\] /Resources << /XObject << /P ${id+1} 0 R >> >> /Contents ${id+2} 0 R >>\\nendobj\\n$`).exec(definition);
    if(!match||Math.abs(Number(match[1])-page.width_pt)>.000051||Math.abs(Number(match[2])-page.height_pt)>.000051)invalid();
    const content=`q ${match![1]} 0 0 ${match![2]} 0 0 cm /P Do Q\n`;
    same(objects.get(id+2)!,`${id+2} 0 obj\n<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}endstream\nendobj\n`);
    const image=objects.get(id+1)!,imageHeader=new RegExp(`^${id+1} 0 obj\\n<< /Type /XObject /Subtype /Image /Width ${page.width_px} /Height ${page.height_px} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ([0-9]{1,9}) >>\\nstream\\n`).exec(image.subarray(0,400).toString('ascii'));
    if(!imageHeader)invalid();const begin=Buffer.byteLength(imageHeader![0]),length=Number(imageHeader![1]),suffix=Buffer.from('\nendstream\nendobj\n');
    if(length<1||image.length!==begin+length+suffix.length)invalid();same(image.subarray(begin+length),suffix);
    const packed=image.subarray(begin,begin+length),result=inflateSync(packed,{maxOutputLength:page.width_px*page.height_px*3,info:true}) as unknown as {buffer:Buffer;engine:{bytesWritten:number}};
    if(result.buffer.length!==page.width_px*page.height_px*3||result.engine.bytesWritten!==packed.length)invalid();result.buffer.fill(0);
  }
}
export function verifyNormalizedPreview(png:Buffer){
  if(png.length>DOCUMENT_SECURITY.maxPreviewBytes)invalid();preflightPrintFile(png,'image/png');
  const width=png.readUInt32BE(16),height=png.readUInt32BE(20);
  if(width>1200||height>1200||png[24]!==8||png[25]!==2||png[26]!==0||png[27]!==0||png[28]!==0)invalid();
  const chunks:Buffer[]=[];let offset=8,stage=0;
  while(offset<png.length){const n=png.readUInt32BE(offset),type=png.toString('ascii',offset+4,offset+8);
    if(type==='IHDR'){if(stage!==0)invalid();stage=1;}else if(type==='IDAT'){if(stage!==1&&stage!==2)invalid();stage=2;chunks.push(png.subarray(offset+8,offset+8+n));}else if(type==='IEND'){if(stage!==2)invalid();stage=3;}else invalid();offset+=n+12;
  }
  if(stage!==3)invalid();const packed=Buffer.concat(chunks),stride=width*3+1,result=inflateSync(packed,{maxOutputLength:stride*height,info:true}) as unknown as {buffer:Buffer;engine:{bytesWritten:number}};
  if(result.buffer.length!==stride*height||result.engine.bytesWritten!==packed.length)invalid();
  for(let y=0;y<height;y++)if(result.buffer[y*stride]>4)invalid();result.buffer.fill(0);
}
export function verifyNormalizedDocument(result:{metadata:NormalizedDocumentMetadata;pdf:Buffer;previews:Buffer[]}){
  verifyNormalizedPdf(result.pdf,result.metadata);
  if(result.previews.length!==result.metadata.pages.length)invalid();for(const preview of result.previews)verifyNormalizedPreview(preview);
}
