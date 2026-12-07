/** Observations for human supervision, never an automatic stop or completion
 * verdict. Repeated full-file fetches may still return different program excerpts. */
export function summarizeExecutionProgress(rows,{inFlight=0,executionLimits=null,modelResponsesWithoutCalls=0,waitingForApproval=false}={}){
 const recent=rows.slice(-20),seen=new Set(),hashes=new Map();let writes=0,unchangedWrites=0,tests=0,newObservations=0,repeatedObservations=0,emptySearches=0,failed=0;
 const observationNames=['workspace.read','workspace.list','workspace.search','code.search','tools.describe','tools.list'];
 const observationKey=row=>JSON.stringify([row.name,row.folderId,row.path,row.query,row.sha256,row.files]);
 const fileKey=row=>JSON.stringify([row.folderId,row.path]);
 const rememberHash=row=>{if(row.sha256&&['workspace.read','workspace.edit'].includes(row.name))hashes.set(fileKey(row),row.sha256);};
 for(const row of rows.slice(0,-20))if(row.success===true||row.success===1){if(observationNames.includes(row.name))seen.add(observationKey(row));rememberHash(row);}
 for(const row of recent){
  if(row.success!==true&&row.success!==1){if(row.status==='failed')failed++;continue;}
  if(row.name==='workspace.edit'&&row.operation!=='mkdir'){if(row.operation==='write'&&row.sha256&&hashes.get(fileKey(row))===row.sha256)unchangedWrites++;else writes++;rememberHash(row);continue;}
  rememberHash(row);
  if(row.name==='workspace.run'&&row.testsPassed&&row.testCount>0){tests++;continue;}
  if(observationNames.includes(row.name)){
   if(row.name==='workspace.search'&&row.matches===0){emptySearches++;continue;}
   const key=observationKey(row);
   if(seen.has(key))repeatedObservations++;else{seen.add(key);newObservations++;}
  }
 }
 const toolsExecuting=recent.filter(value=>value.status==='executing').length;
 const reviewRecommended=!waitingForApproval&&!toolsExecuting&&writes===0&&tests===0&&(repeatedObservations>=5||emptySearches>=5||unchangedWrites>=5||modelResponsesWithoutCalls>=5||failed>=5);
 return {mode:'observe',executionLimits,status:waitingForApproval?'waiting-for-review':toolsExecuting?'tool-running':writes||tests?'progressing':reviewRecommended?'review-repetition':inFlight?'executing':'inspecting',windowResults:recent.length,successfulWrites:writes,unchangedWrites,passingTestRuns:tests,newObservations,repeatedObservations,emptySearches,failedAttempts:failed,inFlight,toolsExecuting,modelResponsesWithoutCalls,reviewRecommended,automaticStop:false,completionEvidence:false};
}
