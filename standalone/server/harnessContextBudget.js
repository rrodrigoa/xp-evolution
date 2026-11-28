/** Only observed managed allocation is authoritative. Defaults preserve legacy limits. */
export function deriveHarnessBudget({allocatedContext=null,parallel=1,configuredContext=32768,modelMax=1048576}={}){
  const valid=v=>Number.isSafeInteger(v)&&v>=2048&&v<=1048576;
  if(!valid(configuredContext)||!valid(modelMax)||!Number.isSafeInteger(parallel)||parallel<1||parallel>8)throw new Error('Invalid context configuration');
  const verified=valid(allocatedContext);const effective=Math.min(modelMax,verified?Math.floor(allocatedContext/parallel):configuredContext,verified?1048576:32768);
  if(effective<2048)throw new Error('Insufficient per-slot context');
  return {verified,effective,memoryTokens:Math.min(65536,Math.floor(effective*.12)),toolResultBytes:Math.min(524288,effective*2),observationBytes:Math.min(131072,Math.floor(effective*.375)),skillTokens:Math.min(12000,Math.floor(effective*.375))};
}
/** An in-flight run may shrink after a runtime restart, never silently expand. */
export function constrainHarnessBudget(pinned,current){
 const fallback=deriveHarnessBudget(),left=pinned??fallback,right=current??left;
 const result={...left};
 const valid=value=>Number.isSafeInteger(value)&&value>0;
 for(const key of ['effective','memoryTokens','toolResultBytes','observationBytes','skillTokens'])result[key]=valid(left[key])?(valid(right[key])?Math.min(left[key],right[key]):left[key]):fallback[key];
 return result;
}
