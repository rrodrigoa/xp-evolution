/** Preserve task identities while withdrawing evidence invalidated by recovery. */
export function migrateRecoveryTaskPlan(progress,invalidated=new Set()){
 if(!progress)return null;
 const migrate=task=>{const subtasks=task.subtasks?.map(migrate),stale=task.kind==='verification'||(task.evidenceReferences??[]).some(id=>invalidated.has(id))||task.status==='completed'&&subtasks?.some(child=>child.status!=='completed');return {...task,...(subtasks?{subtasks}:{}),...(stale?{status:'pending',evidenceReferences:[],reason:'Prior verification invalidated by recovery.'}:{})};};
 const tasks=progress.tasks.map(migrate);return {tasks,currentTaskId:tasks.find(task=>task.status==='active')?.id??null,summary:'Recovered plan; previous verification requires fresh evidence.'};
}
