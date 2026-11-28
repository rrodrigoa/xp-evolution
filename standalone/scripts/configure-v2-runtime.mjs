import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {observeLlamaBudget} from '../server/observedLlamaBudget.js';
import {INKLING_ENDPOINT,INKLING_MODEL} from '../server/inferenceConfig.js';
const base=new URL(process.env.XP_EVOLUTION_URL??'');
assert.ok(base.hostname==='127.0.0.1'&&base.port!=='8780'&&process.env.XP_V2_DISPOSABLE==='1','Explicit disposable local service required');
const context=Number(process.env.XP_V2_CONTEXT??32768),gpuLayers=Number(process.env.XP_V2_GPU_LAYERS??999);
assert.ok(Number.isSafeInteger(context)&&context>=2048&&context<=1048576&&Number.isSafeInteger(gpuLayers)&&gpuLayers>=0&&gpuLayers<=999);
async function api(route,body){const r=await fetch(new URL('/api/llama/'+route,base),{method:body?'POST':'GET',headers:{'content-type':'application/json'},body:body?JSON.stringify(body):undefined});const v=await r.json();if(!r.ok)throw new Error(v.error);return v;}
const initial=await api('status');
if(initial.pid)await api('stop',{});
let state;
const stopDeadline=Date.now()+30000;
do{state=await api('status');if(!state.pid)break;await new Promise(resolve=>setTimeout(resolve,200));}while(Date.now()<stopDeadline);
assert.ok(!state.pid,'Previous owned process did not exit; no replacement started');
const started=await api('start',{context,gpuLayers});console.log(JSON.stringify({started:started.pid,context,gpuLayers}));
const deadline=Date.now()+180000,begin=Date.now();let allocation;
do{
 state=await api('status');
 if(!state.pid)break;
 allocation=await observeLlamaBudget({model:INKLING_MODEL,baseUrl:INKLING_ENDPOINT,numCtx:context});
 if(allocation.verified&&state.health?.state==='ready')break;
 await new Promise(resolve=>setTimeout(resolve,500));
}while(Date.now()<deadline);
const result={config:state.config,ready:allocation?.verified===true&&state.health?.state==='ready',allocation:allocation??null,elapsedMs:Date.now()-begin,pid:state.pid,lastExit:state.lastExit,lastError:state.lastError,gpus:state.gpus,logs:state.logs,at:new Date().toISOString()};
const output=new URL('../../evidence/harness-v2/runtime-'+Date.now()+'.json',import.meta.url);await fs.writeFile(output,JSON.stringify(result,null,2));
console.log(JSON.stringify({ready:result.ready,allocation:result.allocation,gpus:result.gpus,evidence:output.pathname}));
assert.equal(result.ready,true,'Runtime allocation failed; see saved startup evidence');
