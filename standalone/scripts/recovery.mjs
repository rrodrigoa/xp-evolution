// Operator CLI. All control uses the same local application service as the UI.
const [command,...input]=process.argv.slice(2),options={};
for(let i=0;i<input.length;i++){
 const option=input[i];if(!option.startsWith('--'))throw new Error('Use named --options');
 const equal=option.indexOf('='),key=option.slice(2,equal<0?undefined:equal);
 options[key]=equal>=0?option.slice(equal+1):['approve','json','compact','retain-changes','hunks'].includes(key)?true:input[++i];
}
const base=new URL(options.url??process.env.XP_EVOLUTION_URL??'http://127.0.0.1:8780');
if(!['127.0.0.1','localhost','[::1]'].includes(base.hostname)||!['http:','https:'].includes(base.protocol)||base.username||base.password)throw new Error('Use an explicit local application URL.');
const allowed=new Set(['url','workspace','conversation','id','cursor','limit','mode','against','plan','key','response','approve','json','compact','folder','path','offset','retain-changes','restore-mode','reviewer','reason','slice','run','policy','hunks']);
for(const key of Object.keys(options))if(!allowed.has(key))throw new Error('Unknown option: '+key);
try{
 if(!options.workspace)throw new Error('--workspace is required');
 const query=new URLSearchParams({workspaceId:options.workspace});let route,body,apiPrefix='/api/assistant';
 const id=encodeURIComponent(options.id??'');
 if(command==='list'){if(!options.conversation)throw new Error('--conversation is required');route='/conversations/'+encodeURIComponent(options.conversation)+'/checkpoints';for(const key of ['cursor','limit'])if(options[key])query.set(key,options[key]);}
 else if(command==='inspect')route='/checkpoints/'+id;
 else if(command==='files'){route='/checkpoints/'+id+'/files';for(const key of ['offset','limit'])if(options[key])query.set(key,options[key]);}
 else if(command==='restorations')route='/recovery/restorations';
 else if(command==='reconciliation-plan')route='/recovery/restorations/'+id+'/plan';
 else if(command==='reconcile'){route='/recovery/restorations/'+id+'/reconcile';body={approved:options.approve===true,planDigest:options.plan,policy:options.policy};}
 else if(command==='gc-plan')route='/recovery/storage/plan';
 else if(command==='gc'){route='/recovery/storage/collect';body={approved:options.approve===true,planDigest:options.plan};}
 else if(command==='verify'){if(!options.run)throw new Error('--run is required for the pinned protected acceptance plan');apiPrefix='/api/acceptance';route='/runs/'+encodeURIComponent(options.run)+'/verify';body={slice:options.slice??'full'};}
 else if(command==='compatibility-plan')route='/checkpoints/'+id+'/compatibility/plan';
 else if(command==='effects-plan')route='/checkpoints/'+id+'/effects/plan';
 else if(command==='review-effects'){route='/checkpoints/'+id+'/effects/review';body={approved:options.approve===true,planDigest:options.plan,reviewer:options.reviewer,reason:options.reason,policy:options.policy,idempotencyKey:options.key};}
 else if(command==='review-compatibility'){route='/checkpoints/'+id+'/compatibility';body={approved:options.approve===true,decisionDigest:options.plan,reviewer:options.reviewer,reason:options.reason,idempotencyKey:options.key};}
 else if(command==='diagnostics')route='/executions/'+id+'/diagnostics';
 else if(command==='reproducer')route='/reproducers/'+id;
 else if(command==='reproduce'){route='/reproducers/'+id+'/reproduce';body={};}
 else if(command==='diff'){route='/checkpoints/'+id+'/diff';query.set('against',options.against??'');if(options.hunks)query.set('hunks','1');for(const key of ['offset','limit'])if(options[key])query.set(key,options[key]);}
 else if(command==='file'){route='/checkpoints/'+id+'/file';for(const key of ['folder','path','offset','limit'])if(options[key])query.set(key==='folder'?'folderId':key,options[key]);}
 else if(command==='plan'){route='/checkpoints/'+id+'/plan';body={mode:options.mode??'fork',restoreMode:options['restore-mode']??'isolated',retainChanges:options['retain-changes']===true};}
 else if(['continue','fork','restore'].includes(command)){route='/checkpoints/'+id+'/'+command;body={planDigest:options.plan,idempotencyKey:options.key,approved:options.approve===true,restoreMode:options['restore-mode']??'isolated',retainChanges:options['retain-changes']===true,...(options.response?{response:options.response}:{})};}
 else throw new Error('Commands: list, inspect, files, file, diff, plan, continue, fork, restore, diagnostics, reproducer, reproduce, compatibility-plan, review-compatibility, effects-plan, review-effects, restorations, reconciliation-plan, reconcile, gc-plan, gc, verify. Use --compact for bounded operator summaries.');
 const response=await fetch(new URL(apiPrefix+route+'?'+query,base),{method:body?'POST':'GET',headers:{'content-type':'application/json'},body:body?JSON.stringify(body):undefined});
 let value=await response.json();
 if(response.ok&&options.compact&&command==='diagnostics')value={workspaceId:value.workspaceId,executionId:value.executionId,conversationId:value.conversationId,checkpointId:value.checkpointId,attemptId:value.attemptId,runtimeStatus:value.runtimeStatus,lastStopReason:value.lastStopReason,service:value.service,budget:value.budget,modelUsage:value.modelUsage,receiptCounts:value.receipts.reduce((counts,receipt)=>({...counts,[receipt.outcome]:(counts[receipt.outcome]??0)+1}),{}),pendingOperationIds:value.pendingOperationIds,captureFailures:value.captureFailures,verificationReferences:value.verificationReferences,grants:value.grants,reproducerIds:value.reproducerIds,latestFailures:value.spans.filter(span=>span.status==='failed').slice(0,3).map(({id,kind,name,metadata})=>({id,kind,name,metadata})),fullEvidence:'Repeat without --compact for bounded receipt and span details.'};
 if(response.ok&&options.compact&&command==='inspect')value={id:value.id,executionId:value.executionId,conversationId:value.conversationId,attemptId:value.attemptId,nodeId:value.nodeId,status:value.status,runtimeStatus:value.runtimeStatus,identities:value.identities,modelUsage:value.state.modelUsage,budget:value.state.budget,pendingOperationIds:value.state.pendingOperationIds,roots:value.manifest.map(({folderId,totalFiles})=>({folderId,totalFiles})),verificationReferences:value.verificationReferences};
 process.stdout.write(JSON.stringify(value,null,options.json?0:2)+'\n');if(!response.ok)process.exitCode=1;
}catch(error){process.stderr.write(JSON.stringify({code:error.code??'RECOVERY_CLI_FAILED',error:error.message})+'\n');process.exitCode=1;}
