import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
const base=process.env.LANGVISION_BASE_URL??'http://127.0.0.1:18780';
const memory=()=>execFileSync('nvidia-smi',['--query-gpu=name,memory.used,memory.free','--format=csv,noheader,nounits'],{encoding:'utf8',windowsHide:true}).trim();
const before={runtime:await(await fetch(base+'/api/llama/status')).json(),gpu:memory()};
if(before.runtime.health.state!=='ready')throw new Error('Start Inkling before testing residency.');
const response=await fetch(base+'/api/llama/stop',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});
if(!response.ok)throw new Error('Stop request failed.');
let runtime;
for(let i=0;i<60;i++){runtime=await(await fetch(base+'/api/llama/status')).json();if(!runtime.pid)break;await new Promise(r=>setTimeout(r,100));}
if(runtime.pid)throw new Error('Managed model did not exit.');
await new Promise(r=>setTimeout(r,1000));
fs.writeFileSync(new URL('../../evidence/model-residency.json',import.meta.url),JSON.stringify({at:new Date().toISOString(),before,after:{runtime,gpu:memory()},scope:'Only supplied Inkling loaded and unloaded; alternate-model switching intentionally excluded.'},null,2)+'\n');
console.log('Inkling stopped; GPU memory before:',before.gpu,'after:',memory());
