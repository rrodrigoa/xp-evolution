/** Trusted harness output only. A zero process exit code is not a passing assertion. */
export function protectedCheckSummary({exitCode,checks,changedFiles=[],maxFailures=8}) {
  if(!Array.isArray(checks)||!checks.length||!Number.isInteger(exitCode))throw new Error('Missing protected verifier evidence');
  const ids=new Set();for(const c of checks){if(typeof c.id!=='string'||!c.id||ids.has(c.id)||typeof c.passed!=='boolean')throw new Error('Invalid protected check result');ids.add(c.id);}
  const failed=checks.filter(c=>!c.passed);
  const compact=value=>String(value??'').replace(/[\u0000-\u001f]/g,' ').slice(0,320);
  return {source:'protected-verifier',passed:exitCode===0&&failed.length===0,exitCode,total:checks.length,failedCount:failed.length,failures:failed.slice(0,Math.max(0,Math.min(20,maxFailures))).map(c=>({id:c.id,message:compact(c.message),expected:compact(c.expected),actual:compact(c.actual)})),remainingFailures:Math.max(0,failed.length-Math.max(0,Math.min(20,maxFailures))),changedFiles:changedFiles.slice(0,40),remainingFiles:Math.max(0,changedFiles.length-40)};
}
/** Return all triggered limits and deterministic primary cause. No fabricated stop reason. */
export function executionStopEvidence({signal,limits={},observed={}}={}) {
  const reasons=[];
  if(signal)reasons.push({code:signal});
  for(const [field,code] of [['modelCalls','MODEL_CALL_LIMIT'],['noProgressCalls','NO_PROGRESS_LIMIT'],['identicalActions','REPEATED_ACTION_LIMIT'],['activeMs','ACTIVE_TIME_LIMIT'],['contextTokens','CONTEXT_LIMIT']]){
    const limit=limits[field],actual=observed[field];
    if(limit!==-1&&Number.isFinite(limit)&&Number.isFinite(actual)&&actual>=limit)reasons.push({code,limit,actual,field});
  }
  return {primary:reasons[0]??null,reasons};
}
