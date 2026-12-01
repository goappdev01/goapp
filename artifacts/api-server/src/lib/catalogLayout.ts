import type { ImportedService } from "./catalogImport";

export type CatalogWord = { x: number; y: number; width: number; height: number; text: string; confidence: number; line?: string };
const median = (values: number[]) => [...values].sort((a,b)=>a-b)[Math.floor(values.length/2)] ?? 1;

export function catalogTsvWords(tsv: string): CatalogWord[] {
  return tsv.split(/\r?\n/).slice(1).map(line=>line.split("\t"))
    .filter(c=>c[0]==="5" && c.length>=12)
    .map(c=>({x:Number(c[6]),y:Number(c[7]),width:Number(c[8]),height:Number(c[9]),confidence:Number(c[10]),text:c.slice(11).join("\t").trim(),line:c.slice(1,5).join(":")}))
    .filter(w=>w.text && [w.x,w.y,w.width,w.height].every(Number.isFinite) && w.width>0 && w.height>0);
}

export function catalogPdfWords(xml: string): CatalogWord[] {
  const decode=(text:string)=>text.replace(/&#(x[0-9a-f]+|\d+);/gi,(_,code)=>String.fromCodePoint(code[0]==="x"?parseInt(code.slice(1),16):Number(code)))
    .replace(/&(?:amp|lt|gt|quot|apos);/g,entity=>({"&amp;":"&","&lt;":"<","&gt;":">","&quot;":'"',"&apos;":"'"}[entity]!));
  return [...xml.matchAll(/<word\s+xMin="([\d.]+)"\s+yMin="([\d.]+)"\s+xMax="([\d.]+)"\s+yMax="([\d.]+)"[^>]*>([\s\S]*?)<\/word>/g)]
    .map(c=>({x:+c[1],y:+c[2],width:+c[3]- +c[1],height:+c[4]- +c[2],confidence:100,text:decode(c[5])}));
}

/** Price columns define independent reading lanes. Never merge unrelated columns by their screen Y. */
export function extractCatalogLayout(input: CatalogWord[]): ImportedService[] {
  const words=input.filter(w=>w.confidence>=25 && w.text.length<=240).slice(0,20000);
  if (!words.length) return [];
  const height=median(words.filter(w=>/\p{L}/u.test(w.text)).map(w=>w.height));
  const currencyWords=words.filter(w=>/^(?:€|EUR)$/i.test(w.text));
  const prices: {word:CatalogWord;amount:number;right:number;cy:number}[]=[];
  for(const word of words) {
    const value=word.text.replace(/^€/," ").trim().replace(/(?:€|EUR)[.,;:]*$/i,"").replace(/[-–—]$/,"")
      .replace(/^(\d+)[’'](\d{1,2})$/,"$1.$2");
    const explicit=/€|EUR/i.test(word.text) || currencyWords.some(w=>w!==word
      && Math.abs(w.y+w.height/2-word.y-word.height/2)<height && w.x>=word.x && w.x-word.x-word.width<height);
    // Bare integers elsewhere on the page may be serving sizes, dates or allergen numbers.
    if(!/^\d{1,5}(?:[,.]\d{1,2})?$/.test(value) || !explicit && !/[,.]\d{2}$/.test(value)) continue;
    const amount=Number(value.replace(",","."));
    if(Number.isFinite(amount) && amount<=100000) prices.push({word,amount,right:word.x+word.width,cy:word.y+word.height/2});
  }
  if(!prices.length) return [];
  const clusters: {right:number;prices:typeof prices}[]=[];
  for(const price of prices.sort((a,b)=>a.right-b.right)) {
    let cluster=clusters.find(c=>Math.abs(c.right-price.right)<height*2.4);
    if(!cluster) clusters.push(cluster={right:price.right,prices:[]});
    cluster.prices.push(price);cluster.right=median(cluster.prices.map(p=>p.right));
  }
  const lanes=clusters.filter(c=>c.prices.length>=2 || clusters.length===1).sort((a,b)=>a.right-b.right);
  const result: ImportedService[]=[];const seen=new Set<string>();
  for(let n=0;n<lanes.length;n++) {
    const lane=lanes[n],left=n?lanes[n-1].right+Math.min(height*2.5,(lane.right-lanes[n-1].right)*.12):-Infinity;
    const priceWords=new Set(prices.map(p=>p.word));
    const textWords=words.filter(w=>w.x>=left && w.x+w.width<=lane.right+height*.4
      && !priceWords.has(w) && /[\p{L}\p{N}]/u.test(w.text) && !/^(?:EUR)$/i.test(w.text));
    const lines: {y:number;cy:number;height:number;words:CatalogWord[];text:string}[]=[];
    for(const word of textWords.sort((a,b)=>a.y-b.y || a.x-b.x)) {
      const cy=word.y+word.height/2;
      let line=lines.find(l=>Math.abs(l.cy-cy)<Math.min(l.height,word.height)*.5
        && (!word.line || l.words.some(w=>w.line===word.line)));
      if(!line) lines.push(line={y:word.y,cy,height:word.height,words:[],text:""});
      line.words.push(word);
    }
    for(const line of lines) line.text=line.words.sort((a,b)=>a.x-b.x).map(w=>w.text).join(" ")
      .replace(/\.{2,}|[·…]+/g," ").replace(/\s+/g," ").trim();
    lines.sort((a,b)=>a.cy-b.cy);
    const ordered=lane.prices.sort((a,b)=>a.cy-b.cy);let category="";
    const headings=new Set(lines.filter((l,i)=>l.text.length>=3 && l.text.length<=55 && l.text.split(/\s+/).length<=5
      && !/\d|[()]/.test(l.text) && !/^\(/.test(lines[i+1]?.text??"")
      && !ordered.some(p=>Math.abs(p.cy-l.cy)<height*1.4)
      && (!i || l.cy-lines[i-1].cy>height*1.2)
      && (i+1===lines.length || lines[i+1].cy-l.cy>height*1.2)));
    for(let i=0;i<ordered.length;i++) {
      const price=ordered[i],top=i?(ordered[i-1].cy+price.cy)/2:-Infinity;
      const bottom=i+1<ordered.length?(ordered[i+1].cy+price.cy)/2:price.cy+height*2;
      const previousHeading=lines.filter(l=>headings.has(l) && l.cy<price.cy).at(-1);
      if(previousHeading) category=previousHeading.text;
      const parts=lines.filter(l=>!headings.has(l) && l.cy>top && l.cy<=bottom
        && l.cy>=price.cy-height*3 && l.cy<=price.cy+height*2).sort((a,b)=>a.cy-b.cy);
      if(parts.length>1) {
        const first=parts[0],next=parts[1];
        if(first.text.length<=55 && first.text.split(/\s+/).length<=5 && !/\d|[()]/.test(first.text)
          && price.cy-first.cy>height*1.6 && next.cy-first.cy>height*1.2 && !/^\(/.test(next.text)) {
          category=first.text;parts.shift();
        }
      }
      // Distant photo captions / multiple price variants cannot be associated reliably by proximity alone.
      if(parts.length>5 || !parts.some(l=>Math.abs(l.cy-price.cy)<=height*1.3)) continue;
      const full=parts.map(p=>p.text).join(" ").replace(/\s+/g," ").trim();
      if(!full || /^(?:barra|sal[oó]n|tapa|raci[oó]n|precio|total|iva|personal|fuente)$/i.test(full)) continue;
      if(full.replace(/\b(?:barra|sal[oó]n|tapa|raci[oó]n|precio|total|iva|personal|fuente)\b/gi,"").replace(/[^\p{L}]/gu,"").length<3) continue;
      const separator=full.search(/\s+[—–]\s+|\s+\(/);
      const name=(separator<0?full:full.slice(0,separator)).trim();
      const description=separator<0?"":full.slice(separator).replace(/^[\s—–]+/,"").trim();
      if(name.length<2 || name.length>120 || !/\p{L}/u.test(name)) continue;
      const key=`${category}|${name}|${price.amount}`.toLocaleLowerCase("es");
      if(seen.has(key)) continue;seen.add(key);
      result.push({name,price:price.amount,duration:null,description,...(category?{category}:{}),needsReview:true});
      if(result.length>40) return result;
    }
  }
  return result;
}
