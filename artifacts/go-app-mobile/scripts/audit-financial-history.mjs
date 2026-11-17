// Read-only audit. Run from the repository root. Never reads bridge files or credentials.
import {execFileSync} from 'node:child_process';

const git = args => execFileSync('git', args, {maxBuffer: 256 * 1024 * 1024});
const objects = git(['cat-file', '--batch-all-objects', '--batch-check=%(objectname) %(objecttype) %(objectsize)'])
  .toString().trim().split(/\r?\n/).map(line => {const [id,type,size]=line.split(' ');return {id,type,size:Number(size)};});
function batch(ids, consume) {
  for(let index=0;index<ids.length;index+=40){
    const part=ids.slice(index,index+40),data=execFileSync('git',['cat-file','--batch'],{input:part.join('\n')+'\n',maxBuffer:256*1024*1024});
    let offset=0;
    for(const id of part){const end=data.indexOf(10,offset),header=data.subarray(offset,end).toString(),size=Number(header.split(' ')[2]);offset=end+1;consume(id,data.subarray(offset,offset+size));offset+=size+1;}
  }
}
const trees=new Map(),roots=new Set(),commits=objects.filter(o=>o.type==='commit');
batch(commits.map(o=>o.id),(_id,data)=>{const tree=/^tree ([a-f0-9]+)/.exec(data.toString());if(tree)roots.add(tree[1]);});
batch(objects.filter(o=>o.type==='tree').map(o=>o.id),(id,data)=>{
  const entries=[];let offset=0;
  while(offset<data.length){const space=data.indexOf(32,offset),nul=data.indexOf(0,space);entries.push({tree:data.subarray(offset,space).toString()==='40000',name:data.subarray(space+1,nul).toString(),id:data.subarray(nul+1,nul+21).toString('hex')});offset=nul+21;}
  trees.set(id,entries);
  // Also include disconnected project root trees which have no commit.
  if(entries.some(e=>e.tree&&['artifacts','lib','docs','development'].includes(e.name)))roots.add(id);
});
const safe=path=>!/^tools\//.test(path);
const excluded=path=>/(^|\/)(tools|node_modules|\.git|\.env[^/]*|[^/]*(?:secret|credential|token|session|auth-cache)[^/]*|(?:edge|chrome|browser)[^/]*profile[^/]*)(\/|$)/i.test(path);
const textFile=path=>/\.(?:[cm]?[jt]sx?|jsonl?|csv|tsv|sql|md|txt|ya?ml|patch|html|xml|svg|log)$/i.test(path);
const paths=new Map(),visited=new Set();
function visit(id,prefix=''){
  const visitKey=id+'|'+prefix;if(visited.has(visitKey))return;visited.add(visitKey);
  for(const entry of trees.get(id)||[]){const path=prefix+entry.name;if(excluded(path))continue;if(entry.tree){visit(entry.id,path+'/');continue;}
    if(safe(path)&&textFile(path)){if(!paths.has(entry.id))paths.set(entry.id,new Set());paths.get(entry.id).add(path);}
  }
}
for(const root of roots)visit(root);
const groups={mentions58:[],fictional46086:[],marketData:[],activityNames:[],countryCounts:[]};
const matches=[];
batch([...paths.keys()],(id,data)=>{
  if(data.includes(0))return;
  const text=data.toString(),names=[...paths.get(id)].sort(),normalized=text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const tags=[];
  if(/58\s+(?:registros|records|mercados|cantidades|datos|empresas)/.test(normalized))tags.push('mentions58');
  if(/46[., ]?086/.test(normalized))tags.push('fictional46086');
  if(/(?:referenceyear|sourceorganization|marketcompanies|go-finance-market|go_finance_private|companies\s*[:=])/.test(normalized))tags.push('marketData');
  if(/(?:peluquer|hairdress|barber|coiffeur|coiffure|friseur|parrucchier|restaurantes?|restaurants?|imprentas?|impresion|imprim|printing|printshop)/.test(normalized))tags.push('activityNames');
  if(/\d{3,}/.test(normalized)&&/\b(?:espana|spain|espagne|francia|france|alemania|germany|deutschland|italia|italy|reino unido|united kingdom|estados unidos|united states|paises bajos|netherlands|brasil|brazil|mexico|colombia|japon|japan|corea|korea|emiratos|emirates|belgica|belgium|suiza|switzerland|polonia|poland|australia|canada|china|india)\b/.test(normalized))tags.push('countryCounts');
  if(tags.length){const item={blob:id,paths:names,tags};matches.push(item);for(const tag of tags)groups[tag].push(item);}
});
const remote=git(['-c','credential.helper=','-c','credential.interactive=never','ls-remote','--heads','--tags','origin']).toString().trim().split(/\r?\n/).map(line=>{const [id,ref]=line.split(/\s+/);return {id,ref,available:objects.some(o=>o.id===id)};});
const reachable=git(['rev-list','--all','--reflog','--count']).toString().trim();
console.log(JSON.stringify({head:git(['rev-parse','HEAD']).toString().trim(),objects:objects.length,commits:commits.length,reachableAndReflogCommits:Number(reachable),rootTrees:roots.size,scannedProjectTextBlobs:paths.size,refs:git(['for-each-ref','--format=%(refname)']).toString().trim().split(/\r?\n/).length,stashes:git(['stash','list']).toString().trim().split(/\r?\n/).filter(Boolean).length,remote,counts:Object.fromEntries(Object.entries(groups).map(([key,value])=>[key,value.length])),groups},null,2));
