// Candidate-controlled output is diagnostic evidence, never an independent oracle.
export function workspaceRunEvidence(result){
 const text=String(result?.stdout??'')+'\n'+String(result?.stderr??'');
 const unit=[...text.matchAll(/Ran (\d+) tests? in [\d.]+s/g)].at(-1);
 const pytest=[...text.matchAll(/(?:^|\n)[^\n]*\b(\d+) passed\b[^\n]*/g)].at(-1);
 const framework=unit?'unittest':pytest?'pytest':null,count=Number(unit?.[1]??pytest?.[1]??0);
 const failed=/^FAILED(?:\s|\()/m.test(text)||/(?:^|[, ])\d+ (?:failed|errors?)(?:[, =]|$)/m.test(pytest?.[0]??text);
 const reportedPass=framework==='unittest'?/\nOK(?:\s|$)/.test(text):Boolean(pytest);
 const commandSucceeded=result?.exitCode===0&&!result?.error;
 const tests=[...text.matchAll(/^(?:FAIL|ERROR): ([^\r\n(]{1,160})/gm)].map(match=>match[1].trim()).slice(0,16);
 const exceptionTypes=[...new Set([...text.matchAll(/^([A-Za-z_][\w.]*(?:Error|Exception)): /gm)].map(match=>match[1]))].slice(0,12);
 return {commandSucceeded,verified:commandSucceeded&&!failed,
  testEvidence:{source:'candidate-process-output',independent:false,framework,count,status:failed?'failed':count>0&&reportedPass&&commandSucceeded?'reported-passed':'not-established',tests,exceptionTypes}};
}
