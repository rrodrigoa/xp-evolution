import fs from 'node:fs';
import assert from 'node:assert/strict';
const base=process.env.LANGVISION_BASE_URL??'http://127.0.0.1:8780';
assert.equal(new URL(base).hostname,'127.0.0.1');
const evidence={at:new Date().toISOString(),checks:[]};
async function api(path,body){const response=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(180000)});const data=await response.json();assert.ok(response.ok,JSON.stringify(data));return data;}
try{
  const status=await api('/api/llama/status');assert.equal(status.health.state,'ready');evidence.runtime=status;
  const {profiles}=await api('/api/assistant/profiles');
  for(const id of ['langvision-default-plan','langvision-default-code']){
    const profile=profiles.find(p=>p.id===id);assert.equal(profile.provider,'llamacpp');assert.equal(profile.model,'inkling-2-mini');assert.equal(profile.baseUrl,'http://127.0.0.1:18781/v1');
    const result=await api(`/api/assistant/profiles/${id}/test`,{});
    evidence.checks.push({id,result});console.log(id,JSON.stringify(result));
    assert.equal(result.capability?.toolCapable,true,JSON.stringify(result));
  }
}catch(error){evidence.error=error.message;process.exitCode=1;console.error(error);}
finally{fs.writeFileSync(new URL('../../evidence/live-inkling.json',import.meta.url),JSON.stringify(evidence,null,2)+'\n');}
