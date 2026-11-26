import fs from 'node:fs';
import Database from 'better-sqlite3';
import {createSkillCatalogStore} from '../server/skillCatalogStore.js';
import {createSkillCatalogGitHub} from '../server/skillCatalogGitHub.js';
import {OFFICIAL_SOURCES} from '../server/skillCatalogCore.js';
const db=new Database(':memory:'),store=createSkillCatalogStore(db),github=createSkillCatalogGitHub({store});
const results=[];
try{
  for(const source of OFFICIAL_SOURCES){
    try{results.push({id:source.id,status:'metadata-fetched',...(await github.discover(source.id)).source});}
    catch(error){results.push({id:source.id,status:'failed',error:error.message});}
  }
  const evidence={at:new Date().toISOString(),allowlistedSources:OFFICIAL_SOURCES.length,results,loaded:0,enabled:0,warning:'Counts describe paths from pinned repository trees, not reviewed skills.'};
  fs.writeFileSync(new URL('../../evidence/source-discovery.json',import.meta.url),JSON.stringify(evidence,null,2)+'\n');console.log(JSON.stringify(evidence,null,2));
}finally{db.close();}
