/** Scope a whole-file I/O budget to the Windows 8089 Metro process. No OS limits or dependencies are changed. */
const installed = Symbol.for('go.metro.windows-8089.io-budget.v1');
function createIoQueue(limit = 16) {
  if (!Number.isInteger(limit) || limit < 1) throw Error('INVALID_IO_LIMIT');
  let active=0,peak=0,total=0; const pending=[];
  const drain=()=>{while(active<limit&&pending.length){const item=pending.shift();active++;peak=Math.max(peak,active);Promise.resolve().then(item.work).then(item.resolve,item.reject).finally(()=>{active--;drain();});}};
  return {run(work){total++;return new Promise((resolve,reject)=>{pending.push({work,resolve,reject});drain();});},stats(){return {limit,active,pending:pending.length,peak,total};}};
}
function installWindowsMetroIoBudget({platform=process.platform,port=process.env.RCT_METRO_PORT,io=require('node:fs/promises'),limit=16,onPressure}={}) {
  if(platform!=='win32'||String(port)!=='8089')return null;
  if(io[installed])return io[installed];
  const queue=createIoQueue(limit);let reported=false;
  for(const name of ['readFile','writeFile']){const original=io[name];io[name]=function(...args){const result=queue.run(()=>Reflect.apply(original,io,args));if(!reported&&queue.stats().pending>=32){reported=true;onPressure?.(queue.stats());}return result;};}
  Object.defineProperty(io,installed,{value:queue});return queue;
}
module.exports={createIoQueue,installWindowsMetroIoBudget};
