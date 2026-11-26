import {createHash} from 'node:crypto';
const planning=new Set(['code.search','code.execute','agent.report_progress','agent.report_status','agent.report_changes']);
const canonical=v=>v&&typeof v==='object'?Array.isArray(v)?v.map(canonical):Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
// Code Mode transport success and elapsed time are not product evidence.
export function toolProgressKeys(receipt){
  const candidates=receipt.name==='code.execute'?(receipt.result?.observations??[]):[receipt];
  return candidates.filter(item=>item.success).flatMap(item=>{
    if(item.name==='workspace.run'&&item.progressFingerprint)return ['run:'+item.progressFingerprint];
    // A first valid phase plan is useful progress exactly once, independent of
    // titles/revisions. Repeated or cosmetically changed plans cannot extend it.
    if(item.name==='agent.report_changes'&&item.result?.changes?.length)return ['phase:code-plan'];
    if(item.name==='agent.report_progress'&&item.result?.tasks?.length)return ['phase:task-plan'];
    return planning.has(item.name)?[]:[createHash('sha256').update(JSON.stringify(canonical({name:item.name,result:item.result}))).digest('hex')];
  });
}
