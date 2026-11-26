import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import {inspectCorpus,applyCorpus} from '../server/skillCorpus.js';
import {createSkillCatalogStore} from '../server/skillCatalogStore.js';
const root=path.resolve(new URL('../..',import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1'));
const db=new Database(':memory:'),catalog=createSkillCatalogStore(db),sources=[];
const started=performance.now();
try{
  for(const name of ['microsoft','community','openai']){
    const dir=path.join(root,'.integration','corpus',name),scan=inspectCorpus(dir),before=performance.now();
    const result=applyCorpus(db,catalog,scan,{sourceId:'local-'+name,repo:name});
    sources.push({name,repositoryCommit:execFileSync('git',['-C',dir,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),...result,importMs:performance.now()-before,manifest:scan.manifest,skipped:scan.skipped});
  }
  const indexingMs=performance.now()-started;
  // Sparse, explicit identity labels. These are not a substitute for full human relevance judgments.
  const labels=[['playwright','playwright-expert'],['playwrigth','playwright-expert'],['C#','csharp-developer'],['Python','python-pro'],['Rust','rust-engineer'],['TS','typescript'],['React','react'],['git version control','version-control'],['API testing','test-master'],['deployment','devops'],['observability','monitoring'],['security','security'],['PowerShell','cli-developer'],['Windows UI automation','browser-testing-with-devtools'],['pruebas playwright','playwright-expert']];
  const latencies=[],results=[];
  for(const [query,relevantName] of labels){
    let items;
    for(let i=0;i<20;i++){
      const before=performance.now();const result=catalog.search('benchmark',query,{limit:10});latencies.push(performance.now()-before);
      if(items)assert.deepEqual(result.items.map(i=>i.id),items.map(i=>i.id));items=result.items;
    }
    const rank=items.findIndex(i=>i.name===relevantName)+1;
    results.push({query,relevantName,rank:rank||null,recallAt10:rank?1:0,precisionAt5:rank&&rank<=5?0.2:0,top10:items.map(({id,name,score,reason})=>({id,name,score,reason}))});
  }
  latencies.sort((a,b)=>a-b);
  const report={at:new Date().toISOString(),labelMethod:'Sparse known-skill identity labels; relevance set is not exhaustive and has not received independent human review.',sources,counts:catalog.count('benchmark'),indexingMs,maxRssKiB:process.resourceUsage().maxRSS,p50ms:latencies[Math.floor(latencies.length*.5)],p95ms:latencies[Math.floor(latencies.length*.95)],recallAt10:results.reduce((n,r)=>n+r.recallAt10,0)/results.length,precisionAt5:results.reduce((n,r)=>n+r.precisionAt5,0)/results.length,queries:results};
  fs.writeFileSync(path.join(root,'evidence','skill-benchmark.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({...report,sources:sources.map(({manifest,skipped,...s})=>({...s,skipped:skipped.length})),queries:results.map(({top10,...r})=>r)},null,2));
}finally{db.close();}
