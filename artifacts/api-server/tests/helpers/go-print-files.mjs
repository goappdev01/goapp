import { deflateSync } from 'node:zlib';
export function testPdf(extra = '') {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] ${extra} >>`];
  let text = '%PDF-1.7\n'; const offsets = [0];
  objects.forEach((body,index)=>{ offsets.push(Buffer.byteLength(text)); text += `${index+1} 0 obj\n${body}\nendobj\n`; });
  const xref = Buffer.byteLength(text);
  text += `xref\n0 4\n0000000000 65535 f \n${offsets.slice(1).map(offset=>`${String(offset).padStart(10,'0')} 00000 n \n`).join('')}trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(text);
}
export function crc32(bytes) {
  let crc=0xffffffff; for (const byte of bytes) { crc^=byte; for(let i=0;i<8;i++)crc=(crc>>>1)^(0xedb88320&-(crc&1)); } return (crc^0xffffffff)>>>0;
}
export function pngChunk(type,data) {
  const output=Buffer.alloc(data.length+12); output.writeUInt32BE(data.length); output.write(type,4,'ascii'); data.copy(output,8);
  output.writeUInt32BE(crc32(output.subarray(4,output.length-4)),output.length-4); return output;
}
export function testPng(width=1,height=1) {
  const header=Buffer.alloc(13); header.writeUInt32BE(width); header.writeUInt32BE(height,4); header[8]=8; header[9]=6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),pngChunk('IHDR',header),pngChunk('IDAT',deflateSync(Buffer.from([0,255,0,0,255]))),pngChunk('IEND',Buffer.alloc(0))]);
}
// Bounded JPEG marker fixture for preflight, not a claim of complete decoding.
export function jpegMarkerFixture() { return Buffer.from([0xff,0xd8,0xff,0xc0,0,11,8,0,1,0,1,1,1,0x11,0,0xff,0xda,0,8,1,1,0,0,63,0,1,0xff,0xd9]); }

// Pixel-only synthetic derivative for security-protocol tests. It is never a
// scanner result, production converter or document released to a real printer.
export function testRasterPdf({pages=1,width=417,height=417,widthPt=100,heightPt=100}={}){
  const parts=[Buffer.from('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n','latin1')],offsets={},ids=[];let length=parts[0].length;
  const emit=(id,body)=>{offsets[id]=length;const object=Buffer.concat([Buffer.from(`${id} 0 obj\n`),Buffer.isBuffer(body)?body:Buffer.from(body),Buffer.from('\nendobj\n')]);parts.push(object);length+=object.length;};
  for(let i=0;i<pages;i++){
    const id=3+i*3,w=widthPt.toFixed(4),h=heightPt.toFixed(4),rgb=deflateSync(Buffer.alloc(width*height*3,255)),content=`q ${w} 0 0 ${h} 0 0 cm /P Do Q\n`;ids.push(id);
    emit(id,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /P ${id+1} 0 R >> >> /Contents ${id+2} 0 R >>`);
    emit(id+1,Buffer.concat([Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${rgb.length} >>\nstream\n`),rgb,Buffer.from('\nendstream')]));
    emit(id+2,`<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}endstream`);
  }
  emit(1,'<< /Type /Catalog /Pages 2 0 R >>');emit(2,`<< /Type /Pages /Count ${pages} /Kids [${ids.map(id=>`${id} 0 R`).join(' ')}] >>`);
  const xref=length,count=Object.keys(offsets).length+1;
  parts.push(Buffer.from(`xref\n0 ${count}\n0000000000 65535 f \n${Array.from({length:count-1},(_,i)=>`${String(offsets[i+1]).padStart(10,'0')} 00000 n \n`).join('')}trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  return Buffer.concat(parts);
}
export function testPreviewPng(){
  const header=Buffer.alloc(13);header.writeUInt32BE(1);header.writeUInt32BE(1,4);header[8]=8;header[9]=2;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),pngChunk('IHDR',header),pngChunk('IDAT',deflateSync(Buffer.from([0,255,255,255]))),pngChunk('IEND',Buffer.alloc(0))]);
}
