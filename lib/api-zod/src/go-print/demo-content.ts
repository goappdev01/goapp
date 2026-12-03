// Closed, synthetic DEMO content. No file input, parser, customer text or network I/O.
export type DemoRaster = {width:number;height:number;pixels:Uint8Array};
const font:Record<string,string>={
 A:"01110 10001 10001 11111 10001 10001 10001", C:"01111 10000 10000 10000 10000 10000 01111",
 D:"11110 10001 10001 10001 10001 10001 11110", E:"11111 10000 10000 11110 10000 10000 11111",
 F:"11111 10000 10000 11110 10000 10000 10000", G:"01110 10001 10000 10111 10001 10001 01110",
 I:"11111 00100 00100 00100 00100 00100 11111", L:"10000 10000 10000 10000 10000 10000 11111",
 M:"10001 11011 10101 10101 10001 10001 10001", N:"10001 11001 10101 10011 10001 10001 10001",
 O:"01110 10001 10001 10001 10001 10001 01110", P:"11110 10001 10001 11110 10000 10000 10000",
 R:"11110 10001 10001 11110 10100 10010 10001", S:"01111 10000 10000 01110 00001 00001 11110",
 T:"11111 00100 00100 00100 00100 00100 00100", U:"10001 10001 10001 10001 10001 10001 01110",
 B:"11110 10001 10001 11110 10001 10001 11110", "1":"00100 01100 00100 00100 00100 00100 01110",
};
export function demoRaster(kind:"shop_qr"|"test_page"|"fixture_pdf",matrix?:{size:number;get(x:number,y:number):boolean|number}):DemoRaster {
 if(kind==="shop_qr"){
  if(!matrix||matrix.size<21||matrix.size>177)throw Error("INVALID_DEMO_QR");
  const scale=4,width=(matrix.size+8)*scale,pixels=new Uint8Array(width*width*3).fill(255);
  for(let y=0;y<matrix.size;y++)for(let x=0;x<matrix.size;x++)if(matrix.get(y,x))for(let dy=0;dy<scale;dy++)for(let dx=0;dx<scale;dx++){const at=(((y+4)*scale+dy)*width+(x+4)*scale+dx)*3;pixels[at]=pixels[at+1]=pixels[at+2]=0;}
  return {width,height:width,pixels};
 }
 const width=360,height=480,pixels=new Uint8Array(width*height*3).fill(255);
 function dot(x:number,y:number){if(x<0||y<0||x>=width||y>=height)return;const at=(y*width+x)*3;pixels[at]=pixels[at+1]=pixels[at+2]=0;}
 function text(value:string,y:number){let x=18;for(const c of value){const rows=font[c]?.split(" ");if(rows)for(let r=0;r<7;r++)for(let col=0;col<5;col++)if(rows[r][col]==="1")for(let dy=0;dy<2;dy++)for(let dx=0;dx<2;dx++)dot(x+col*2+dx,y+r*2+dy);x+=12;}}
 text("GO IMPRIMIR",28);text("DEMO",62);text(kind==="fixture_pdf"?"PDF FICTICIO":"PAGINA DE PRUEBA",105);text("SIN DATOS PERSONALES",145);
 for(let x=18;x<342;x++){dot(x,190);dot(x,440);}for(let y=190;y<=440;y++){dot(18,y);dot(341,y);}
 for(let x=28;x<330;x+=10)for(let y=210;y<425;y++)if((Math.floor(x/10)+Math.floor(y/10))%2===0)for(let dx=0;dx<4;dx++)dot(x+dx,y);
 return {width,height,pixels};
}
export function demoFixturePdf():Uint8Array {
 const raster=demoRaster("fixture_pdf"),encode=(s:string)=>Uint8Array.from(s,c=>c.charCodeAt(0)),parts:Uint8Array[]=[encode("%PDF-1.4\n")],offsets=[0];let length=parts[0].length;
 function add(p:Uint8Array){parts.push(p);length+=p.length;}
 function object(id:number,body:Uint8Array[]){offsets[id]=length;add(encode(id+" 0 obj\n"));for(const p of body)add(p);add(encode("\nendobj\n"));}
 object(1,[encode("<< /Type /Catalog /Pages 2 0 R >>")]);object(2,[encode("<< /Type /Pages /Count 1 /Kids [3 0 R] >>")]);
 object(3,[encode("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.276 841.890] /Resources << /XObject << /D 4 0 R >> >> /Contents 5 0 R >>")]);
 object(4,[encode(`<< /Type /XObject /Subtype /Image /Width ${raster.width} /Height ${raster.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Length ${raster.pixels.length} >>\nstream\n`),raster.pixels,encode("\nendstream")]);
 const content="q 420 0 0 560 87.638 140.945 cm /D Do Q\n";object(5,[encode(`<< /Length ${encode(content).length} >>\nstream\n${content}endstream`)]);
 const xref=length;add(encode("xref\n0 6\n0000000000 65535 f \n"+offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
 const result=new Uint8Array(length);let at=0;for(const p of parts){result.set(p,at);at+=p.length;}return result;
}
