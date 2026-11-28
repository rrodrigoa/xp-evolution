import path from 'node:path';
import {deriveHarnessBudget} from './harnessContextBudget.js';
import {INKLING_ENDPOINT,INKLING_MODEL,INKLING_PATH} from './inferenceConfig.js';
export function conservativeLlamaBudget(profile){
 const requested=Number.isSafeInteger(profile?.numCtx)&&profile.numCtx>=2048&&profile.numCtx<=1048576?profile.numCtx:32768;
 return {...deriveHarnessBudget({configuredContext:requested}),requestedContext:requested,allocatedPerSlot:null,slots:null,runtimeBuild:null,source:'unavailable'};
}
export function budgetFromLlamaProperties(profile,props){
 const fallback=conservativeLlamaBudget(profile),capacity=props?.default_generation_settings?.n_ctx,slots=props?.total_slots;
 if(props?.is_sleeping===true||profile?.model!==INKLING_MODEL||typeof props?.model_path!=='string'||path.win32.normalize(props.model_path).toLowerCase()!==path.win32.normalize(INKLING_PATH).toLowerCase()||!Number.isSafeInteger(capacity)||capacity<2048||capacity>1048576||!Number.isSafeInteger(slots)||slots<1||slots>8)return fallback;
 // /props n_ctx is a slot's context, not a total to divide by total_slots again.
 return {...deriveHarnessBudget({allocatedContext:capacity,parallel:1,configuredContext:fallback.requestedContext}),requestedContext:fallback.requestedContext,allocatedPerSlot:capacity,slots,runtimeBuild:typeof props.build_info==='string'?props.build_info.slice(0,200):null,source:'llama.cpp /props'};
}
export async function observeLlamaBudget(profile,{fetchImpl=fetch,signal}={}){
 const fallback=conservativeLlamaBudget(profile);
 if(profile?.model!==INKLING_MODEL||profile?.baseUrl?.replace(/\/$/,'')!==INKLING_ENDPOINT)return fallback;
 const timeout=AbortSignal.timeout(2000),local=signal?AbortSignal.any([signal,timeout]):timeout;
 try{
  const response=await fetchImpl(new URL('/props',INKLING_ENDPOINT),{signal:local,redirect:'error'});if(!response.ok)return fallback;
  const reader=response.body.getReader(),chunks=[];let bytes=0;
  try{for(;;){const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;if(bytes>262144){await reader.cancel();return fallback;}chunks.push(part.value);}}finally{reader.releaseLock();}
  return budgetFromLlamaProperties(profile,JSON.parse(Buffer.concat(chunks).toString('utf8')));
 }catch{signal?.throwIfAborted();return fallback;}
}
